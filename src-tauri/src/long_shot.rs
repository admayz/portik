//! Long screenshot: turns the wheel over the chosen part of the screen, captures it after every step and joins the
//! pieces into one picture. Runs until the page ends, Esc is pressed, the user moves the mouse or the picture gets
//! too large. The small window (label "long", drawn by shot.html) says how far it got, then shows the result.
mod stitch;

use std::sync::atomic::{AtomicBool, AtomicU32, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use stitch::{Expected, Frame, Moved, Tall};
use tauri::{AppHandle, Manager, WebviewWindow};
use windows::core::w;
use windows::Win32::Foundation::{COLORREF, HWND, POINT, RECT};
use windows::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, SendInput, UnregisterHotKey, INPUT, INPUT_0, INPUT_MOUSE, MOD_NOREPEAT, MOUSEEVENTF_WHEEL, MOUSEINPUT, VK_ESCAPE};
use windows::Win32::Graphics::Gdi::{MonitorFromRect, MONITOR_DEFAULTTONEAREST};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::WindowsAndMessaging::*;

const LABEL: &str = "long";
/// About fifteen full screens. The clipboard history takes pictures up to 40 million pixels.
const MAX_PIXELS: usize = 30_000_000;
const MAX_ROWS: usize = 30_000;
/// Smaller areas can be left behind by a single turn of the wheel.
const MIN_SIDE: i32 = 200;
/// The user has taken the mouse when it is this far from where it was left.
const TAKEN: i32 = 30;
const ESC: i32 = 1;

static ACTIVE: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);
static ROWS: AtomicUsize = AtomicUsize::new(0);
/// Which capture the window belongs to, so that closing an old one leaves the new one alone.
static RUN: AtomicU32 = AtomicU32::new(0);
static DONE: Mutex<Option<Done>> = Mutex::new(None);

struct Done {
    png: Vec<u8>,
    preview: Vec<u8>,
    w: usize,
    h: usize,
    end: End,
}

#[derive(Clone, Copy, PartialEq)]
enum End {
    /// Nothing moved any more.
    Page,
    User,
    Full,
    /// The picture changed in a way that could not be followed.
    Lost,
}

pub fn active() -> bool {
    ACTIVE.load(Ordering::SeqCst)
}

pub fn stop() {
    STOP.store(true, Ordering::SeqCst);
}

fn done() -> std::sync::MutexGuard<'static, Option<Done>> {
    DONE.lock().unwrap_or_else(|e| e.into_inner())
}

/// The mouse and the Esc key while the page is being scrolled. Both are given back when this is dropped.
struct Hands {
    before: POINT,
    /// Over the area, where the wheel is turned.
    over: POINT,
    /// Away from it. At its edge when it fills the screen.
    away: POINT,
    /// Under the pointer while it rests there: a row of the page can be wider than the area and would light up.
    cover: Option<HWND>,
    taken: bool,
}

impl Hands {
    fn new(area: RECT, screen: RECT) -> Self {
        let mut before = POINT::default();
        unsafe {
            let _ = GetCursorPos(&mut before);
            // Only this program hears Esc meanwhile, so it cannot close anything in the page.
            let _ = RegisterHotKey(None, ESC, MOD_NOREPEAT, VK_ESCAPE.0 as u32);
        }
        let over = POINT { x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 };
        // Beside it; never above or below, where the notch and the dock would open.
        let x = if area.right + 12 < screen.right { area.right + 12 } else if area.left - 12 > screen.left { area.left - 12 } else { area.right - 2 };
        let away = POINT { x, y: over.y };
        let cover = unsafe { cover(away) };
        let _ = unsafe { SetCursorPos(away.x, away.y) };
        Self { before, over, away, cover, taken: false }
    }

