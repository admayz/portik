//! Window layouts: where the open windows are, kept under a name and brought back by hand, or by themselves when the
//! screens they were saved with are there again and when Portik starts.
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use windows::core::{w, BOOL, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, RECT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::Graphics::Gdi::{EnumDisplayDevicesW, EnumDisplayMonitors, GetMonitorInfoW, DISPLAY_DEVICEW, HDC, HMONITOR, MONITORINFO, MONITORINFOEXW};
use windows::Win32::System::DataExchange::{GlobalAddAtomW, GlobalDeleteAtom, GlobalFindAtomW};
use windows::Win32::UI::WindowsAndMessaging::*;

mod plan;
use plan::{Area, Layout, Placed, Screen};

use crate::toolbox::wide;

unsafe extern "system" fn collect(hwnd: HWND, out: LPARAM) -> BOOL {
    let out = &mut *(out.0 as *mut Vec<HWND>);
    out.push(hwnd);
    true.into()
}

fn area(r: &RECT) -> Area {
    [r.left, r.top, r.right - r.left, r.bottom - r.top]
}

/// The windows a person would call open: what Alt+Tab shows, without our own and without minimized ones.
fn open_windows() -> Vec<(HWND, Placed)> {
    let mut all: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut all as *mut _ as isize));
    }
    let exes = crate::toolbox::process_names();
    all.into_iter()
        .filter_map(|hwnd| unsafe {
            let tool = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0;
            let owned = GetWindow(hwnd, GW_OWNER).is_ok_and(|o| !o.is_invalid());
            let mut cloaked = 0u32;
            let _ = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, (&mut cloaked as *mut u32).cast(), 4);
            if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() || tool || owned || cloaked != 0 {
                return None;
            }
            let mut title = [0u16; 256];
            GetWindowTextW(hwnd, &mut title);
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            let mut r = RECT::default();
            if title[0] == 0 || pid == std::process::id() || GetWindowRect(hwnd, &mut r).is_err() {
                return None;
            }
            let exe = exes.get(&pid)?.clone();
            Some((hwnd, Placed { exe, title: wide(&title), rect: area(&r), max: IsZoomed(hwnd).as_bool() }))
        })
        .collect()
}

unsafe extern "system" fn add_screen(monitor: HMONITOR, _: HDC, _: *mut RECT, out: LPARAM) -> BOOL {
    const EDD_GET_DEVICE_INTERFACE_NAME: u32 = 1;
    let out = &mut *(out.0 as *mut Vec<Screen>);
    let mut info = MONITORINFOEXW { monitorInfo: MONITORINFO { cbSize: std::mem::size_of::<MONITORINFOEXW>() as u32, ..Default::default() }, ..Default::default() };
    if GetMonitorInfoW(monitor, &mut info as *mut _ as *mut MONITORINFO).as_bool() {
        let mut device = DISPLAY_DEVICEW { cb: std::mem::size_of::<DISPLAY_DEVICEW>() as u32, ..Default::default() };
        let known = EnumDisplayDevicesW(PCWSTR(info.szDevice.as_ptr()), 0, &mut device, EDD_GET_DEVICE_INTERFACE_NAME).as_bool();
        out.push(Screen { id: if known { wide(&device.DeviceID) } else { String::new() }, rect: area(&info.monitorInfo.rcMonitor) });
    }
    true.into()
}

fn screens() -> Vec<Screen> {
    let mut all: Vec<Screen> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(add_screen), LPARAM(&mut all as *mut _ as isize));
    }
    all
}

static LAYOUTS: Mutex<()> = Mutex::new(());

fn file(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("layouts.json"))
}

/// A missing file is an empty list; an unreadable one is an error, so saving never wipes it.
fn read(path: &std::path::Path) -> Result<Vec<Layout>, String> {
    match std::fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| "Kayıtlı düzenler okunamadı".to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(e.to_string()),
    }
}

fn write(path: &std::path::Path, all: &[Layout]) -> Result<(), String> {
    crate::utils::write_atomic(path, &serde_json::to_string_pretty(all).map_err(|e| e.to_string())?)
}

#[derive(serde::Serialize)]
pub struct Summary {
    pub name: String,
    windows: usize,
    screens: usize,
    auto: bool,
}

fn summary(all: &[Layout]) -> Vec<Summary> {
    all.iter().map(|l| Summary { name: l.name.clone(), windows: l.windows.len(), screens: l.screens.len(), auto: l.auto }).collect()
}

