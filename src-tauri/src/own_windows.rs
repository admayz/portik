//! Quick looks at Portik's own windows from the worker threads. Tauri's getters ask the main thread and wait
//! for its answer; done on every mouse movement that kept the main thread busy all the time.
use std::collections::HashMap;
use std::sync::Mutex;

use tauri::WebviewWindow;
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::HiDpi::GetDpiForWindow;
use windows::Win32::UI::WindowsAndMessaging::{GetWindowThreadProcessId, IsWindowVisible};

static HANDLES: Mutex<Option<HashMap<String, isize>>> = Mutex::new(None);

/// Still a window, and still one of ours. A closed screen's windows are made anew under the same label.
fn is_ours(hwnd: HWND) -> bool {
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    pid == std::process::id()
}

pub fn handle(win: &WebviewWindow) -> Option<HWND> {
    let known = HANDLES.lock().ok().and_then(|map| map.as_ref()?.get(win.label()).copied());
    if let Some(hwnd) = known.map(|h| HWND(h as *mut _)).filter(|h| is_ours(*h)) {
        return Some(hwnd);
    }
    // Asked without holding the lock: the main thread may be waiting for it.
    let hwnd = HWND(win.hwnd().ok()?.0 as *mut _);
    if let Ok(mut map) = HANDLES.lock() {
        map.get_or_insert_with(HashMap::new).insert(win.label().to_string(), hwnd.0 as isize);
    }
    // Windows can give the number of a closed window to another one of ours, so forget it when this one goes.
    let (label, gone) = (win.label().to_string(), hwnd.0 as isize);
    win.on_window_event(move |event| {
        if let (tauri::WindowEvent::Destroyed, Ok(mut map)) = (event, HANDLES.lock()) {
            if let Some(map) = map.as_mut().filter(|map| map.get(&label) == Some(&gone)) {
                map.remove(&label);
            }
        }
    });
    Some(hwnd)
}

pub fn visible(win: &WebviewWindow) -> bool {
    handle(win).is_some_and(|hwnd| unsafe { IsWindowVisible(hwnd) }.as_bool())
}

pub fn scale(win: &WebviewWindow) -> f64 {
    let dpi = handle(win).map_or(0, |hwnd| unsafe { GetDpiForWindow(hwnd) });
    if dpi == 0 { 1.0 } else { dpi as f64 / 96.0 }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_window_that_is_gone_is_not_ours() {
        assert!(!super::is_ours(windows::Win32::Foundation::HWND(std::ptr::null_mut())));
    }
}