    /// Turns the wheel down. False when the mouse is not ours any more.
    fn turn(&mut self, notches: i32) -> bool {
        let wheel = INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 { mi: MOUSEINPUT { mouseData: (-120i32) as u32, dwFlags: MOUSEEVENTF_WHEEL, ..Default::default() } },
        };
        unsafe {
            if SetCursorPos(self.over.x, self.over.y).is_err() {
                return false;
            }
            for _ in 0..notches {
                SendInput(&[wheel], std::mem::size_of::<INPUT>() as i32);
            }
            std::thread::sleep(Duration::from_millis(20)); // the wheel goes to whatever is under the pointer
            SetCursorPos(self.away.x, self.away.y).is_ok()
        }
    }

    fn stopped(&mut self) -> bool {
        unsafe {
            let mut msg = MSG::default();
            while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                if msg.message == WM_HOTKEY {
                    stop();
                }
                DispatchMessageW(&msg);
            }
            let mut at = POINT::default();
            if GetCursorPos(&mut at).is_ok() && (at.x - self.away.x).abs().max((at.y - self.away.y).abs()) > TAKEN {
                self.taken = true;
                stop();
            }
        }
        STOP.load(Ordering::SeqCst)
    }
}

impl Drop for Hands {
    fn drop(&mut self) {
        unsafe {
            let _ = UnregisterHotKey(None, ESC);
            if let Some(cover) = self.cover {
                let _ = DestroyWindow(cover);
            }
            if !self.taken {
                let _ = SetCursorPos(self.before.x, self.before.y);
            }
        }
    }
}

/// A window of a few pixels that cannot be seen and is not captured, but takes the pointer from the page.
unsafe fn cover(at: POINT) -> Option<HWND> {
    const SS_NOTIFY: u32 = 0x100; // without it the pointer goes through
    let how = WS_EX_LAYERED | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
    let win = CreateWindowExW(how, w!("Static"), None, WS_POPUP | WINDOW_STYLE(SS_NOTIFY), at.x - 6, at.y - 6, 13, 13, None, None, None, None).ok()?;
    let _ = SetLayeredWindowAttributes(win, COLORREF(0), 1, LWA_ALPHA);
    let _ = SetWindowDisplayAffinity(win, WDA_EXCLUDEFROMCAPTURE);
    let _ = ShowWindow(win, SW_SHOWNOACTIVATE);
    Some(win)
}

fn look(area: RECT) -> Result<Frame, String> {
    let mut rgba = Vec::new();
    if !crate::shot::grab(area, &mut rgba) {
        return Err("Ekran alınamadı".into());
    }
    Ok(Frame::new(rgba, (area.right - area.left) as usize, (area.bottom - area.top) as usize))
}

/// Waits until a scroll has come to rest and returns what is there then; None when the user stops it.
fn settled(area: RECT, before: &Frame, hands: &mut Hands) -> Result<Option<Frame>, String> {
    let from = Instant::now();
    let mut last = look(area)?;
    loop {
        std::thread::sleep(Duration::from_millis(60));
        if hands.stopped() {
            return Ok(None);
        }
        let now = look(area)?;
        // A page that never rests (a video in it) is taken as it is after a while.
        let rested = now.still(&last) && (!now.still(before) || from.elapsed() > Duration::from_millis(450));
        if rested || from.elapsed() > Duration::from_millis(1800) {
            return Ok(Some(now));
        }
        last = now;
    }
}

/// Scrolls and joins until there is a reason to stop.
fn run(area: RECT, screen: RECT) -> Result<(Tall, End), String> {
    let mut hands = Hands::new(area, screen);
    std::thread::sleep(Duration::from_millis(150)); // what was under the pointer goes back to normal
    let mut last = look(area)?;
    let mut tall = Tall::new(&last);
    ROWS.store(tall.height(), Ordering::Relaxed);
    // How far one turn of the wheel goes here is only known after the first.
    let (mut notches, mut each) = (1, None);
    let usual = usual_notch(area);
    let end = loop {
        if hands.stopped() || !hands.turn(notches) {
            break End::User;
        }
        let expected = each.map_or(Expected::Guess(usual), |e: usize| Expected::Known(e * notches as usize));
        let Some(mut next) = settled(area, &last, &mut hands)? else { break End::User };
        let mut moved = stitch::moved(&last, &next, expected);
        if !matches!(moved, Moved::By(_)) {
            // Perhaps more of the page is still loading.
            std::thread::sleep(Duration::from_millis(600));
            if hands.stopped() || (moved == Moved::No && !hands.turn(notches)) {
                break End::User;
            }
            let Some(again) = settled(area, &last, &mut hands)? else { break End::User };
            next = again;
            moved = stitch::moved(&last, &next, expected);
        }
        match moved {
            Moved::By(d) => {
                tall.add(&last, &next, d);
                ROWS.store(tall.height(), Ordering::Relaxed);
                if each.is_none() {
                    each = Some(d);
                    // A third of the area each time: the rest is needed to find the place again and to join around what stays.
                    notches = (next.h / 3 / d).clamp(1, 10) as i32;
                }
                last = next;
            }
            Moved::No => break End::Page,
            Moved::Unclear => break End::Lost,
        }
        if tall.height() + last.h / 2 > MAX_ROWS.min(MAX_PIXELS / tall.w) {
            break End::Full;
        }
    };
    Ok((tall, end))
}

