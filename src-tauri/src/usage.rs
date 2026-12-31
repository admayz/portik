//! Which app was in front, and for how long, per day. Counted by the monitor thread once a second and kept in
//! `app-usage.json` so past days can be looked at. Only the app's name, path and seconds: no window titles.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Instant;

/// No key or mouse for this long means nobody is there (a full-screen app counts anyway: films, gamepads).
const IDLE_SECS: u32 = 300;
const SAVE_EVERY: u64 = 60;
/// Never counted: the lock screen and Portik's own dock and notch.
const SKIP: [&str; 2] = ["lockapp", "portik"];

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct App {
    pub name: String,
    pub path: String,
    pub secs: u64,
}

/// day ("2026-12-12") -> exe name -> time
pub type History = BTreeMap<String, BTreeMap<String, App>>;

struct State {
    history: History,
    file: Option<PathBuf>,
    last_tick: Instant,
    last_save: Instant,
}

static STATE: Mutex<Option<State>> = Mutex::new(None);

pub fn load(data_dir: Option<PathBuf>) {
    let mut file = data_dir.map(|d| d.join("app-usage.json"));
    let history = file.as_deref().map(read_checked).unwrap_or_else(|| Ok(Default::default())).unwrap_or_else(|_| {
        file = None; // could not open it: keep this run in memory only
        Default::default()
    });
    if let Ok(mut s) = STATE.lock() {
        *s = Some(State { history, file, last_tick: Instant::now(), last_save: Instant::now() });
    }
}

/// An unreadable file is set aside, never overwritten: it is the only copy of the past.
pub fn read<T: serde::de::DeserializeOwned + Default>(file: &std::path::Path) -> T {
    read_checked(file).unwrap_or_default()
}

/// Err when the file is there but cannot be opened right now: do not write over it then.
pub fn read_checked<T: serde::de::DeserializeOwned + Default>(file: &std::path::Path) -> Result<T, String> {
    let bytes = match std::fs::read(file) {
        Ok(b) => b,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(T::default()),
        Err(e) => return Err(e.to_string()),
    };
    Ok(serde_json::from_slice(&bytes).unwrap_or_else(|_| {
        let _ = std::fs::rename(file, file.with_extension("broken.json"));
        T::default()
    }))
}

pub fn write<T: Serialize>(file: &std::path::Path, history: &T) {
    let tmp = file.with_extension("tmp");
    if serde_json::to_vec(history).is_ok_and(|b| std::fs::write(&tmp, b).is_ok()) {
        let _ = std::fs::rename(&tmp, file);
    }
}

fn counts(exe: &str, idle_secs: u32, fullscreen: bool) -> bool {
    !SKIP.iter().any(|s| exe.eq_ignore_ascii_case(s)) && (fullscreen || idle_secs < IDLE_SECS)
}

fn record(history: &mut History, day: &str, exe: &str, path: &str, secs: u64, name: impl FnOnce() -> String) {
    let app = history.entry(day.to_string()).or_default().entry(exe.to_lowercase()).or_insert_with(|| App { name: name(), path: path.to_string(), secs: 0 });
    app.secs += secs;
    app.path = path.to_string(); // apps move on update
}

pub fn today() -> String {
    let t = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
    format!("{:04}-{:02}-{:02}", t.wYear, t.wMonth, t.wDay)
}

fn idle_secs() -> u32 {
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut info = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe {
        if !GetLastInputInfo(&mut info).as_bool() {
            return 0;
        }
        GetTickCount().wrapping_sub(info.dwTime) / 1000
    }
}

fn exe_path(pid: u32) -> Option<String> {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 520];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
        let _ = CloseHandle(h);
        ok.then(|| String::from_utf16_lossy(&buf[..len as usize]))
    }
}

/// Path of the app in front.
pub fn front_exe() -> Option<String> {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    window_app(unsafe { GetForegroundWindow() }).map(|(_, path)| path)
}

