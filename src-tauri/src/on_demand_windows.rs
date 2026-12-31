
use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const SETTINGS: &str = "settings";
pub const CALENDAR: &str = "calendar";
pub const CLAUDE_USAGE: &str = "claude-usage";
pub const ASSISTANT: &str = "assistant";
pub const CLIPBOARD: &str = "clipboard";
pub const SEARCH: &str = "search";
pub const TRANSLATE: &str = "translate";
pub const DOWNLOADS: &str = "downloads";
pub const DEVTOOLS: &str = "devtools";
pub const CONVERTER: &str = "converter";
pub const TRANSCRIPT: &str = "transcript";
pub const EMOJI: &str = "emoji";
/// The screenshot overlay: one whole screen.
pub const SHOT: &str = "shot";

#[cfg(target_os = "windows")]
const ACRYLIC: (u8, u8, u8, u8) = (10, 10, 15, 20);

/// Small windows that float above everything and go away when they lose focus.
fn is_popup(label: &str) -> bool {
    label == CLIPBOARD || label == SEARCH || label == TRANSLATE || label == EMOJI
}

static SETTINGS_BUILDING: AtomicBool = AtomicBool::new(false);
static CALENDAR_BUILDING: AtomicBool = AtomicBool::new(false);
static CLAUDE_USAGE_BUILDING: AtomicBool = AtomicBool::new(false);
static ASSISTANT_BUILDING: AtomicBool = AtomicBool::new(false);
static CLIPBOARD_BUILDING: AtomicBool = AtomicBool::new(false);
static SEARCH_BUILDING: AtomicBool = AtomicBool::new(false);
static TRANSLATE_BUILDING: AtomicBool = AtomicBool::new(false);
static DOWNLOADS_BUILDING: AtomicBool = AtomicBool::new(false);
static SHOT_BUILDING: AtomicBool = AtomicBool::new(false);
static DEVTOOLS_BUILDING: AtomicBool = AtomicBool::new(false);
static CONVERTER_BUILDING: AtomicBool = AtomicBool::new(false);
static TRANSCRIPT_BUILDING: AtomicBool = AtomicBool::new(false);
static EMOJI_BUILDING: AtomicBool = AtomicBool::new(false);
static WAITING_FOR_PAINT: Mutex<Option<HashSet<&'static str>>> = Mutex::new(None);

const PAINT_WAIT: Duration = Duration::from_millis(2500);

fn take_waiting(label: &str) -> bool {
    let Ok(mut guard) = WAITING_FOR_PAINT.lock() else { return false };
    guard.as_mut().is_some_and(|set| set.remove(label))
}

fn start_waiting(label: &'static str) {
    if let Ok(mut guard) = WAITING_FOR_PAINT.lock() {
        guard.get_or_insert_with(HashSet::new).insert(label);
    }
}

struct Spec {
    label: &'static str,
    url: &'static str,
    title: &'static str,
    width: f64,
    height: f64,
    min_width: f64,
    min_height: f64,
}

const SETTINGS_SPEC: Spec = Spec {
    label: SETTINGS,
    url: "settings.html",
    title: "Settings",
    width: 760.0,
    height: 620.0,
    min_width: 620.0,
    min_height: 480.0,
};

const CALENDAR_SPEC: Spec = Spec {
    label: CALENDAR,
    url: "calendar.html",
    title: "Calendar",
    width: 880.0,
    height: 600.0,
    min_width: 700.0,
    min_height: 480.0,
};

const CLAUDE_USAGE_SPEC: Spec = Spec {
    label: CLAUDE_USAGE,
    url: "claude-usage.html",
    title: "AI usage",
    width: 900.0,
    height: 680.0,
    min_width: 680.0,
    min_height: 520.0,
};

const ASSISTANT_SPEC: Spec = Spec {
    label: ASSISTANT,
    url: "assistant.html",
    title: "Portik system assistant",
    width: 1120.0,
    height: 700.0,
    min_width: 860.0,
    min_height: 520.0,
};

const CLIPBOARD_SPEC: Spec = Spec {
    label: CLIPBOARD,
    url: "clipboard.html",
    title: "Portik clipboard",
    width: 390.0,
    height: 500.0,
    min_width: 340.0,
    min_height: 360.0,
};

