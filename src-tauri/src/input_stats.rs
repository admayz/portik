//! How often each key and mouse button was pressed, per day, for the heat map. Only counts: no order, no text, so what
//! was typed cannot be rebuilt. Keys are listened to passively (Raw Input), never intercepted or delayed.
use std::collections::{BTreeMap, HashSet};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Instant;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Input::*;
use windows::Win32::UI::WindowsAndMessaging::*;

/// day -> key id (scan code, +57344 for the extended keys; "left", "right"... for the mouse) -> presses
pub type History = BTreeMap<String, BTreeMap<String, u64>>;

#[derive(Default)]
struct State {
    history: History,
    file: Option<PathBuf>,
    held: HashSet<u16>, // so a key held down counts once, not once per auto-repeat
    today: String,
    dirty: bool,
    mouse_off: bool,
    last_save: Option<Instant>,
    window: isize,
    enabled: bool,
}

static STATE: Mutex<Option<State>> = Mutex::new(None);

fn with<T>(f: impl FnOnce(&mut State) -> T) -> T {
    let mut guard = STATE.lock().unwrap_or_else(|e| e.into_inner());
    f(guard.get_or_insert_with(State::default))
}

fn add(s: &mut State, id: String, n: u64) {
    if s.today.is_empty() {
        s.today = crate::usage::today();
    }
    *s.history.entry(s.today.clone()).or_default().entry(id).or_insert(0) += n;
    s.dirty = true;
}

/// One keyboard report: `down` false is the release.
fn key(s: &mut State, scan: u16, extended: bool, down: bool) {
    // 0 and 0xFF are filler reports some keyboards send around the extended keys.
    if scan == 0 || scan >= 0xFF {
        return;
    }
    let code = scan | if extended { 0xE000 } else { 0 };
    if !down {
        s.held.remove(&code);
    } else if s.held.insert(code) {
        add(s, code.to_string(), 1);
    }
}

fn mouse(s: &mut State, flags: u16, data: u16) {
    for (bit, name) in [(0x1, "left"), (0x4, "right"), (0x10, "middle"), (0x40, "back"), (0x100, "forward")] {
        if flags & bit != 0 {
            add(s, name.into(), 1);
        }
    }
    if flags & 0x800 != 0 {
        // Touchpads report many small steps; a wheel notch is 120.
        add(s, "wheel".into(), ((data as i16).unsigned_abs() as u64 / 120).max(1));
    }
}

unsafe extern "system" fn proc(window: HWND, message: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if message == WM_INPUT {
        let mut raw = RAWINPUT::default();
        let mut size = std::mem::size_of::<RAWINPUT>() as u32;
        let header = std::mem::size_of::<RAWINPUTHEADER>() as u32;
        let got = GetRawInputData(HRAWINPUT(lparam.0 as _), RID_INPUT, Some(&mut raw as *mut _ as _), &mut size, header);
        if got != u32::MAX {
            if raw.header.dwType == RIM_TYPEKEYBOARD.0 {
                let k = raw.data.keyboard;
                if k.ExtraInformation as usize != crate::clipboard::PASTE_MARK {
                    with(|s| key(s, k.MakeCode, k.Flags & 2 != 0, k.Flags & 1 == 0));
                }
            } else if raw.header.dwType == RIM_TYPEMOUSE.0 {
                let m = raw.data.mouse.Anonymous.Anonymous;
                if m.usButtonFlags != 0 {
                    with(|s| mouse(s, m.usButtonFlags, m.usButtonData));
                }
            }
        }
    }
    DefWindowProcW(window, message, wparam, lparam)
}

/// Starts or stops listening. Stopped means Windows sends nothing at all.
fn listen(window: isize, on: bool) {
    let device = |usage: u16| RAWINPUTDEVICE {
        usUsagePage: 1,
        usUsage: usage,
        dwFlags: if on { RIDEV_INPUTSINK } else { RIDEV_REMOVE },
        hwndTarget: HWND(if on { window as _ } else { std::ptr::null_mut() }),
    };
    unsafe {
        let _ = RegisterRawInputDevices(&[device(6), device(2)], std::mem::size_of::<RAWINPUTDEVICE>() as u32);
    }
}