/// How far a page usually goes at one turn of the wheel: browsers take 100 pixels for the three lines Windows is set to.
fn usual_notch(area: RECT) -> usize {
    let mut lines = 3u32;
    let (mut dpi, mut dpi_y) = (96, 96);
    unsafe {
        let _ = SystemParametersInfoW(SPI_GETWHEELSCROLLLINES, 0, Some(&mut lines as *mut u32 as *mut _), SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0));
        let _ = GetDpiForMonitor(MonitorFromRect(&area, MONITOR_DEFAULTTONEAREST), MDT_EFFECTIVE_DPI, &mut dpi, &mut dpi_y);
    }
    (lines.min(20) * 100 / 3 * dpi / 96) as usize
}

fn encode(picture: &image::RgbImage) -> Result<Vec<u8>, String> {
    let mut png = std::io::Cursor::new(Vec::new());
    picture.write_to(&mut png, image::ImageFormat::Png).map_err(|e| e.to_string())?;
    Ok(png.into_inner())
}

fn finish(tall: Tall, end: End) -> Result<Done, String> {
    let (w, h) = (tall.w, tall.height());
    let picture = image::RgbImage::from_raw(w as u32, h as u32, tall.rgb).ok_or("size")?;
    let png = encode(&picture)?;
    // The window shows a small copy: the whole picture would take the page over 100 MB.
    let small = (720.0 / w as f64).min((5_000_000.0 / (w * h) as f64).sqrt()).min(1.0);
    let preview = encode(&image::imageops::thumbnail(&picture, ((w as f64 * small) as u32).max(1), ((h as f64 * small) as u32).max(1)))?;
    Ok(Done { png, preview, w, h, end })
}

/// Below the middle of the screen; the wheel and the mouse go through it, and it is left out of what is captured.
fn show_progress(app: &AppHandle, screen: RECT, run: u32) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(100)).await; // let an old one go
        let built = tauri::WebviewWindowBuilder::new(&app, LABEL, tauri::WebviewUrl::App("shot.html".into()))
            .additional_browser_args(crate::webview_args::get())
            .title("Portik long screenshot")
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
                win.on_window_event(move |e| {
                    if matches!(e, tauri::WindowEvent::Destroyed) && RUN.load(Ordering::SeqCst) == run {
                        stop();
                        *done() = None;
                    }
                });
                let _ = win.set_ignore_cursor_events(true);
                if let Ok(hwnd) = win.hwnd() {
                    let _ = unsafe { SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE) };
                }
                // On its screen first: each screen has its own scale.
                let _ = win.set_position(tauri::PhysicalPosition::new((screen.left + screen.right) / 2, screen.top));
                let scale = win.scale_factor().unwrap_or(1.0);
                place(&win, screen, (440.0 * scale) as i32, (56.0 * scale) as i32, screen.bottom - (146.0 * scale) as i32);
                let _ = win.show();
                // It was over before the window was there, and there is nothing to show.
                if !active() && done().is_none() {
                    let _ = win.destroy();
                }
            }
            Err(e) => {
                crate::diagnostics::log(&format!("long screenshot window: {e}"));
                crate::shot::toast(&app, "Uzun görüntü alınamadı", "Pencere açılamadı");
                stop();
            }
        }
    });
}

fn place(win: &WebviewWindow, screen: RECT, w: i32, h: i32, y: i32) {
    let _ = win.set_size(tauri::PhysicalSize::new(w as u32, h as u32));
    let _ = win.set_position(tauri::PhysicalPosition::new((screen.left + screen.right - w) / 2, y));
}

