//! Screenshot with drawing (PrtSc): freezes the screen under the pointer and hands the pixels to shot.html, which
//! sends back the chosen, marked-up part to copy, save, read as text or pin on top of everything. Also picks colours.
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU32, AtomicU8, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::{POINT, RECT};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

/// The frozen screen: width and height (4 bytes each), then RGBA.
static FRAME: Mutex<Vec<u8>> = Mutex::new(Vec::new());

pub fn forget_frame() {
    *FRAME.lock().unwrap_or_else(|e| e.into_inner()) = Vec::new();
}
/// Top left of the captured screen, so a pinned piece can stay where it was.
static ORIGIN: Mutex<(i32, i32)> = Mutex::new((0, 0));
/// What the overlay was opened for: an index into MODES.
static MODE: AtomicU8 = AtomicU8::new(0);
pub const SHOT: u8 = 0;
pub const COLOR: u8 = 1;
pub const TRANSLATE: u8 = 2;
pub const RECORD: u8 = 3;
// 4, "long", is only opened from the pages.
const MODES: [&str; 5] = ["shot", "color", "translate", "record", "long"];
/// Pinned pictures by window label.
static PINS: Mutex<BTreeMap<String, Vec<u8>>> = Mutex::new(BTreeMap::new());
static NEXT_PIN: AtomicU32 = AtomicU32::new(1);

/// The screen the overlay was last opened on.
pub fn captured_screen() -> Option<RECT> {
    let (x, y) = *ORIGIN.lock().unwrap_or_else(|e| e.into_inner());
    unsafe {
        let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        GetMonitorInfoW(MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONEAREST), &mut info).as_bool().then_some(info.rcMonitor)
    }
}

pub fn monitor_under_pointer() -> Option<RECT> {
    unsafe {
        let mut at = POINT::default();
        GetCursorPos(&mut at).ok()?;
        let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        GetMonitorInfoW(MonitorFromPoint(at, MONITOR_DEFAULTTONEAREST), &mut info).as_bool().then_some(info.rcMonitor)
    }
}

fn capture() -> Option<(RECT, Vec<u8>)> {
    let r = monitor_under_pointer()?;
    let (w, h) = ((r.right - r.left) as u32, (r.bottom - r.top) as u32);
    let mut out = Vec::with_capacity(8 + (w * h * 4) as usize);
    out.extend(w.to_le_bytes());
    out.extend(h.to_le_bytes());
    grab(r, &mut out).then_some((r, out))
}

/// Adds what this part of the screen shows now to `out`, as RGBA.
pub fn grab(r: RECT, out: &mut Vec<u8>) -> bool {
    unsafe {
        let (w, h) = (r.right - r.left, r.bottom - r.top);
        let screen = GetDC(None);
        let memory = CreateCompatibleDC(Some(screen));
        let header = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, ..Default::default() },
            ..Default::default()
        };
        let mut bits = std::ptr::null_mut();
        let bitmap = CreateDIBSection(Some(screen), &header, DIB_RGB_COLORS, &mut bits, None, 0).ok();
        let done = bitmap.is_some_and(|bitmap| {
            let old = SelectObject(memory, bitmap.into());
            let copied = BitBlt(memory, 0, 0, w, h, Some(screen), r.left, r.top, SRCCOPY | CAPTUREBLT).is_ok();
            if copied {
                let from = out.len();
                out.extend_from_slice(std::slice::from_raw_parts(bits as *const u8, (w * h * 4) as usize));
                for p in out[from..].chunks_exact_mut(4) {
                    p.swap(0, 2); // BGRA -> RGBA
                    p[3] = 255;
                }
            }
            SelectObject(memory, old);
            let _ = DeleteObject(bitmap.into());
            copied
        });
        let _ = DeleteDC(memory);
        ReleaseDC(None, screen);
        done
    }
}