fn off_file(history_file: &std::path::Path) -> PathBuf {
    history_file.with_file_name("input-stats.off")
}

/// Reads the history and starts the listening thread (its own message-only window).
pub fn start(data_dir: Option<PathBuf>) {
    let file = data_dir.map(|d| d.join("input-stats.json"));
    with(|s| {
        s.history = file.as_deref().map(crate::usage::read).unwrap_or_default();
        s.enabled = !file.as_deref().is_some_and(|f| off_file(f).exists());
        s.file = file;
    });
    std::thread::Builder::new()
        .name("portik-input".into())
        .spawn(|| unsafe {
            let class = windows::core::w!("PortikInput");
            RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(proc), lpszClassName: class, ..Default::default() });
            let Ok(window) = CreateWindowExW(Default::default(), class, class, Default::default(), 0, 0, 0, 0, Some(HWND_MESSAGE), None, None, None) else { return };
            let on = with(|s| {
                s.window = window.0 as isize;
                s.enabled
            });
            if on {
                listen(window.0 as isize, true);
            }
            let mut message = MSG::default();
            while GetMessageW(&mut message, None, 0, 0).0 > 0 {
                DispatchMessageW(&message);
            }
        })
        .ok();
}

fn listen_mouse(window: isize, on: bool) {
    let mouse = RAWINPUTDEVICE {
        usUsagePage: 1,
        usUsage: 2,
        dwFlags: if on { RIDEV_INPUTSINK } else { RIDEV_REMOVE },
        hwndTarget: HWND(if on { window as _ } else { std::ptr::null_mut() }),
    };
    unsafe {
        let _ = RegisterRawInputDevices(&[mouse], std::mem::size_of::<RAWINPUTDEVICE>() as u32);
    }
}

/// Called by the monitor about once a second: rolls the day over and saves once a minute.
pub fn tick() {
    with(|s| {
        // A gaming mouse would wake this thread on every movement; clicks in full screen go uncounted.
        let quiet = crate::state::CURRENT_FOREGROUND_FULLSCREEN.load(std::sync::atomic::Ordering::Relaxed);
        if s.enabled && s.window != 0 && quiet != s.mouse_off {
            s.mouse_off = quiet;
            listen_mouse(s.window, !quiet);
        }
        s.today = crate::usage::today();
        if s.dirty && s.last_save.is_none_or(|t| t.elapsed().as_secs() >= 60) {
            s.dirty = false;
            s.last_save = Some(Instant::now());
            if let Some(f) = &s.file {
                crate::usage::write(f, &s.history);
            }
        }
    });
}

#[derive(serde::Serialize)]
pub struct Report {
    enabled: bool,
    history: History,
}

#[tauri::command]
pub fn input_stats() -> Report {
    with(|s| Report { enabled: s.enabled, history: s.history.clone() })
}

#[tauri::command]
pub fn input_stats_enable(on: bool) {
    let window = with(|s| {
        s.enabled = on;
        s.held.clear();
        if let Some(f) = &s.file {
            let off = off_file(f);
            let _ = if on { std::fs::remove_file(off) } else { std::fs::write(off, []) };
        }
        s.window
    });
    if window != 0 {
        listen(window, on);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_held_key_counts_once_and_extended_keys_are_separate() {
        let mut s = State { today: "d".into(), ..Default::default() };
        for _ in 0..5 {
            key(&mut s, 17, false, true); // auto-repeat
        }
        key(&mut s, 17, false, false);
        key(&mut s, 17, false, true);
        key(&mut s, 29, true, true);
        key(&mut s, 0xFF, false, true);
        mouse(&mut s, 0x1 | 0x4, 0);
        mouse(&mut s, 0x800, (-240i16) as u16);
        let day = &s.history["d"];
        assert_eq!((day["17"], day["57373"], day["left"], day["right"], day["wheel"]), (2, 1, 1, 1, 2));
        assert_eq!(day.len(), 5);
    }
}