/// Scrolls the part `x, y, w, h` of the screen the overlay was on and joins what it shows.
#[tauri::command]
pub fn long_start(app: AppHandle, x: i32, y: i32, w: i32, h: i32) -> Result<(), String> {
    let screen = crate::shot::captured_screen().ok_or("Ekran bulunamadı")?;
    let area = RECT {
        left: (screen.left + x).max(screen.left),
        top: (screen.top + y).max(screen.top),
        right: (screen.left + x + w).min(screen.right),
        bottom: (screen.top + y + h).min(screen.bottom),
    };
    if area.right - area.left < MIN_SIDE || area.bottom - area.top < MIN_SIDE {
        return Err("Daha büyük bir alan seç".into());
    }
    if ACTIVE.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    let mine = RUN.fetch_add(1, Ordering::SeqCst) + 1;
    STOP.store(false, Ordering::SeqCst);
    ROWS.store(0, Ordering::Relaxed);
    *done() = None;
    if let Some(old) = app.get_webview_window(LABEL) {
        let _ = old.destroy();
    }
    show_progress(&app, screen, mine);
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(400)); // the overlay has to be gone
        let first_height = (area.bottom - area.top) as usize;
        let result = run(area, screen).and_then(|(tall, end)| {
            // A single screen is what the ordinary screenshot is for.
            if tall.height() <= first_height {
                return Err(if end == End::User { String::new() } else { "Sayfanın kayan bölümünü seç. Sayfa zaten sonundaysa önce yukarı çık.".into() });
            }
            finish(tall, end)
        });
        let failed = result.as_ref().err().cloned();
        *done() = result.ok();
        ACTIVE.store(false, Ordering::SeqCst);
        if let Some(why) = failed {
            if !why.is_empty() {
                crate::shot::toast(&app, "Bu alan kaydırılamadı", &why);
            }
            if let Some(win) = app.get_webview_window(LABEL) {
                let _ = win.destroy();
            }
        }
    });
    Ok(())
}

/// What the little window shows: rows so far, then the size of the picture and why it ends there.
#[tauri::command]
pub fn long_status() -> serde_json::Value {
    let done = done().as_ref().map(|d| {
        let end = match d.end {
            End::Page => "page",
            End::User => "user",
            End::Full => "full",
            End::Lost => "lost",
        };
        serde_json::json!({ "w": d.w, "h": d.h, "size": d.png.len(), "end": end })
    });
    serde_json::json!({ "rows": ROWS.load(Ordering::Relaxed), "done": done })
}

#[tauri::command]
pub fn long_preview() -> tauri::ipc::Response {
    tauri::ipc::Response::new(done().as_ref().map(|d| d.preview.clone()).unwrap_or_default())
}

/// The preview is drawn: the window grows to its full size and takes clicks and keys.
#[tauri::command]
pub fn long_show(window: WebviewWindow) {
    let Some(screen) = crate::shot::captured_screen().filter(|_| window.label() == LABEL) else { return };
    let scale = window.scale_factor().unwrap_or(1.0);
    let room = screen.bottom - screen.top;
    let (w, h) = ((400.0 * scale) as i32, ((600.0 * scale) as i32).min(room - (120.0 * scale) as i32));
    if let Ok(hwnd) = window.hwnd() {
        let _ = unsafe { SetWindowDisplayAffinity(hwnd, WDA_NONE) };
    }
    let _ = window.set_ignore_cursor_events(false);
    place(&window, screen, w, h, screen.top + (room - h) / 2);
    let _ = window.set_focus();
}

/// `to`: "copy", "save" or "link" (with `days`). The window closes once it worked. It stays for a link: the upload goes
/// on in the background, and after a failed one the picture must still be there.
#[tauri::command(async)]
pub fn long_done(app: AppHandle, window: WebviewWindow, to: String, days: Option<u32>) -> Result<(), String> {
    let png = done().as_ref().map(|d| d.png.clone()).ok_or("Görüntü artık yok")?;
    crate::shot::deliver(&app, &to, &png, days.unwrap_or(1))?;
    if to != "link" {
        long_close(window);
    }
    Ok(())
}

#[tauri::command]
pub fn long_close(window: WebviewWindow) {
    if window.label() == LABEL {
        let _ = window.destroy();
    }
}
