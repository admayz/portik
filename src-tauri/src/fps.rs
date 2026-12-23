//! FPS of the window in front, counted from DXGI and D3D9 "present" events (ETW), the same source PresentMon uses.
//! Windows only lets administrators and the "Performance Log Users" group start such a trace, so without that
//! membership the command reports `denied` and Portik shows how to fix it. The trace runs only while a widget asks.
use serde::Serialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::{Arc, Mutex};
use windows::core::{GUID, PCWSTR, PWSTR};
use windows::Win32::Foundation::{ERROR_ACCESS_DENIED, ERROR_ALREADY_EXISTS, ERROR_SUCCESS};
use windows::Win32::System::Diagnostics::Etw::*;

const SESSION: &str = "PortikFps";
const DXGI: GUID = GUID::from_u128(0xCA11C036_0102_4A2D_A6AD_F03CFED5D3C9);
const D3D9: GUID = GUID::from_u128(0x783ACA0A_790E_4D7F_8451_AA850511C6B9);
const DXGI_PRESENT_START: u16 = 42;
const D3D9_PRESENT_START: u16 = 1;
/// Below this many presents a second a window is a mostly idle app, not a game.
const MIN_FPS: u32 = 5;
const IDLE_STOP_MS: i64 = 30_000;

static COUNTS: Mutex<Option<HashMap<u32, u32>>> = Mutex::new(None);
static RUNNING: AtomicBool = AtomicBool::new(false);
static LAST_ASK: AtomicI64 = AtomicI64::new(0);
static STATE: Mutex<Fps> = Mutex::new(Fps { fps: None, frame_ms: None, name: None, error: None });

#[derive(Serialize, Clone, Default)]
pub struct Fps {
    pub(crate) fps: Option<u32>,
    pub(crate) frame_ms: Option<f32>,
    pub(crate) name: Option<String>,
    /// "denied" when Windows refuses the trace, otherwise a short reason.
    pub(crate) error: Option<String>,
}

/// The presenting process to show: the one in front, if it is drawing enough frames.
fn pick(counts: &HashMap<u32, u32>, foreground: u32) -> Option<u32> {
    counts.get(&foreground).copied().filter(|c| *c >= MIN_FPS)
}

fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn process_name(pid: u32) -> Option<String> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 520];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
        let _ = CloseHandle(h);
        ok.then(|| String::from_utf16_lossy(&buf[..len as usize]))
            .and_then(|p| std::path::Path::new(&p).file_stem().map(|s| s.to_string_lossy().into_owned()))
    }
}

fn foreground_pid() -> u32 {
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(GetForegroundWindow(), Some(&mut pid)) };
    pid
}

unsafe extern "system" fn on_event(rec: *mut EVENT_RECORD) {
    let h = &(*rec).EventHeader;
    let id = h.EventDescriptor.Id;
    if (h.ProviderId == DXGI && id == DXGI_PRESENT_START) || (h.ProviderId == D3D9 && id == D3D9_PRESENT_START) {
        if let Ok(mut c) = COUNTS.lock() {
            *c.get_or_insert_with(HashMap::new).entry(h.ProcessId).or_insert(0) += 1;
        }
    }
}

/// Properties block: the struct followed by room for the session name, as StartTrace requires.
fn properties() -> Vec<u64> {
    let size = std::mem::size_of::<EVENT_TRACE_PROPERTIES>() + (SESSION.len() + 1) * 2;
    let mut buf = vec![0u64; size.div_ceil(8)];
    let p = buf.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES;
    unsafe {
        (*p).Wnode.BufferSize = size as u32;
        (*p).Wnode.Flags = WNODE_FLAG_TRACED_GUID;
        (*p).Wnode.ClientContext = 1; // QPC timestamps
        (*p).LogFileMode = EVENT_TRACE_REAL_TIME_MODE;
        (*p).LoggerNameOffset = std::mem::size_of::<EVENT_TRACE_PROPERTIES>() as u32;
    }
    buf
}

pub fn stop_session() {
    let name: Vec<u16> = SESSION.encode_utf16().chain([0]).collect();
    let mut props = properties();
    unsafe {
        let _ = ControlTraceW(CONTROLTRACE_HANDLE { Value: 0 }, PCWSTR(name.as_ptr()), props.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES, EVENT_TRACE_CONTROL_STOP);
    }
}

/// Called when Portik quits: a trace belongs to Windows, not to the process, and would otherwise keep running.
pub fn shutdown() {
    if RUNNING.load(Ordering::SeqCst) {
        stop_session();
    }
}

