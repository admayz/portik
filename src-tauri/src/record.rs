//! Screen recording: the chosen part of the screen, with the pointer and without sound, as an H.264 MP4 in
//! Videos\Portik. Frames are copied from the screen and handed to Windows' own encoder, so nothing is installed
//! and nothing runs unless a recording does. A small window with a stop button stays out of the picture.
//! ponytail: closing Portik mid-recording leaves an unfinished file; finalise on exit if that ever matters.
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use windows::core::HSTRING;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::UI::WindowsAndMessaging::*;

const FPS: u64 = 20;
/// At the highest bit rate this stays under the 100 MB a shared file may have.
const MAX_SECONDS: u32 = 300;
const LABEL: &str = "rec";

static ACTIVE: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);
static SECONDS: AtomicU32 = AtomicU32::new(0);
/// The finished file, or why there is none.
static RESULT: Mutex<Option<Result<PathBuf, String>>> = Mutex::new(None);

pub fn active() -> bool {
    ACTIVE.load(Ordering::SeqCst)
}

pub fn stop() {
    STOP.store(true, Ordering::SeqCst);
}

/// Inside the screen it is on, at least 64 pixels, and even: the encoder wants that.
fn fit(x: i32, y: i32, w: i32, h: i32, width: i32, height: i32) -> (i32, i32, i32, i32) {
    let w = (w.clamp(64, width.max(64))) & !1;
    let h = (h.clamp(64, height.max(64))) & !1;
    (x.clamp(0, (width - w).max(0)), y.clamp(0, (height - h).max(0)), w, h)
}

unsafe fn kind(format: &windows::core::GUID, w: i32, h: i32) -> windows::core::Result<IMFMediaType> {
    let t = MFCreateMediaType()?;
    t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)?;
    t.SetGUID(&MF_MT_SUBTYPE, format)?;
    t.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)?;
    t.SetUINT64(&MF_MT_FRAME_SIZE, (w as u64) << 32 | h as u64)?;
    t.SetUINT64(&MF_MT_FRAME_RATE, FPS << 32 | 1)?;
    t.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, 1 << 32 | 1)?;
    Ok(t)
}

unsafe fn draw_pointer(dc: HDC, left: i32, top: i32) {
    let mut pointer = CURSORINFO { cbSize: std::mem::size_of::<CURSORINFO>() as u32, ..Default::default() };
    if GetCursorInfo(&mut pointer).is_err() || pointer.flags != CURSOR_SHOWING {
        return;
    }
    let mut icon = ICONINFO::default();
    if GetIconInfo(pointer.hCursor.into(), &mut icon).is_err() {
        return;
    }
    let (x, y) = (pointer.ptScreenPos.x - left - icon.xHotspot as i32, pointer.ptScreenPos.y - top - icon.yHotspot as i32);
    let _ = DrawIconEx(dc, x, y, pointer.hCursor.into(), 0, 0, 0, None, DI_NORMAL);
    let _ = DeleteObject(icon.hbmMask.into());
    let _ = DeleteObject(icon.hbmColor.into());
}

unsafe fn record(path: &std::path::Path, left: i32, top: i32, w: i32, h: i32) -> windows::core::Result<()> {
    let writer = MFCreateSinkWriterFromURL(&HSTRING::from(path.as_os_str()), None, None)?;
    let out = kind(&MFVideoFormat_H264, w, h)?;
    out.SetUINT32(&MF_MT_AVG_BITRATE, ((w as u64 * h as u64 * FPS / 12) as u32).clamp(500_000, 2_500_000))?;
    let stream = writer.AddStream(&out)?;
    let input = kind(&MFVideoFormat_RGB32, w, h)?;
    input.SetUINT32(&MF_MT_DEFAULT_STRIDE, (w * 4) as u32)?; // positive: rows run top to bottom
    writer.SetInputMediaType(stream, &input, None)?;
    writer.BeginWriting()?;

    let screen = GetDC(None);
    let memory = CreateCompatibleDC(Some(screen));
    let header = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, ..Default::default() },
        ..Default::default()
    };
    let mut bits = std::ptr::null_mut();
    let bitmap = CreateDIBSection(Some(screen), &header, DIB_RGB_COLORS, &mut bits, None, 0)?;
    let old = SelectObject(memory, bitmap.into());
    let len = (w * h * 4) as u32;
    let started = Instant::now();
    let written = (|| -> windows::core::Result<()> {
        for frame in 0u64.. {
            let due = Duration::from_micros(frame * 1_000_000 / FPS);
            std::thread::sleep(due.saturating_sub(started.elapsed()));
            let at = started.elapsed();
            SECONDS.store(at.as_secs() as u32, Ordering::Relaxed);
            if STOP.load(Ordering::SeqCst) || at.as_secs() >= MAX_SECONDS as u64 {
                break;
            }
            // A locked screen or a UAC prompt cannot be copied; the last picture stays for that moment.
            if BitBlt(memory, 0, 0, w, h, Some(screen), left, top, SRCCOPY | CAPTUREBLT).is_ok() {
                draw_pointer(memory, left, top);
            }
            let buffer = MFCreateMemoryBuffer(len)?;
            let mut to = std::ptr::null_mut();
            buffer.Lock(&mut to, None, None)?;
            std::ptr::copy_nonoverlapping(bits as *const u8, to, len as usize);
            buffer.Unlock()?;
            buffer.SetCurrentLength(len)?;
            let sample = MFCreateSample()?;
            sample.AddBuffer(&buffer)?;
            sample.SetSampleTime((at.as_nanos() / 100) as i64)?;
            sample.SetSampleDuration(10_000_000 / FPS as i64)?;
            writer.WriteSample(stream, &sample)?;
        }
        Ok(())
    })();
    // Also after an error, or everything recorded so far could not be played.
    let result = written.and(writer.Finalize());
    SelectObject(memory, old);
    let _ = DeleteObject(bitmap.into());
    let _ = DeleteDC(memory);
    ReleaseDC(None, screen);
    result
}