/// Reads the layouts, lets `change` alter them and writes them back.
fn edit(app: &tauri::AppHandle, change: impl FnOnce(&mut Vec<Layout>) -> Result<(), String>) -> Result<Vec<Summary>, String> {
    let _held = LAYOUTS.lock().map_err(|e| e.to_string())?;
    let path = file(app)?;
    let mut all = read(&path)?;
    change(&mut all)?;
    // A round under way may be of a layout that was just turned off, deleted or saved anew.
    RUN.fetch_add(1, Ordering::SeqCst);
    write(&path, &all)?;
    Ok(summary(&all))
}

fn load(app: &tauri::AppHandle) -> Result<Vec<Layout>, String> {
    let _held = LAYOUTS.lock().map_err(|e| e.to_string())?;
    read(&file(app)?)
}

#[tauri::command]
pub fn layout_list(app: tauri::AppHandle) -> Result<Vec<Summary>, String> {
    Ok(summary(&load(&app)?))
}

#[tauri::command]
pub fn layout_save(app: tauri::AppHandle, name: String) -> Result<Vec<Summary>, String> {
    let name = name.trim().to_string();
    if name.is_empty() || name.chars().count() > 40 {
        return Err("Düzene 1-40 harflik bir ad ver".into());
    }
    edit(&app, |all| {
        let auto = all.iter().any(|l| l.name == name && l.auto);
        let windows = open_windows().into_iter().map(|(_, p)| p).collect();
        all.retain(|l| l.name != name);
        all.push(Layout { name, windows, screens: screens(), auto });
        if auto {
            let last = all.len() - 1;
            plan::only_one(all, last);
        }
        Ok(())
    })
}

#[tauri::command]
pub fn layout_delete(app: tauri::AppHandle, name: String) -> Result<Vec<Summary>, String> {
    edit(&app, |all| {
        all.retain(|l| l.name != name);
        Ok(())
    })
}

/// Lets a layout come back by itself, or stops that. Moves nothing now.
#[tauri::command]
pub fn layout_auto(app: tauri::AppHandle, name: String, on: bool) -> Result<Vec<Summary>, String> {
    edit(&app, |all| {
        let i = all.iter().position(|l| l.name == name).ok_or("Düzen bulunamadı")?;
        all[i].auto = on;
        if on {
            if all[i].screens.is_empty() {
                all[i].screens = screens();
            }
            plan::only_one(all, i);
        }
        Ok(())
    })
}

/// Fails for a program running as administrator.
fn place(hwnd: HWND, now: &Placed, to: Area, max: bool, screens: &[Screen]) -> bool {
    let near = now.rect.iter().zip(to).all(|(a, b)| (a - b).abs() <= 2);
    if now.max == max && (near || max && plan::screen_of(&now.rect, screens) == plan::screen_of(&to, screens)) {
        return true;
    }
    let [x, y, w, h] = to;
    unsafe {
        if IsHungAppWindow(hwnd).as_bool() {
            return false;
        }
        // A maximized window has to be let go before it can change screens.
        if now.max {
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        }
        let set = || SetWindowPos(hwnd, None, x, y, w, h, SWP_NOZORDER | SWP_NOACTIVATE).is_ok();
        let mut r = RECT::default();
        let mut moved = set();
        // On a screen with another scale the program resizes itself when it arrives.
        if moved && GetWindowRect(hwnd, &mut r).is_ok() && area(&r) != to {
            moved = set();
        }
        if max {
            let _ = ShowWindow(hwnd, SW_MAXIMIZE);
        }
        moved
    }
}

/// Moves the programs that are open back to their saved places; answers (moved, saved). Starts nothing.
#[tauri::command(async)]
pub fn layout_apply(app: tauri::AppHandle, name: String) -> Result<(usize, usize), String> {
    // A layout still on its way by itself must not undo the one picked by hand.
    RUN.fetch_add(1, Ordering::SeqCst);
    let layout = load(&app)?.into_iter().find(|l| l.name == name).ok_or("Düzen bulunamadı")?;
    let all = layout.windows.len();
    let mut left: Vec<Placed> = layout.windows;
    Ok((put(&mut left, &layout.screens, &screens(), &open_windows()).1, all))
}