const SEARCH_SPEC: Spec = Spec {
    label: SEARCH,
    url: "search.html",
    title: "Portik search",
    width: 640.0,
    height: 440.0,
    min_width: 520.0,
    min_height: 320.0,
};

const SHOT_SPEC: Spec = Spec {
    label: SHOT,
    url: "shot.html",
    title: "Portik screenshot",
    width: 800.0,
    height: 600.0,
    min_width: 200.0,
    min_height: 200.0,
};

const TRANSLATE_SPEC: Spec = Spec {
    label: TRANSLATE,
    url: "translate.html",
    title: "Portik translation",
    width: 420.0,
    height: 280.0,
    min_width: 320.0,
    min_height: 200.0,
};

const DOWNLOADS_SPEC: Spec = Spec {
    label: DOWNLOADS,
    url: "downloads.html",
    title: "Portik downloads",
    width: 640.0,
    height: 640.0,
    min_width: 420.0,
    min_height: 320.0,
};

const DEVTOOLS_SPEC: Spec = Spec {
    label: DEVTOOLS,
    url: "devtools.html",
    title: "Portik developer tools",
    width: 880.0,
    height: 720.0,
    min_width: 620.0,
    min_height: 440.0,
};

const CONVERTER_SPEC: Spec = Spec {
    label: CONVERTER,
    url: "converter.html",
    title: "Portik converter",
    width: 640.0,
    height: 640.0,
    min_width: 480.0,
    min_height: 400.0,
};

const TRANSCRIPT_SPEC: Spec = Spec {
    label: TRANSCRIPT,
    url: "transcript.html",
    title: "Portik transcript",
    width: 720.0,
    height: 680.0,
    min_width: 520.0,
    min_height: 440.0,
};

const EMOJI_SPEC: Spec = Spec {
    label: EMOJI,
    url: "emoji.html",
    title: "Portik emoji",
    width: 390.0,
    height: 460.0,
    min_width: 340.0,
    min_height: 360.0,
};

fn spec_for(label: &str) -> Option<&'static Spec> {
    match label {
        SETTINGS => Some(&SETTINGS_SPEC),
        CALENDAR => Some(&CALENDAR_SPEC),
        CLAUDE_USAGE => Some(&CLAUDE_USAGE_SPEC),
        ASSISTANT => Some(&ASSISTANT_SPEC),
        CLIPBOARD => Some(&CLIPBOARD_SPEC),
        SEARCH => Some(&SEARCH_SPEC),
        TRANSLATE => Some(&TRANSLATE_SPEC),
        SHOT => Some(&SHOT_SPEC),
        DOWNLOADS => Some(&DOWNLOADS_SPEC),
        DEVTOOLS => Some(&DEVTOOLS_SPEC),
        CONVERTER => Some(&CONVERTER_SPEC),
        TRANSCRIPT => Some(&TRANSCRIPT_SPEC),
        EMOJI => Some(&EMOJI_SPEC),
        _ => None,
    }
}

fn building_flag(label: &str) -> Option<&'static AtomicBool> {
    match label {
        SETTINGS => Some(&SETTINGS_BUILDING),
        CALENDAR => Some(&CALENDAR_BUILDING),
        CLAUDE_USAGE => Some(&CLAUDE_USAGE_BUILDING),
        ASSISTANT => Some(&ASSISTANT_BUILDING),
        CLIPBOARD => Some(&CLIPBOARD_BUILDING),
        SEARCH => Some(&SEARCH_BUILDING),
        TRANSLATE => Some(&TRANSLATE_BUILDING),
        SHOT => Some(&SHOT_BUILDING),
        DOWNLOADS => Some(&DOWNLOADS_BUILDING),
        DEVTOOLS => Some(&DEVTOOLS_BUILDING),
        CONVERTER => Some(&CONVERTER_BUILDING),
        TRANSCRIPT => Some(&TRANSCRIPT_BUILDING),
        EMOJI => Some(&EMOJI_BUILDING),
        _ => None,
    }
}