/// Starts the trace and blocks in ProcessTrace until `stop_session` ends it. Err carries the reason.
fn run_session() -> Result<(), String> {
    let name: Vec<u16> = SESSION.encode_utf16().chain([0]).collect();
    unsafe {
        let mut handle = CONTROLTRACE_HANDLE::default();
        let mut props = properties();
        let mut r = StartTraceW(&mut handle, PCWSTR(name.as_ptr()), props.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES);
        if r == ERROR_ALREADY_EXISTS {
            // A session left behind by a crashed run.
            stop_session();
            props = properties();
            r = StartTraceW(&mut handle, PCWSTR(name.as_ptr()), props.as_mut_ptr() as *mut EVENT_TRACE_PROPERTIES);
        }
        if r == ERROR_ACCESS_DENIED {
            return Err("denied".into());
        }
        if r != ERROR_SUCCESS {
            return Err(format!("trace {}", r.0));
        }
        for guid in [&DXGI, &D3D9] {
            let e = EnableTraceEx2(handle, guid, EVENT_CONTROL_CODE_ENABLE_PROVIDER.0, TRACE_LEVEL_INFORMATION as u8, 0, 0, 0, None);
            if e != ERROR_SUCCESS {
                stop_session();
                return Err(format!("provider {}", e.0));
            }
        }
        let mut log = EVENT_TRACE_LOGFILEW::default();
        log.LoggerName = PWSTR(name.as_ptr() as *mut u16);
        log.Anonymous1.ProcessTraceMode = PROCESS_TRACE_MODE_REAL_TIME | PROCESS_TRACE_MODE_EVENT_RECORD;
        log.Anonymous2.EventRecordCallback = Some(on_event);
        let trace = OpenTraceW(&mut log);
        if trace.Value == u64::MAX {
            stop_session();
            return Err("open trace".into());
        }
        let _ = ProcessTrace(&[trace], None, None);
        let _ = CloseTrace(trace);
    }
    Ok(())
}

fn set_state(f: impl FnOnce(&mut Fps)) {
    if let Ok(mut s) = STATE.lock() {
        f(&mut s);
    }
}

/// Runs the trace and turns the per-second counts into a result until nobody has asked for a while.
fn manage() {
    let done = Arc::new(AtomicBool::new(false));
    let d2 = done.clone();
    if let Ok(mut c) = COUNTS.lock() {
        *c = None;
    }
    set_state(|s| *s = Fps::default());
    let consumer = std::thread::Builder::new().name("portik-fps".into()).spawn(move || {
        if let Err(e) = run_session() {
            set_state(|s| s.error = Some(e));
        }
        d2.store(true, Ordering::SeqCst);
    });
    if consumer.is_err() {
        RUNNING.store(false, Ordering::SeqCst);
        return;
    }
    while !done.load(Ordering::SeqCst) {
        std::thread::sleep(std::time::Duration::from_secs(1));
        let counts = COUNTS.lock().ok().and_then(|mut c| c.take()).unwrap_or_default();
        let fg = foreground_pid();
        let shown = pick(&counts, fg);
        set_state(|s| {
            s.fps = shown;
            s.frame_ms = shown.map(|f| 1000.0 / f as f32);
            s.name = shown.and_then(|_| process_name(fg));
        });
        if now_ms() - LAST_ASK.load(Ordering::Relaxed) > IDLE_STOP_MS {
            stop_session();
            break;
        }
    }
    while !done.load(Ordering::SeqCst) {
        stop_session();
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
    // Refused: hold RUNNING until nobody asks any more, so that polls do not start a new attempt each time.
    let failed = STATE.lock().is_ok_and(|s| s.error.is_some());
    while failed && now_ms() - LAST_ASK.load(Ordering::Relaxed) <= IDLE_STOP_MS {
        std::thread::sleep(std::time::Duration::from_secs(5));
    }
    RUNNING.store(false, Ordering::SeqCst);
}

#[tauri::command]
pub fn get_fps() -> Fps {
    LAST_ASK.store(now_ms(), Ordering::Relaxed);
    // A trace that was refused is not retried on every poll; it is tried again once nobody has asked for a while.
    if !RUNNING.swap(true, Ordering::SeqCst) {
        std::thread::Builder::new().name("portik-fps-mgr".into()).spawn(manage).ok();
    }
    STATE.lock().map(|s| s.clone()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    #[test]
    fn shows_only_the_front_window_when_it_is_drawing() {
        let counts: HashMap<u32, u32> = [(10, 144), (20, 60), (30, 2)].into_iter().collect();
        assert_eq!(super::pick(&counts, 10), Some(144));
        assert_eq!(super::pick(&counts, 30), None); // too few frames: not a game
        assert_eq!(super::pick(&counts, 99), None); // front window is not presenting
    }

    #[test]
    fn properties_block_has_room_for_the_name() {
        let b = super::properties();
        assert!(b.len() * 8 >= std::mem::size_of::<windows::Win32::System::Diagnostics::Etw::EVENT_TRACE_PROPERTIES>() + 2 * (super::SESSION.len() + 1));
    }
}
