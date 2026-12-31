//! Which apps have a window open, and for how long their program has been running. Read only while
//! System assistant › Usage is on screen: nothing is counted or kept.
use std::collections::BTreeMap;
use std::time::{SystemTime, UNIX_EPOCH};

use windows::core::BOOL;
use windows::Win32::Foundation::{CloseHandle, FILETIME, HWND, LPARAM};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::System::Threading::{GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindow, GetWindowLongW, GetWindowTextLengthW, IsWindowVisible, GWL_EXSTYLE, GW_OWNER, WS_EX_TOOLWINDOW};

/// Explorer runs for as long as the session does, whatever folders are open.
const SKIP: [&str; 4] = ["lockapp", "portik", "explorer", "applicationframehost"];
/// Seconds from 1601, where Windows file times start, to 1970.
const EPOCH: u64 = 11_644_473_600;

#[derive(serde::Serialize)]
pub struct Open {
    name: String,
    path: String,
    secs: u64,
}

unsafe extern "system" fn collect(hwnd: HWND, out: LPARAM) -> BOOL {
    let out = &mut *(out.0 as *mut Vec<HWND>);
    out.push(hwnd);
    true.into()
}

/// What the taskbar would show, minimized and on other desktops too.
unsafe fn on_taskbar(hwnd: HWND) -> bool {
    if !IsWindowVisible(hwnd).as_bool() || GetWindowTextLengthW(hwnd) == 0 {
        return false;
    }
    if GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0 || GetWindow(hwnd, GW_OWNER).is_ok_and(|o| !o.is_invalid()) {
        return false;
    }
    // 1: hidden by the app itself (a suspended store app). 2: by Windows, as on another desktop.
    let mut cloaked = 0u32;
    let _ = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, (&mut cloaked as *mut u32).cast(), 4);
    cloaked & 1 == 0
}

/// Seconds since the process started.
fn running_secs(pid: u32) -> Option<u64> {
    let (mut created, mut x, mut k, mut u) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let got = GetProcessTimes(process, &mut created, &mut x, &mut k, &mut u).is_ok();
        let _ = CloseHandle(process);
        got.then_some(())?;
    }
    let ticks = (u64::from(created.dwHighDateTime) << 32) | u64::from(created.dwLowDateTime);
    let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs();
    Some(now.saturating_sub((ticks / 10_000_000).saturating_sub(EPOCH)))
}

/// Keeps the longest running of an app's windows. The key is the one `usage` uses.
fn add(open: &mut BTreeMap<String, Open>, path: String, secs: u64) {
    let stem = path.rsplit(['\\', '/']).next().unwrap_or_default();
    let exe = stem.rsplit_once('.').map_or(stem, |(name, _)| name).to_lowercase();
    if exe.is_empty() || SKIP.contains(&exe.as_str()) {
        return;
    }
    let app = open.entry(exe).or_insert_with(|| Open { name: String::new(), path, secs: 0 });
    app.secs = app.secs.max(secs);
}

/// exe name -> how long it has been open. Async: it must not hold up the windows.
#[tauri::command]
pub async fn open_apps() -> BTreeMap<String, Open> {
    let mut windows: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut windows as *mut _ as isize));
    }
    let mut open = BTreeMap::new();
    for hwnd in windows {
        if !unsafe { on_taskbar(hwnd) } {
            continue;
        }
        let Some((pid, path)) = crate::usage::window_app(hwnd) else { continue };
        let Some(secs) = running_secs(pid) else { continue };
        add(&mut open, path, secs);
    }
    for (exe, app) in &mut open {
        app.name = crate::utils::exe_description(&app.path).unwrap_or_else(|| exe.clone());
    }
    open
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_line_per_app_with_its_oldest_window() {
        let mut open = BTreeMap::new();
        add(&mut open, r"C:\a\Brave.exe".into(), 60);
        add(&mut open, r"C:\a\brave.exe".into(), 3600);
        add(&mut open, r"C:\a\brave.exe".into(), 5);
        add(&mut open, r"C:\Windows\explorer.exe".into(), 9);
        assert_eq!(open.keys().collect::<Vec<_>>(), ["brave"]);
        assert_eq!(open["brave"].secs, 3600);
    }
}