/// Takes the blur off the windows that are already built, or gives it back.
pub fn apply_lite(app: &AppHandle) {
    #[cfg(target_os = "windows")]
    {
        let lite = crate::lite::on(app);
        for label in [SETTINGS, CALENDAR, CLAUDE_USAGE, ASSISTANT, CLIPBOARD, SEARCH, TRANSLATE, DOWNLOADS, DEVTOOLS, CONVERTER, TRANSCRIPT, EMOJI] {
            let Some(win) = app.get_webview_window(label) else { continue };
            let _ = if lite { window_vibrancy::clear_acrylic(&win) } else { window_vibrancy::apply_acrylic(&win, Some(ACRYLIC)) };
        }
    }
}

fn build(app: &AppHandle, spec: &Spec) -> Option<WebviewWindow> {
    let mut builder = WebviewWindowBuilder::new(app, spec.label, WebviewUrl::App(spec.url.into()))
        .additional_browser_args(crate::webview_args::get())
        .title(spec.title)
        .inner_size(spec.width, spec.height)
        .min_inner_size(spec.min_width, spec.min_height)
        .decorations(false)
        .transparent(true)
        .resizable(spec.label != SHOT)
        .maximizable(false)
        .minimizable(true)
        .closable(false)
        .always_on_top(is_popup(spec.label) || spec.label == SHOT)
        .visible_on_all_workspaces(false)
        .focused(true)
        .skip_taskbar(is_popup(spec.label) || spec.label == SHOT)
        .shadow(spec.label != SHOT)
        .visible(false)
        .center();
    // The downloads window takes links and .torrent files dropped on the page itself.
    if spec.label == DOWNLOADS {
        builder = builder.disable_drag_drop_handler();
    }
    let window = builder
        .build()
        .ok()?;

    #[cfg(target_os = "windows")]
    {
        if spec.label != SHOT && !crate::lite::on(app) {
            let _ = window_vibrancy::apply_acrylic(&window, Some(ACRYLIC));
        }
    }
    if let Ok(hwnd) = window.hwnd() {
        crate::active_look::keep_active_look(hwnd);
    }

    let win = window.clone();
    let popup = is_popup(spec.label) || spec.label == SHOT;
    window.on_window_event(move |event| match event {
        tauri::WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            put_away(&win);
        }
        tauri::WindowEvent::Focused(false) if popup => put_away(&win),
        _ => {}
    });

    Some(window)
}

fn put_away(win: &WebviewWindow) {
    if !win.is_visible().unwrap_or(false) {
        return;
    }
    if win.label() == SHOT {
        crate::state::OVERLAY_UP.store(false, Ordering::SeqCst);
        crate::shot::forget_frame();
    }
    let _ = win.hide();
    if win.label() == ASSISTANT {
        crate::disk_map::put_away();
    }
    set_memory_level(win, true);
    set_suspended(win, true);
    crate::memory_saver::trim_soon();
}

pub fn dismiss(app: &AppHandle, label: &str) {
    if let Some(win) = app.get_webview_window(label) {
        put_away(&win);
    }
}

/// The clipboard and the emoji picker open beside the pointer, the search in the upper middle of the pointer's screen.
fn move_to_cursor(win: &WebviewWindow) {
    let (Ok(at), Ok(size)) = (win.cursor_position(), win.outer_size()) else { return };
    let Ok(Some(monitor)) = win.monitor_from_point(at.x, at.y) else { return };
    let area = monitor.work_area();
    let fit = |want: i32, start: i32, room: u32, len: u32| want.min(start + room as i32 - len as i32).max(start);
    let (want_x, want_y) = if win.label() == SEARCH {
        (area.position.x + (area.size.width as i32 - size.width as i32) / 2, area.position.y + area.size.height as i32 / 5)
    } else {
        (at.x as i32 + 12, at.y as i32 - 80)
    };
    let x = fit(want_x, area.position.x, area.size.width, size.width);
    let y = fit(want_y, area.position.y, area.size.height, size.height);
    let _ = win.set_position(tauri::PhysicalPosition::new(x, y));
}

fn cover(win: &WebviewWindow, at: (i32, i32), size: (u32, u32)) {
    let _ = win.set_position(tauri::PhysicalPosition::new(at.0, at.1));
    let _ = win.set_size(tauri::PhysicalSize::new(size.0, size.1));
}