pub fn start(app: &AppHandle, mode: u8) {
    // A second press while the overlay is up must not capture the overlay itself.
    if app.get_webview_window(crate::on_demand_windows::SHOT).is_some_and(|w| w.is_visible().unwrap_or(false)) {
        return;
    }
    // While a long screenshot scrolls, the key ends it.
    if crate::long_shot::active() {
        return crate::long_shot::stop();
    }
    MODE.store(mode, Ordering::Relaxed);
    let Some((area, frame)) = capture() else {
        crate::diagnostics::log("screenshot: could not capture the screen");
        return;
    };
    *FRAME.lock().unwrap_or_else(|e| e.into_inner()) = frame;
    *ORIGIN.lock().unwrap_or_else(|e| e.into_inner()) = (area.left, area.top);
    let existed = app.get_webview_window(crate::on_demand_windows::SHOT).is_some();
    crate::on_demand_windows::open_over(app, (area.left, area.top), ((area.right - area.left) as u32, (area.bottom - area.top) as u32));
    if existed {
        let _ = app.emit_to(crate::on_demand_windows::SHOT, "shot-new", ());
    }
}

#[tauri::command]
pub fn shot_start(app: AppHandle, mode: Option<String>) {
    let mode = MODES.iter().position(|m| Some(*m) == mode.as_deref()).unwrap_or(0) as u8;
    // Give the menu that asked a moment to disappear from the screen.
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(250));
        start(&app, mode);
    });
}

#[tauri::command]
pub fn shot_frame() -> tauri::ipc::Response {
    tauri::ipc::Response::new(FRAME.lock().map(|f| f.clone()).unwrap_or_default())
}

#[tauri::command]
pub fn shot_mode() -> &'static str {
    MODES[MODE.load(Ordering::Relaxed) as usize % MODES.len()]
}

pub fn toast(app: &AppHandle, title: &str, body: &str) {
    let _ = app.emit("notification-toast", serde_json::json!({ "app": "Ekran görüntüsü", "title": title, "body": body, "icon": null, "aumid": "" }));
}

#[tauri::command]
pub fn shot_color(app: AppHandle, hex: String) {
    if crate::clipboard::copy_to_clipboard(hex.clone()) {
        toast(&app, "Renk kopyalandı", &hex);
    }
}

/// The words in a PNG, or None. Takes a while: call it off the main thread.
pub fn read_text(png: &[u8]) -> Option<String> {
    unsafe {
        let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
    }
    let p = image::load_from_memory_with_format(png, image::ImageFormat::Png).ok()?;
    // Small screen text reads much better at twice the size.
    let p = if p.width() < 1600 { p.resize(p.width() * 2, p.height() * 2, image::imageops::FilterType::CatmullRom) } else { p };
    crate::clipboard::ocr(&p).map_err(|e| crate::diagnostics::log(&format!("screenshot ocr: {e}"))).ok().filter(|t| !t.trim().is_empty())
}

/// Reads the text in a picture onto the clipboard.
fn copy_text(app: AppHandle, png: Vec<u8>) {
    std::thread::spawn(move || {
        match read_text(&png) {
            Some(t) if crate::clipboard::copy_to_clipboard(t.clone()) => toast(&app, "Yazı kopyalandı", &t.chars().take(80).collect::<String>()),
            _ => toast(&app, "Yazı okunamadı", "Seçilen alanda yazı bulunamadı"),
        }
    });
}

/// A small window that floats over everything, showing the piece where it was taken from.
fn pin(app: AppHandle, png: Vec<u8>, at: (i32, i32)) {
    let origin = *ORIGIN.lock().unwrap_or_else(|e| e.into_inner());
    pin_at(app, png, (origin.0 + at.0, origin.1 + at.1));
}