/// Puts the open windows in the places that are `left` and takes those off the list. Answers the windows it used and
/// how many of them are in place.
fn put(left: &mut Vec<Placed>, saved: &[Screen], now: &[Screen], open: &[(HWND, Placed)]) -> (Vec<isize>, usize) {
    let before = unsafe { GetForegroundWindow() };
    let placed: Vec<Placed> = open.iter().map(|(_, p)| p.clone()).collect();
    let (mut used, mut done, mut moved) = (Vec::new(), HashSet::new(), 0);
    for (s, o) in plan::pair(left, &placed) {
        let to = plan::target(&left[s].rect, saved, now);
        if to.is_some_and(|to| place(open[o].0, &placed[o], to, left[s].max, now)) {
            moved += 1;
        }
        used.push(open[o].0 .0 as isize);
        done.insert(s);
    }
    let mut i = 0;
    left.retain(|_| {
        i += 1;
        !done.contains(&(i - 1))
    });
    // Maximizing brings a window to the front.
    unsafe {
        if !before.is_invalid() && GetForegroundWindow() != before {
            let _ = SetForegroundWindow(before);
        }
    }
    (used, moved)
}

// ── Coming back by itself ───────────────────────────────────────────────────────

/// After a start, programs that open with Windows are still arriving.
const START_WAIT: Duration = Duration::from_secs(120);
/// Windows 11 puts back some windows itself after a screen returns.
const SCREEN_WAIT: Duration = Duration::from_secs(10);
const SETTLE: Duration = Duration::from_millis(2500);

/// The newest round of bringing back; an older one stops.
static RUN: AtomicU64 = AtomicU64::new(0);
static CHANGE: AtomicU64 = AtomicU64::new(0);
/// Set when a screen came or went since the last time all was quiet. A game changing the resolution doesn't count.
static CHANGED: AtomicBool = AtomicBool::new(false);
static SETTLED: Mutex<Vec<String>> = Mutex::new(Vec::new());
static START_UNTIL: Mutex<Option<Instant>> = Mutex::new(None);

fn ids() -> Vec<String> {
    let mut ids: Vec<String> = screens().into_iter().map(|s| s.id).collect();
    ids.sort();
    ids
}

fn settled() -> std::sync::MutexGuard<'static, Vec<String>> {
    SETTLED.lock().unwrap_or_else(|e| e.into_inner())
}

const SEEN: PCWSTR = w!("PortikLayoutsSeen");
const UPDATING: PCWSTR = w!("PortikLayoutsUpdating");

/// Marks that Portik closes for an update and comes back by itself. Global atoms last until the user signs out.
pub fn update_starts() {
    unsafe {
        if GlobalFindAtomW(UPDATING) == 0 {
            GlobalAddAtomW(UPDATING);
        }
    }
}

pub fn update_failed() {
    unsafe {
        let atom = GlobalFindAtomW(UPDATING);
        if atom != 0 {
            GlobalDeleteAtom(atom);
        }
    }
}

/// True when Portik restarted itself while the user was working: the windows are where they want them.
fn came_back() -> bool {
    unsafe {
        let updated = GlobalFindAtomW(UPDATING) != 0;
        update_failed();
        let seen = GlobalFindAtomW(SEEN) != 0;
        if !seen {
            GlobalAddAtomW(SEEN);
        }
        // Turning the computer off can look like a crash, so the first start after signing in never counts.
        seen && (updated || crate::state::RELAUNCHED.load(Ordering::Relaxed))
    }
}

pub fn start(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        *settled() = ids();
        if came_back() {
            return;
        }
        *START_UNTIL.lock().unwrap_or_else(|e| e.into_inner()) = Some(Instant::now() + START_WAIT);
        let run = RUN.fetch_add(1, Ordering::SeqCst) + 1;
        std::thread::sleep(SETTLE);
        bring_back(&app, run);
    });
}

/// Windows says a screen came, went or changed; it says so several times for one plug.
pub fn screens_changed(app: tauri::AppHandle) {
    let change = CHANGE.fetch_add(1, Ordering::SeqCst) + 1;
    std::thread::spawn(move || {
        if ids() != *settled() {
            CHANGED.store(true, Ordering::SeqCst);
        }
        std::thread::sleep(SETTLE);
        if CHANGE.load(Ordering::SeqCst) != change || !CHANGED.swap(false, Ordering::SeqCst) {
            return;
        }
        *settled() = ids();
        bring_back(&app, RUN.fetch_add(1, Ordering::SeqCst) + 1);
    });
}

