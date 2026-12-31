//! Keeps the window in front above all the others (Alt+Shift+P; pressed again, lets it go).

use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::{COLORREF, HWND};
use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_BORDER_COLOR};
use windows::Win32::UI::WindowsAndMessaging::{
    GetAncestor, GetClassNameW, GetForegroundWindow, GetShellWindow, GetWindowLongPtrW, GetWindowThreadProcessId, IsWindow, IsWindowVisible,
    SetWindowPos, GA_ROOT, GA_ROOTOWNER, GWL_EXSTYLE, HWND_NOTOPMOST, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, WS_EX_TOPMOST,
};

/// Windows 11 draws the border of a kept window in this colour (0x00BBGGRR); Windows 10 ignores it.
const BORDER: u32 = 0x00FF_8C5B;
const DEFAULT_BORDER: u32 = 0xFFFF_FFFF;

/// The windows Portik put on top, with their process, so that they are let go when it closes.
static KEPT: Mutex<Vec<(isize, u32)>> = Mutex::new(Vec::new());

fn process_of(window: HWND) -> u32 {
    let mut id = 0;
    unsafe { GetWindowThreadProcessId(window, Some(&mut id)) };
    id
}

fn is_on_top(window: HWND) -> bool {
    unsafe { GetWindowLongPtrW(window, GWL_EXSTYLE) as u32 & WS_EX_TOPMOST.0 != 0 }
}

/// The desktop, the taskbar and Portik's own windows are left as they are.
fn can_keep(window: HWND) -> bool {
    if window.is_invalid() || window == unsafe { GetShellWindow() } || process_of(window) == std::process::id() {
        return false;
    }
    let mut name = [0u16; 64];
    let length = unsafe { GetClassNameW(window, &mut name) } as usize;
    !matches!(String::from_utf16_lossy(&name[..length]).as_str(), "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd")
}

/// True when the window is now as asked. Windows refuses a program that runs as administrator while Portik does not.
fn set(window: HWND, on: bool) -> bool {
    let after = if on { HWND_TOPMOST } else { HWND_NOTOPMOST };
    let moved = unsafe { SetWindowPos(window, Some(after), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE) };
    if moved.is_err() || is_on_top(window) != on {
        return false;
    }
    let colour = COLORREF(if on { BORDER } else { DEFAULT_BORDER });
    let _ = unsafe { DwmSetWindowAttribute(window, DWMWA_BORDER_COLOR, &colour as *const _ as _, std::mem::size_of::<COLORREF>() as u32) };
    let mut kept = KEPT.lock().unwrap_or_else(|e| e.into_inner());
    kept.retain(|&(w, _)| w != window.0 as isize && unsafe { IsWindow(Some(HWND(w as _))) }.as_bool());
    if on {
        kept.push((window.0 as isize, process_of(window)));
    }
    true
}

/// The window in front, or the one that owns it, so that a dialog keeps its program on top.
fn front() -> HWND {
    let window = unsafe { GetForegroundWindow() };
    let owner = unsafe { GetAncestor(window, GA_ROOTOWNER) };
    // Some programs hang their windows from a hidden one.
    if unsafe { IsWindowVisible(owner) }.as_bool() {
        owner
    } else {
        unsafe { GetAncestor(window, GA_ROOT) }
    }
}

/// Flips the window in front and tells the notch what it is now (null: that window cannot be kept on top).
pub fn toggle(app: &AppHandle) {
    let window = front();
    let now = if can_keep(window) {
        let on = !is_on_top(window);
        set(window, on).then_some(on)
    } else {
        None
    };
    let _ = app.emit("window-on-top", now);
}

/// Portik is closing: nothing it put on top stays there with no key to let it go.
pub fn release_all() {
    let kept = std::mem::take(&mut *KEPT.lock().unwrap_or_else(|e| e.into_inner()));
    for (handle, process) in kept {
        let window = HWND(handle as _);
        // A closed window's handle can be given to another one.
        if unsafe { IsWindow(Some(window)) }.as_bool() && process_of(window) == process {
            set(window, false);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::core::w;
    use windows::Win32::UI::WindowsAndMessaging::{CreateWindowExW, DestroyWindow, WINDOW_EX_STYLE, WS_OVERLAPPEDWINDOW};

    #[test]
    fn a_window_is_put_on_top_and_let_go() {
        let window =
            unsafe { CreateWindowExW(WINDOW_EX_STYLE(0), w!("STATIC"), w!("test"), WS_OVERLAPPEDWINDOW, 0, 0, 100, 100, None, None, None, None) }
                .unwrap();
        assert!(!is_on_top(window));
        assert!(set(window, true));
        assert!(is_on_top(window));
        release_all();
        assert!(!is_on_top(window));
        // Its own windows are never taken by the shortcut.
        assert!(!can_keep(window));
        unsafe { DestroyWindow(window) }.unwrap();
    }
}
