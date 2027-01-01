//! Desktop widgets: each one is a small borderless, transparent window that sits behind other windows.
//! The list (kind + position) lives in the `portik-widgets` setting and is reopened at startup.
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};

const KEY: &str = "portik-widgets";
const MARGIN: f64 = 10.0; // transparent edge so the card's shadow isn't clipped

#[derive(Serialize, Deserialize, Clone)]
pub struct Widget {
    id: String,
    kind: String,
    x: i32,
    y: i32,
    #[serde(default)]
    page: u32,
    #[serde(default = "mid")]
    size: u32,
    /// Card size in logical px, set by dragging the corner. 0 means the kind's default.
    #[serde(default)]
    w: u32,
    #[serde(default)]
    h: u32,
}

fn mid() -> u32 {
    1
}

/// Card size (logical px) per kind and size step: 0 small, 1 medium, 2 large.
/// Weather, system and music change what they show per step, so they list explicit sizes; the rest just scale.
fn card_size(kind: &str, size: u32) -> Option<(f64, f64)> {
    let step = size.min(2) as usize;
    let explicit: Option<[(f64, f64); 3]> = match kind {
        "weather" => Some([(230.0, 120.0), (320.0, 200.0), (350.0, 340.0)]),
        "system" => Some([(330.0, 140.0), (450.0, 270.0), (450.0, 360.0)]),
        "music" => Some([(340.0, 158.0), (380.0, 236.0), (400.0, 420.0)]),
        _ => None,
    };
    if let Some(sizes) = explicit {
        return Some(sizes[step]);
    }
    let base: (f64, f64) = match kind {
        "clock" => (230.0, 120.0),
        "calendar" => (270.0, 270.0),
        "note" => (250.0, 210.0),
        "timer" => (230.0, 140.0),
        "todo" => (260.0, 250.0),
        "agent" => (270.0, 120.0),
        "claude" => (300.0, 250.0),
        "markets" => (270.0, 215.0),
        "docker" => (300.0, 190.0),
        "processes" => (300.0, 200.0),
        "audio" => (280.0, 230.0),
        "game" => (300.0, 190.0),
        "shazam" => (280.0, 250.0),
        _ => return None,
    };
    let k: f64 = [0.85, 1.0, 1.3][step];
    Some(((base.0 * k).round(), (base.1 * k).round()))
}

/// Smallest and largest card (logical px) a widget of this kind can be dragged to.
fn limits(kind: &str) -> Option<((f64, f64), (f64, f64))> {
    Some(match kind {
        "clock" => ((160.0, 90.0), (480.0, 260.0)),
        "weather" => ((200.0, 110.0), (480.0, 420.0)),
        "system" => ((300.0, 130.0), (560.0, 480.0)),
        "calendar" => ((220.0, 230.0), (480.0, 520.0)),
        "music" => ((300.0, 140.0), (520.0, 480.0)),
        "note" => ((180.0, 140.0), (480.0, 520.0)),
        "timer" => ((180.0, 126.0), (420.0, 300.0)),
        "todo" => ((200.0, 160.0), (460.0, 520.0)),
        "agent" => ((220.0, 100.0), (480.0, 260.0)),
        "claude" => ((240.0, 170.0), (480.0, 420.0)),
        "markets" => ((220.0, 150.0), (460.0, 360.0)),
        "docker" => ((240.0, 150.0), (520.0, 420.0)),
        "processes" => ((240.0, 160.0), (520.0, 420.0)),
        "audio" => ((230.0, 160.0), (460.0, 460.0)),
        "game" => ((250.0, 160.0), (480.0, 340.0)),
        "shazam" => ((220.0, 170.0), (460.0, 520.0)),
        _ => return None,
    })
}

fn clamp_size(kind: &str, w: f64, h: f64) -> Option<(f64, f64)> {
    let ((minw, minh), (maxw, maxh)) = limits(kind)?;
    Some((w.clamp(minw, maxw).round(), h.clamp(minh, maxh).round()))
}

/// The card size to open a widget at: what the user dragged it to, else the kind's default.
fn dims(w: &Widget) -> Option<(f64, f64)> {
    if w.w > 0 && w.h > 0 {
        return clamp_size(&w.kind, w.w as f64, w.h as f64);
    }
    card_size(&w.kind, 1)
}

