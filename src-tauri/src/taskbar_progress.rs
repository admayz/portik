//! How far programs say they are (copying, downloading, installing), for their dock icons. They tell the taskbar with
//! `ITaskbarList3`, which looks for a window named in a property of `Shell_TrayWnd`. While Portik stands in front of
//! Explorer's taskbar (`tray_host`) that window is ours: it notes the progress and passes every message on.
//! The messages are not documented; how they are read and passed on is adapted from Smooth by fursonek (GPL-3.0,
//! https://github.com/fursonek/smooth).
use std::collections::HashMap;
use std::sync::atomic::{AtomicIsize, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock};
use tauri::{AppHandle, Emitter};
use windows::core::w;
use windows::Win32::Foundation::{HANDLE, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::WindowsAndMessaging::{
    ChangeWindowMessageFilterEx, CreateWindowExW, DefWindowProcW, GetClassNameW, GetPropW, InSendMessage, IsWindow,
    PostMessageW, RegisterClassW, RegisterWindowMessageW, RemovePropW, SendMessageTimeoutW, SendNotifyMessageW, SetPropW,
    HWND_BROADCAST, HWND_MESSAGE, MSGFLT_ALLOW, SMTO_ABORTIFHUNG, WINDOW_EX_STYLE, WINDOW_STYLE, WM_USER, WNDCLASSW,
};

const SET_VALUE: u32 = WM_USER + 64;
const SET_STATE: u32 = WM_USER + 65;
/// The value of a finished operation.
const WHOLE: isize = 65534;
const OURS: &str = "PortikTasks";

static LIST: AtomicIsize = AtomicIsize::new(0);
static APP: OnceLock<AppHandle> = OnceLock::new();
static PROGRESS: Mutex<Option<HashMap<isize, Progress>>> = Mutex::new(None);

#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Normal,
    Paused,
    Error,
}

#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize)]
pub struct Progress {
    hwnd: isize,
    percent: u8,
    state: State,
}

/// Keeps what a window says. True when something the dock shows has changed.
fn put(all: &mut HashMap<isize, Progress>, hwnd: isize, message: u32, value: isize) -> bool {
    let was = all.get(&hwnd).copied();
    let now = |percent, state| Some(Progress { hwnd, percent, state });
    let next = match (message, value) {
        (SET_VALUE, _) => now((value.clamp(0, WHOLE) * 100 / WHOLE) as u8, was.map_or(State::Normal, |p| p.state)),
        (_, 2) => now(was.map_or(0, |p| p.percent), State::Normal),
        (_, 4) => now(was.map_or(100, |p| p.percent), State::Error),
        (_, 8) => now(was.map_or(100, |p| p.percent), State::Paused),
        // Finished, or working without knowing for how long.
        _ => None,
    };
    match next {
        Some(p) => all.insert(hwnd, p),
        None => all.remove(&hwnd),
    };
    was != next
}

fn progress() -> MutexGuard<'static, Option<HashMap<isize, Progress>>> {
    PROGRESS.lock().unwrap_or_else(|e| e.into_inner())
}

/// Sends the list to the docks, after letting go of the lock: the main thread asks for it too.
fn tell(all: MutexGuard<'static, Option<HashMap<isize, Progress>>>) {
    let list: Vec<Progress> = all.iter().flat_map(|a| a.values().copied()).collect();
    drop(all);
    if let Some(app) = APP.get() {
        let _ = app.emit("app-progress", list);
    }
}

/// A window that closed in the middle of its work never says it is done.
pub fn closed(hwnd: isize) {
    let mut guard = progress();
    if guard.as_mut().is_some_and(|all| all.remove(&hwnd).is_some()) {
        tell(guard);
    }
}

#[tauri::command]
pub fn get_app_progress() -> Vec<Progress> {
    let mut guard = progress();
    let Some(all) = guard.as_mut() else { return Vec::new() };
    all.retain(|&h, _| unsafe { IsWindow(Some(HWND(h as *mut _))) }.as_bool());
    all.values().copied().collect()
}

/// Where Explorer's own list is noted on its taskbar while ours takes its place.
const REAL: windows::core::PCWSTR = w!("Portik.Tasks");
const TASKS: windows::core::PCWSTR = w!("TaskbandHWND");

/// The window in a property, when it is there and not one of Portik's (this run's or an earlier one's).
unsafe fn foreign(value: HANDLE) -> Option<HWND> {
    let hwnd = HWND(value.0);
    let mut class = [0u16; 32];
    if !IsWindow(Some(hwnd)).as_bool() {
        return None;
    }
    let len = GetClassNameW(hwnd, &mut class).max(0) as usize;
    (String::from_utf16_lossy(&class[..len]) != OURS).then_some(hwnd)
}

