//! Screenshot with drawing (PrtSc): freezes the screen under the pointer and hands the pixels to shot.html, which
//! sends back the chosen, marked-up part to copy or save.
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::{POINT, RECT};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

/// The frozen screen: width and height (4 bytes each), then RGBA.
static FRAME: Mutex<Vec<u8>> = Mutex::new(Vec::new());

fn capture() -> Option<(RECT, Vec<u8>)> {
    unsafe {
        let mut at = POINT::default();
        GetCursorPos(&mut at).ok()?;
        let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        if !GetMonitorInfoW(MonitorFromPoint(at, MONITOR_DEFAULTTONEAREST), &mut info).as_bool() {
            return None;
        }
        let r = info.rcMonitor;
        let (w, h) = (r.right - r.left, r.bottom - r.top);
        let screen = GetDC(None);
        let memory = CreateCompatibleDC(Some(screen));
        let header = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, ..Default::default() },
            ..Default::default()
        };
        let mut bits = std::ptr::null_mut();
        let bitmap = CreateDIBSection(Some(screen), &header, DIB_RGB_COLORS, &mut bits, None, 0).ok();
        let out = bitmap.and_then(|bitmap| {
            let old = SelectObject(memory, bitmap.into());
            let copied = BitBlt(memory, 0, 0, w, h, Some(screen), r.left, r.top, SRCCOPY | CAPTUREBLT).is_ok();
            let out = copied.then(|| {
                let len = (w * h * 4) as usize;
                let mut out = Vec::with_capacity(8 + len);
                out.extend((w as u32).to_le_bytes());
                out.extend((h as u32).to_le_bytes());
                out.extend_from_slice(std::slice::from_raw_parts(bits as *const u8, len));
                for p in out[8..].chunks_exact_mut(4) {
                    p.swap(0, 2); // BGRA -> RGBA
                    p[3] = 255;
                }
                out
            });
            SelectObject(memory, old);
            let _ = DeleteObject(bitmap.into());
            out
        });
        let _ = DeleteDC(memory);
        ReleaseDC(None, screen);
        out.map(|o| (r, o))
    }
}

pub fn start(app: &AppHandle) {
    // A second press while the overlay is up must not capture the overlay itself.
    if app.get_webview_window(crate::on_demand_windows::SHOT).is_some_and(|w| w.is_visible().unwrap_or(false)) {
        return;
    }
    let Some((area, frame)) = capture() else {
        crate::diagnostics::log("screenshot: could not capture the screen");
        return;
    };
    *FRAME.lock().unwrap_or_else(|e| e.into_inner()) = frame;
    let existed = app.get_webview_window(crate::on_demand_windows::SHOT).is_some();
    crate::on_demand_windows::open_over(app, (area.left, area.top), ((area.right - area.left) as u32, (area.bottom - area.top) as u32));
    if existed {
        let _ = app.emit_to(crate::on_demand_windows::SHOT, "shot-new", ());
    }
}

#[tauri::command]
pub fn shot_start(app: AppHandle) {
    // Give the menu that asked a moment to disappear from the screen.
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(250));
        start(&app);
    });
}

#[tauri::command]
pub fn shot_frame() -> tauri::ipc::Response {
    tauri::ipc::Response::new(FRAME.lock().map(|f| f.clone()).unwrap_or_default())
}

/// The finished picture (PNG bytes as the request body). Header `to`: "copy" or "save".
#[tauri::command]
pub fn shot_done(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(png) = request.body() else { return Err("no picture".into()) };
    FRAME.lock().map(|mut f| *f = Vec::new()).ok();
    if request.headers().get("to").and_then(|v| v.to_str().ok()) == Some("save") {
        let dir = app.path().picture_dir().map_err(|e| e.to_string())?.join("Screenshots");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let name = format!("Nectar_{}.png", chrono::Local::now().format("%Y-%m-%d_%H-%M-%S"));
        std::fs::write(dir.join(&name), png).map_err(|e| e.to_string())?;
        let _ = app.emit("notification-toast", serde_json::json!({ "app": "Ekran görüntüsü", "title": "Kaydedildi", "body": name, "icon": null, "aumid": "" }));
        return Ok(name);
    }
    // The clipboard history records it like any other copy.
    crate::clipboard::copy_image(png).then(|| "copied".to_string()).ok_or_else(|| "Panoya kopyalanamadı".to_string())
}