/// Process id and path of a window's app. Store apps sit inside a shared frame window, so their real
/// process is a child's.
pub fn window_app(window: windows::Win32::Foundation::HWND) -> Option<(u32, String)> {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{EnumChildWindows, GetWindowThreadProcessId};
    unsafe extern "system" fn other(child: HWND, found: LPARAM) -> BOOL {
        let found = &mut *(found.0 as *mut (u32, u32)); // (frame's pid, child's pid)
        let mut pid = 0;
        GetWindowThreadProcessId(child, Some(&mut pid));
        if pid != found.0 {
            found.1 = pid;
            return false.into();
        }
        true.into()
    }
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(window, Some(&mut pid));
        let path = exe_path(pid)?;
        if !path.to_lowercase().ends_with("\\applicationframehost.exe") {
            return Some((pid, path));
        }
        let mut found = (pid, 0u32);
        let _ = EnumChildWindows(Some(window), Some(other), LPARAM(&mut found as *mut _ as isize));
        exe_path(found.1).map(|real| (found.1, real)).or(Some((pid, path)))
    }
}

/// Called by the monitor about once a second.
pub fn tick() {
    let Ok(mut guard) = STATE.lock() else { return };
    let Some(s) = guard.as_mut() else { return };
    // Whole seconds since the last count, capped so time asleep is never credited.
    let passed = s.last_tick.elapsed();
    if passed.as_millis() < 900 {
        return;
    }
    s.last_tick = Instant::now();
    let secs = (passed.as_secs_f64().round() as u64).min(3);
    crate::clipboard::remember_target();
    let fullscreen = crate::state::CURRENT_FOREGROUND_FULLSCREEN.load(std::sync::atomic::Ordering::Relaxed);
    if let Some(path) = front_exe() {
        let exe = std::path::Path::new(&path).file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        if !exe.is_empty() && counts(&exe, idle_secs(), fullscreen) {
            record(&mut s.history, &today(), &exe, &path, secs, || crate::utils::exe_description(&path).unwrap_or_else(|| exe.clone()));
        }
    }
    if s.last_save.elapsed().as_secs() >= SAVE_EVERY {
        s.last_save = Instant::now();
        if let Some(f) = &s.file {
            write(f, &s.history);
        }
    }
}

/// The apps counted on that day, by exe name.
pub fn day_apps(day: &str) -> BTreeMap<String, App> {
    STATE.lock().ok().and_then(|s| s.as_ref()?.history.get(day).cloned()).unwrap_or_default()
}

#[tauri::command]
pub fn usage_history() -> History {
    STATE.lock().ok().and_then(|s| s.as_ref().map(|s| s.history.clone())).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn idle_and_skipped_apps_are_not_counted() {
        assert!(counts("brave", 10, false));
        assert!(!counts("brave", 600, false));
        assert!(counts("game", 600, true));
        assert!(!counts("LockApp", 0, true));
    }

    #[test]
    fn time_adds_up_per_day_and_survives_the_file() {
        let mut h = History::new();
        record(&mut h, "2026-12-12", "Brave", "a", 2, || "Brave".into());
        record(&mut h, "2026-12-12", "brave", "b", 3, || unreachable!());
        assert_eq!((h["2026-12-12"]["brave"].secs, h["2026-12-12"]["brave"].path.as_str()), (5, "b"));

        let file = std::env::temp_dir().join(format!("portik-usage-test-{}.json", std::process::id()));
        write(&file, &h);
        assert_eq!(read::<History>(&file)["2026-12-12"]["brave"].secs, 5);
        std::fs::write(&file, b"not json").unwrap();
        assert!(read::<History>(&file).is_empty());
        let kept = file.with_extension("broken.json");
        assert_eq!(std::fs::read(&kept).unwrap(), b"not json");
        let _ = std::fs::remove_file(kept);
    }
}