/// Floats a picture in the middle of the screen under the pointer.
pub fn pin_centred(app: AppHandle, png: Vec<u8>) {
    let Ok((w, h)) = image::ImageReader::with_format(std::io::Cursor::new(&png), image::ImageFormat::Png).into_dimensions() else { return };
    let Some(r) = monitor_under_pointer() else { return };
    pin_at(app, png, ((r.left + r.right - w as i32) / 2, (r.top + r.bottom - h as i32) / 2));
}

fn pin_at(app: AppHandle, png: Vec<u8>, at: (i32, i32)) {
    let Ok(size) = image::ImageReader::with_format(std::io::Cursor::new(&png), image::ImageFormat::Png).into_dimensions() else { return };
    let label = format!("pin-{}", NEXT_PIN.fetch_add(1, Ordering::Relaxed));
    PINS.lock().unwrap_or_else(|e| e.into_inner()).insert(label.clone(), png);
    // Building a window from inside a command deadlocks on Windows.
    tauri::async_runtime::spawn(async move {
        let built = tauri::WebviewWindowBuilder::new(&app, &label, tauri::WebviewUrl::App("shot.html".into()))
            .additional_browser_args(crate::webview_args::get())
            .title("Portik pin")
            .decorations(false)
            .resizable(false)
            .maximizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false) // the shadow's invisible border would shift the picture off where it was taken
            .visible(false)
            .build();
        match built {
            Ok(w) => {
                let _ = w.set_position(tauri::PhysicalPosition::new(at.0, at.1));
                let _ = w.set_size(tauri::PhysicalSize::new(size.0, size.1));
                let _ = w.show();
            }
            Err(e) => crate::diagnostics::log(&format!("screenshot pin: {e}")),
        }
    });
}

#[tauri::command]
pub fn shot_pin_image(window: tauri::Window) -> tauri::ipc::Response {
    tauri::ipc::Response::new(PINS.lock().ok().and_then(|p| p.get(window.label()).cloned()).unwrap_or_default())
}

#[tauri::command]
pub fn shot_unpin(window: tauri::Window) {
    if PINS.lock().is_ok_and(|mut p| p.remove(window.label()).is_some()) {
        let _ = window.destroy();
    }
}

/// The finished picture (PNG bytes as the request body). Header `to`: "copy", "save", "text", "pin" (with `x`, `y`) or "link" (with `days`).
#[tauri::command]
pub fn shot_done(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(png) = request.body() else { return Err("no picture".into()) };
    FRAME.lock().map(|mut f| *f = Vec::new()).ok();
    let header = |name: &str| request.headers().get(name).and_then(|v| v.to_str().ok()).unwrap_or_default();
    let to = header("to");
    if to == "text" {
        copy_text(app, png.clone());
        return Ok("reading".into());
    }
    if to == "qr" {
        crate::qr::copy_from(app, png.clone());
        return Ok("reading".into());
    }
    if to == "pin" {
        pin(app, png.clone(), (header("x").parse().unwrap_or(0), header("y").parse().unwrap_or(0)));
        return Ok("pinned".into());
    }
    deliver(&app, to, png, header("days").parse().unwrap_or(1))
}

/// Uploads ("link"), saves ("save") or copies a finished picture.
pub fn deliver(app: &AppHandle, to: &str, png: &[u8], days: u32) -> Result<String, String> {
    if to == "link" {
        crate::share::upload(app.clone(), png.to_vec(), days);
        return Ok("uploading".into());
    }
    if to == "save" {
        let dir = app.path().picture_dir().map_err(|e| e.to_string())?.join("Screenshots");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let name = format!("Portik_{}.png", chrono::Local::now().format("%Y-%m-%d_%H-%M-%S"));
        std::fs::write(dir.join(&name), png).map_err(|e| e.to_string())?;
        toast(app, "Kaydedildi", &name);
        return Ok(name);
    }
    // The clipboard history records it like any other copy.
    crate::clipboard::copy_image(png).then(|| "copied".to_string()).ok_or_else(|| "Panoya kopyalanamadı".to_string())
}