fn bring_back(app: &tauri::AppHandle, run: u64) {
    let mine = |all: Vec<Layout>, now: &[Screen]| all.into_iter().find(|l| l.auto && plan::fits(&l.screens, now));
    let Some(layout) = load(app).ok().and_then(|all| mine(all, &screens())) else { return };
    let after_start = START_UNTIL.lock().unwrap_or_else(|e| e.into_inner()).unwrap_or_else(Instant::now);
    let until = after_start.max(Instant::now() + SCREEN_WAIT);
    let moved = arrive(&layout, &layout.screens, until, run);
    crate::diagnostics::log(&format!("window layout came back: {moved} of {} windows", layout.windows.len()));
}

/// A layout asked for by a work mode: applied to whatever screens are there, waiting `wait` for windows still to open.
pub fn bring(app: &tauri::AppHandle, name: &str, wait: Duration) -> Result<(), String> {
    let run = RUN.fetch_add(1, Ordering::SeqCst) + 1;
    let layout = load(app)?.into_iter().find(|l| l.name == name).ok_or("Düzen bulunamadı")?;
    arrive(&layout, &screens(), Instant::now() + wait, run);
    Ok(())
}

/// Puts the windows of `layout` in place as they turn up, until all are or the time is over; stops when the screens are
/// no longer `fit` or a newer round starts. Answers how many moved.
fn arrive(layout: &Layout, fit: &[Screen], until: Instant, run: u64) -> usize {
    let mut left = layout.windows.clone();
    let mut used: HashSet<isize> = HashSet::new();
    let mut before: Option<HashSet<isize>> = None;
    let mut moved = 0;
    while RUN.load(Ordering::SeqCst) == run {
        let now = screens();
        // Another screen came or went; that starts its own round.
        if !plan::fits(fit, &now) {
            break;
        }
        // Not under a game or a film.
        if !crate::utils::is_window_fullscreen(unsafe { GetForegroundWindow() }) {
            let open = open_windows();
            let here: HashSet<isize> = open.iter().map(|(h, _)| h.0 as isize).collect();
            // A window that just opened may still be a splash screen or have no title of its own yet.
            let ready: Vec<_> = open
                .into_iter()
                .filter(|(h, _)| !used.contains(&(h.0 as isize)) && before.as_ref().is_none_or(|b| b.contains(&(h.0 as isize))))
                .collect();
            let (took, placed) = put(&mut left, &layout.screens, &now, &ready);
            used.extend(took);
            moved += placed;
            before = Some(here);
        }
        if left.is_empty() || Instant::now() >= until {
            break;
        }
        std::thread::sleep(Duration::from_secs(3));
    }
    moved
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wait_for<T>(mut look: impl FnMut() -> Option<T>) -> Option<T> {
        (0..60).find_map(|_| {
            std::thread::sleep(Duration::from_millis(250));
            look()
        })
    }

    #[test]
    fn a_real_window_goes_back_to_its_place() {
        let had: HashSet<isize> = open_windows().iter().map(|(h, _)| h.0 as isize).collect();
        let mut child = std::process::Command::new("notepad.exe").spawn().unwrap();
        let find = || open_windows().into_iter().find(|(h, p)| !had.contains(&(h.0 as isize)) && p.exe.eq_ignore_ascii_case("notepad.exe"));
        let (hwnd, _) = wait_for(find).expect("Notepad opens");
        let here = screens();
        let [x, y, w, h] = here[0].rect;
        let home = [x + w / 8, y + h / 8, w / 2, h / 2];
        let away = [x + w / 4, y + h / 4, w / 3, h / 3];
        let now = || open_windows().into_iter().find(|(h, _)| *h == hwnd).unwrap().1;
        let mut seen = Vec::new();
        for max in [false, true, false] {
            assert!(place(hwnd, &now(), away, !max, &here));
            let mut left = vec![Placed { rect: home, max, ..now() }, Placed { exe: "missing.exe".into(), ..now() }];
            let (used, moved) = put(&mut left, &here, &here, &[(hwnd, now())]);
            seen.push((used.len(), moved, left.len(), now().max == max, max || now().rect == home));
        }
        unsafe {
            let _ = PostMessageW(Some(hwnd), WM_CLOSE, Default::default(), Default::default());
        }
        let _ = child.kill();
        assert_eq!(seen, vec![(1, 1, 1, true, true); 3]);
    }
}