fn load(app: &AppHandle) -> Vec<Widget> {
    crate::utils::get_setting_str(app, KEY).and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

fn store(app: &AppHandle, list: &[Widget]) {
    if let Ok(json) = serde_json::to_string(list) {
        let _ = crate::commands::save_setting(app.clone(), KEY.into(), serde_json::Value::String(json));
    }
}

const PAGE_KEY: &str = "portik-widget-page";

fn current_page(app: &AppHandle) -> u32 {
    crate::utils::get_setting_str(app, PAGE_KEY).and_then(|s| s.parse().ok()).unwrap_or(0)
}

fn open(app: &AppHandle, w: &Widget) {
    let Some((cw, ch)) = dims(w) else { return };
    let label = format!("widget-{}", w.id);
    let url = format!("widget.html?kind={}&id={}&w={}&h={}", w.kind, w.id, cw as u32, ch as u32);
    let built = WebviewWindowBuilder::new(app, label, WebviewUrl::App(url.into()))
        .additional_browser_args(crate::webview_args::get())
        .title("Portik Widget")
        .inner_size(cw + MARGIN * 2.0, ch + MARGIN * 2.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_bottom(true)
        .focused(false)
        .visible(w.page == current_page(app))
        .build();
    if let Ok(win) = built {
        let _ = win.set_position(tauri::PhysicalPosition::new(w.x, w.y));
    }
}

pub fn start(app: &AppHandle) {
    apply_lite(app);
}

/// Opens the saved widgets, or closes their windows while Lite Mode hides them. The saved list is not touched.
pub fn apply_lite(app: &AppHandle) {
    use tauri::Manager;
    let hidden = crate::lite::hides(app, "widgets");
    for w in load(app) {
        match app.get_webview_window(&format!("widget-{}", w.id)) {
            Some(win) if hidden => drop(win.destroy()),
            None if !hidden => open(app, &w),
            _ => {}
        }
    }
}

#[tauri::command]
pub fn get_widgets(app: AppHandle) -> Vec<Widget> {
    load(&app)
}

/// Async so the window is built off the main thread's command dispatch (building inline can deadlock on Windows).
#[tauri::command]
pub async fn add_widget(app: AppHandle, kind: String) -> Option<Widget> {
    let page = current_page(&app);
    card_size(&kind, 1)?;
    let mut list = load(&app);
    let step = (list.len() % 6) as i32 * 40;
    let id = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).ok()?.as_millis().to_string();
    let w = Widget { id, kind, x: 160 + step, y: 160 + step, page, size: 1, w: 0, h: 0 };
    list.push(w.clone());
    store(&app, &list);
    open(&app, &w);
    Some(w)
}

#[tauri::command]
pub fn get_widget_page(app: AppHandle) -> u32 {
    current_page(&app)
}

/// Shows the widgets of `page` and hides the rest, so one screen can hold several layouts.
#[tauri::command]
pub fn set_widget_page(app: AppHandle, page: u32) {
    use tauri::Manager;
    let _ = crate::commands::save_setting(app.clone(), PAGE_KEY.into(), serde_json::Value::String(page.to_string()));
    for w in load(&app) {
        if let Some(win) = app.get_webview_window(&format!("widget-{}", w.id)) {
            let _ = if w.page == page { win.show() } else { win.hide() };
        }
    }
}

/// Sets a widget's card size while its corner is dragged. The window follows live; `commit` (on release) saves it.
#[tauri::command]
pub fn set_widget_size(app: AppHandle, id: String, w: f64, h: f64, commit: bool) {
    use tauri::{Emitter, Manager};
    let mut list = load(&app);
    let Some(widget) = list.iter_mut().find(|x| x.id == id) else { return };
    let Some((cw, ch)) = clamp_size(&widget.kind, w, h) else { return };
    if commit {
        widget.w = cw as u32;
        widget.h = ch as u32;
        store(&app, &list);
    }
    if let Some(win) = app.get_webview_window(&format!("widget-{id}")) {
        let _ = win.set_size(tauri::LogicalSize::new(cw + MARGIN * 2.0, ch + MARGIN * 2.0));
        let _ = win.emit_to(win.label(), "widget-size", serde_json::json!({ "id": id, "w": cw, "h": ch }));
    }
}

#[tauri::command]
pub fn remove_widget(app: AppHandle, id: String) {
    use tauri::Manager;
    let mut list = load(&app);
    list.retain(|w| w.id != id);
    store(&app, &list);
    if let Some(win) = app.get_webview_window(&format!("widget-{id}")) {
        let _ = win.destroy();
    }
}

#[tauri::command]
pub fn save_widget_pos(app: AppHandle, id: String, x: i32, y: i32) {
    let mut list = load(&app);
    if let Some(w) = list.iter_mut().find(|w| w.id == id) {
        w.x = x;
        w.y = y;
        store(&app, &list);
    }
}

type Rect = (i32, i32, i32, i32); // left, top, right, bottom

/// True when every sample point of `w` lies inside one of the windows above it.
fn covered(w: Rect, above: &[Rect]) -> bool {
    let xs = [w.0 + (w.2 - w.0) / 6, (w.0 + w.2) / 2, w.2 - (w.2 - w.0) / 6];
    let ys = [w.1 + (w.3 - w.1) / 6, (w.1 + w.3) / 2, w.3 - (w.3 - w.1) / 6];
    xs.iter().all(|&x| ys.iter().all(|&y| above.iter().any(|r| x >= r.0 && x < r.2 && y >= r.1 && y < r.3)))
}

/// Whether any part of the calling widget can be seen, so a widget hidden behind other windows stops polling.
#[tauri::command]
pub fn widget_visible(window: tauri::WebviewWindow) -> bool {
    use windows::Win32::Foundation::{HWND, RECT};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetTopWindow, GetWindow, GetWindowLongW, GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindowVisible, GWL_EXSTYLE, GW_HWNDNEXT, WS_EX_TRANSPARENT,
    };
    if !window.is_visible().unwrap_or(true) {
        return false;
    }
    let Ok(own) = window.hwnd() else { return true };
    let own = HWND(own.0 as _);
    let rect_of = |h: HWND| {
        let mut r = RECT::default();
        unsafe { GetWindowRect(h, &mut r) }.ok().map(|_| (r.left, r.top, r.right, r.bottom))
    };
    let Some(mine) = rect_of(own) else { return true };
    let mut above: Vec<Rect> = Vec::new();
    unsafe {
        let mut next = GetTopWindow(None).ok();
        while let Some(h) = next {
            if h == own {
                break;
            }
            let mut pid = 0;
            GetWindowThreadProcessId(h, Some(&mut pid));
            let mut cloaked = 0u32;
            let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut u32 as *mut _, 4);
            // Portik's own windows and click-through overlays are mostly transparent, so they don't count.
            if pid != std::process::id() && cloaked == 0 && IsWindowVisible(h).as_bool() && !IsIconic(h).as_bool() && GetWindowLongW(h, GWL_EXSTYLE) as u32 & WS_EX_TRANSPARENT.0 == 0 {
                above.extend(rect_of(h));
            }
            next = GetWindow(h, GW_HWNDNEXT).ok();
        }
    }
    !covered(mine, &above)
}