/// Puts the screenshot overlay over one screen. It is shown once the page has drawn the frame and says it is ready.
pub fn open_over(app: &AppHandle, at: (i32, i32), size: (u32, u32)) {
    crate::memory_saver::mark_interaction();
    let existing = app.get_webview_window(SHOT);
    if existing.is_none() && SHOT_BUILDING.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Some(win) = &existing {
        cover(win, at, size);
        set_suspended(win, false); // a suspended page would not hear about the new frame
        set_memory_level(win, false);
    }
    start_waiting(SHOT);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let win = existing.or_else(|| build(&app, &SHOT_SPEC).inspect(|w| cover(w, at, size)));
        SHOT_BUILDING.store(false, Ordering::SeqCst);
        tokio::time::sleep(PAINT_WAIT).await;
        if let (true, Some(win)) = (take_waiting(SHOT), win) {
            present(&win);
        }
    });
}

pub fn open(app: &AppHandle, label: &str) {
    crate::memory_saver::mark_interaction();

    if let Some(win) = app.get_webview_window(label) {
        present(&win);
        return;
    }

    let Some(spec) = spec_for(label) else { return };
    let Some(flag) = building_flag(label) else { return };

    if flag.swap(true, Ordering::SeqCst) {
        return;
    }

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Some(win) = build(&app, spec) {
            start_waiting(spec.label);
            tokio::time::sleep(PAINT_WAIT).await;
            if take_waiting(spec.label) {
                present(&win);
            }
        }
        flag.store(false, Ordering::SeqCst);
    });
}

fn present(win: &WebviewWindow) {
    set_suspended(win, false);
    set_memory_level(win, false);
    if is_popup(win.label()) {
        move_to_cursor(win);
    }
    let _ = win.show();
    let _ = win.unminimize();
    let _ = win.set_focus();
    #[cfg(windows)]
    if let (true, Ok(hwnd)) = (win.label() == SHOT, win.hwnd()) {
        // Over the dock and the notch, and they stay under until it closes.
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, HWND_TOPMOST, SWP_NOMOVE, SWP_NOSIZE};
        crate::state::OVERLAY_UP.store(true, Ordering::SeqCst);
        let _ = unsafe { SetWindowPos(hwnd, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE) };
    }
    if let Ok(hwnd) = win.hwnd() {
        unsafe {
            use windows::Win32::UI::WindowsAndMessaging::{
                SetForegroundWindow, ShowWindow, SW_RESTORE, SW_SHOW,
            };
            let _ = ShowWindow(hwnd, SW_SHOW);
            let _ = ShowWindow(hwnd, SW_RESTORE);
            let _ = SetForegroundWindow(hwnd);
        }
    }
}

fn set_memory_level(win: &WebviewWindow, low: bool) {
    let _ = win.with_webview(move |webview| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows_core::Interface;

        let Ok(core) = webview.controller().CoreWebView2() else {
            return;
        };
        let Ok(core) = core.cast::<ICoreWebView2_19>() else {
            return;
        };
        let level = if low {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
        } else {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
        };
        let _ = core.SetMemoryUsageTargetLevel(level);
    });
}

fn set_suspended(win: &WebviewWindow, suspend: bool) {
    let _ = win.with_webview(move |webview| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_3;
        use windows_core::Interface;

        let Ok(core) = webview.controller().CoreWebView2() else {
            return;
        };
        let Ok(core) = core.cast::<ICoreWebView2_3>() else {
            return;
        };

        if suspend {
            let _ = core.TrySuspend(
                &webview2_com::TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(()))),
            );
        } else {
            let _ = core.Resume();
        }
    });
}

#[tauri::command]
pub fn open_devtools_window(app: AppHandle) {
    open(&app, DEVTOOLS);
}

/// A popup asking to be put away.
#[tauri::command]
pub fn popup_hide(app: AppHandle, window: tauri::Window) {
    dismiss(&app, window.label());
}

#[tauri::command]
pub fn on_demand_window_ready(app: AppHandle, window: tauri::Window) {
    if take_waiting(window.label()) {
        if let Some(win) = app.get_webview_window(window.label()) {
            present(&win);
        }
    }
}