/// The stop button's window: below the middle of the screen, and left out of what is recorded.
fn show_controls(app: &AppHandle, screen: windows::Win32::Foundation::RECT) {
    if let Some(old) = app.get_webview_window(LABEL) {
        let _ = old.destroy();
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(100)).await; // let an old one go
        let built = tauri::WebviewWindowBuilder::new(&app, LABEL, tauri::WebviewUrl::App("shot.html".into()))
            .additional_browser_args(crate::webview_args::get())
            .title("Portik recording")
            .decorations(false)
            .transparent(true)
            .resizable(false)
            .maximizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false)
            .focused(false)
            .visible(false)
            .build();
        match built {
            Ok(win) => {
                let scale = win.scale_factor().unwrap_or(1.0);
                let (w, h) = ((420.0 * scale) as i32, (56.0 * scale) as i32);
                let _ = win.set_size(tauri::PhysicalSize::new(w as u32, h as u32));
                let _ = win.set_position(tauri::PhysicalPosition::new((screen.left + screen.right - w) / 2, screen.bottom - h - (90.0 * scale) as i32));
                if let Ok(hwnd) = win.hwnd() {
                    let _ = unsafe { SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE) };
                }
                let _ = win.show();
                win.on_window_event(|e| {
                    if matches!(e, tauri::WindowEvent::Destroyed) {
                        stop();
                    }
                });
            }
            Err(e) => {
                crate::diagnostics::log(&format!("recording window: {e}"));
                stop();
            }
        }
    });
}

/// Records the part `x, y, w, h` of the screen the overlay was on, until stopped.
#[tauri::command]
pub fn record_start(app: AppHandle, x: i32, y: i32, w: i32, h: i32) {
    let Some(screen) = crate::shot::captured_screen() else { return };
    if ACTIVE.swap(true, Ordering::SeqCst) {
        return;
    }
    STOP.store(false, Ordering::SeqCst);
    SECONDS.store(0, Ordering::Relaxed);
    *RESULT.lock().unwrap_or_else(|e| e.into_inner()) = None;
    let (x, y, w, h) = fit(x, y, w, h, screen.right - screen.left, screen.bottom - screen.top);
    let dir = app.path().video_dir().map(|d| d.join("Portik"));
    show_controls(&app, screen);
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(400)); // the overlay has to be gone
        let done = dir.map_err(|e| e.to_string()).and_then(|dir| {
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let path = dir.join(format!("Portik_{}.mp4", chrono::Local::now().format("%Y-%m-%d_%H-%M-%S")));
            unsafe {
                let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
                MFStartup(MF_VERSION, MFSTARTUP_FULL).map_err(|e| e.to_string())?;
                let result = record(&path, screen.left + x, screen.top + y, w, h);
                let _ = MFShutdown();
                result.map_err(|e| e.to_string())?;
            }
            Ok(path)
        });
        if let Err(e) = &done {
            crate::diagnostics::log(&format!("recording: {e}"));
        }
        *RESULT.lock().unwrap_or_else(|e| e.into_inner()) = Some(done);
        ACTIVE.store(false, Ordering::SeqCst);
    });
}

#[tauri::command]
pub fn record_stop() {
    stop();
}

/// What the little window shows: seconds while recording, then the file or the reason there is none.
#[tauri::command]
pub fn record_status() -> serde_json::Value {
    let result = RESULT.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let (file, error, size) = match result {
        Some(Ok(p)) => (p.file_name().map(|n| n.to_string_lossy().into_owned()), None, std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0)),
        Some(Err(e)) => (None, Some(e), 0),
        None => (None, None, 0),
    };
    serde_json::json!({ "seconds": SECONDS.load(Ordering::Relaxed), "file": file, "error": error, "size": size })
}

fn finished() -> Option<PathBuf> {
    RESULT.lock().unwrap_or_else(|e| e.into_inner()).clone().and_then(Result::ok)
}

#[tauri::command]
pub fn record_share(app: AppHandle, days: u32) {
    if let Some(path) = finished() {
        crate::share::share_file(app, path, days);
    }
}

#[tauri::command]
pub fn record_reveal() {
    if let Some(path) = finished() {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("explorer.exe").raw_arg(format!("/select,\"{}\"", path.display())).spawn();
    }
}

#[tauri::command]
pub fn record_close(window: tauri::Window) {
    stop();
    if window.label() == LABEL {
        let _ = window.destroy();
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_recorded_part_stays_on_screen_and_even() {
        assert_eq!(super::fit(10, 10, 301, 201, 1920, 1080), (10, 10, 300, 200));
        assert_eq!(super::fit(1900, -5, 5000, 3, 1920, 1080), (0, 0, 1920, 64));
        assert_eq!(super::fit(1900, 1070, 100, 100, 1920, 1080), (1820, 980, 100, 100));
    }
}