#[cfg(test)]
mod cover_tests {
    #[test]
    fn covered_only_when_every_point_is_hidden() {
        let w = (100, 100, 400, 300);
        assert!(!super::covered(w, &[]));
        assert!(super::covered(w, &[(0, 0, 1920, 1080)]));
        assert!(!super::covered(w, &[(0, 0, 250, 1080)]));
        assert!(super::covered(w, &[(0, 0, 250, 1080), (250, 0, 1920, 1080)]));
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn known_kinds_have_sizes() {
        for k in ["clock", "weather", "system", "calendar", "music", "note", "timer", "todo", "agent", "claude", "markets", "docker", "processes", "audio", "game", "shazam"] {
            for size in 0..3 {
                assert!(super::card_size(k, size).is_some(), "{k} {size}");
            }
        }
        assert!(super::card_size("nope", 1).is_none());
    }

    #[test]
    fn default_sizes_sit_inside_the_limits() {
        for k in ["clock", "weather", "system", "calendar", "music", "note", "timer", "todo", "agent", "claude", "markets", "docker", "processes", "audio", "game", "shazam"] {
            let (w, h) = super::card_size(k, 1).unwrap();
            assert_eq!(super::clamp_size(k, w, h), Some((w, h)), "{k}");
        }
        assert_eq!(super::clamp_size("clock", 5.0, 5000.0), Some((160.0, 260.0)));
        assert!(super::clamp_size("nope", 100.0, 100.0).is_none());
    }

    #[test]
    fn larger_steps_are_bigger() {
        let (w0, _) = super::card_size("clock", 0).unwrap();
        let (w2, _) = super::card_size("clock", 2).unwrap();
        assert!(w2 > w0);
        assert!(super::card_size("weather", 2).unwrap().1 > super::card_size("weather", 0).unwrap().1);
    }
}