unsafe fn real_list() -> Option<HWND> {
    let bar = crate::tray_host::explorer_taskbar()?;
    foreign(GetPropW(bar, REAL)).or_else(|| foreign(GetPropW(bar, TASKS)))
}

/// Explorer can lift its taskbar above ours, and then programs find it first, so it names our list too.
/// Called again and again: a restarted Explorer has a new taskbar and a new list.
pub unsafe fn stand_in() {
    let ours = LIST.load(Ordering::SeqCst);
    let Some(bar) = crate::tray_host::explorer_taskbar().filter(|_| ours != 0) else { return };
    let now = GetPropW(bar, TASKS);
    if now.0 as isize == ours {
        return;
    }
    if let Some(real) = foreign(now) {
        let _ = SetPropW(bar, REAL, Some(HANDLE(real.0)));
    }
    // Only when there is something to give back.
    if foreign(GetPropW(bar, REAL)).is_some() {
        let _ = SetPropW(bar, TASKS, Some(HANDLE(ours as *mut _)));
    }
}

/// Gives Explorer its own list back: when Portik closes, and after a run that died without doing so.
pub fn return_tasks() {
    LIST.store(0, Ordering::SeqCst);
    unsafe {
        let Some(bar) = crate::tray_host::explorer_taskbar() else { return };
        if let Some(real) = foreign(GetPropW(bar, REAL)) {
            if foreign(GetPropW(bar, TASKS)).is_none() {
                let _ = SetPropW(bar, TASKS, Some(HANDLE(real.0)));
            }
        }
        let _ = RemovePropW(bar, REAL);
    }
}

unsafe extern "system" fn list_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if msg < WM_USER {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }
    if msg == SET_VALUE || msg == SET_STATE {
        let mut guard = progress();
        if put(guard.get_or_insert_with(HashMap::new), wparam.0 as isize, msg, lparam.0) {
            tell(guard);
        }
    }
    let Some(real) = real_list() else { return LRESULT(0) };
    if !InSendMessage().as_bool() {
        let _ = PostMessageW(Some(real), msg, wparam, lparam);
        return LRESULT(0);
    }
    let mut answer = 0usize;
    SendMessageTimeoutW(real, msg, wparam, lparam, SMTO_ABORTIFHUNG, 3000, Some(&mut answer));
    LRESULT(answer as isize)
}

pub fn init(app: AppHandle) {
    let _ = APP.set(app);
}

/// Makes our list of tasks and names it on both taskbars. Called on the tray host's thread, which has the message loop.
pub unsafe fn start(host: HWND) -> windows::core::Result<()> {
    let instance = windows::Win32::System::LibraryLoader::GetModuleHandleW(None)?.into();
    let class = WNDCLASSW { lpfnWndProc: Some(list_proc), hInstance: instance, lpszClassName: w!("PortikTasks"), ..Default::default() };
    if RegisterClassW(&class) == 0 {
        return Err(windows::core::Error::from_win32());
    }
    let list = CreateWindowExW(WINDOW_EX_STYLE(0), w!("PortikTasks"), None, WINDOW_STYLE(0), 0, 0, 0, 0, Some(HWND_MESSAGE), None, Some(instance), None)?;
    // With Portik run as administrator, ordinary programs could not reach the window otherwise.
    for msg in WM_USER..WM_USER + 128 {
        let _ = ChangeWindowMessageFilterEx(list, msg, MSGFLT_ALLOW, None);
    }
    LIST.store(list.0 as isize, Ordering::SeqCst);
    let _ = SetPropW(host, TASKS, Some(HANDLE(list.0)));
    stand_in();
    // Programs that keep their taskbar object make a new one when they hear this, and so find ours.
    let _ = SendNotifyMessageW(HWND_BROADCAST, RegisterWindowMessageW(w!("TaskbarButtonCreated")), WPARAM(0), LPARAM(0));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn progress_follows_what_the_window_says() {
        let mut all = HashMap::new();
        let mut go = |message, value| {
            let changed = put(&mut all, 7, message, value);
            (changed, all.get(&7).map(|p| (p.percent, p.state)))
        };
        assert_eq!(go(SET_STATE, 1), (false, None)); // no number to show
        assert_eq!(go(SET_VALUE, WHOLE / 2), (true, Some((50, State::Normal))));
        assert_eq!(go(SET_VALUE, WHOLE / 2 + 1), (false, Some((50, State::Normal)))); // under one per cent more
        assert_eq!(go(SET_STATE, 8), (true, Some((50, State::Paused))));
        assert_eq!(go(SET_VALUE, WHOLE * 9), (true, Some((100, State::Paused))));
        assert_eq!(go(SET_STATE, 0), (true, None));
    }
}
