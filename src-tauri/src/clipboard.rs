//! Clipboard history: watches the clipboard, keeps text, links, colours, images and copied files (clip_store.rs,
//! encrypted on disk), reads the text inside images with Windows' own OCR, and pastes an entry back into the app the
//! user came from.
use crate::clip_store::{kind_of, New, Store, KEEP_DAYS};
use base64::Engine;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use windows::core::w;
use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::DataExchange::*;
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE};
use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
use windows::Win32::UI::WindowsAndMessaging::*;

const CF_UNICODETEXT: u32 = 13;
const CF_DIB: u32 = 8;
const CF_HDROP: u32 = 15;
const MAX_CHARS: usize = 200_000;
const MAX_PIXELS: u64 = 40_000_000;
const MAX_HTML_BYTES: usize = 1_000_000;
const MAX_PNG_BYTES: usize = 20_000_000;
/// Marks the Ctrl+V this module types, so the key counter leaves it out.
pub const PASTE_MARK: usize = 0x4E43_5250;

static STORE: Mutex<Option<Store>> = Mutex::new(None);
static APP: OnceLock<AppHandle> = OnceLock::new();
/// Set while a selection is being borrowed, so that copy and the restore are not recorded.
static BORROWING: AtomicBool = AtomicBool::new(false);
/// The window a paste goes back to: the last one in front that is not Portik's.
static TARGET: AtomicIsize = AtomicIsize::new(0);

fn store<T>(f: impl FnOnce(&mut Store) -> T) -> Option<T> {
    STORE.lock().unwrap_or_else(|e| e.into_inner()).as_mut().map(f)
}

fn now() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

pub fn remember_target() {
    unsafe {
        let window = GetForegroundWindow();
        let mut pid = 0;
        GetWindowThreadProcessId(window, Some(&mut pid));
        if !window.0.is_null() && pid != std::process::id() {
            TARGET.store(window.0 as isize, Ordering::Relaxed);
        }
    }
}

// ── Reading and writing the Windows clipboard ────────────────────────────────

fn open() -> bool {
    for _ in 0..8 {
        if unsafe { OpenClipboard(None) }.is_ok() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(30));
    }
    false
}

/// Password managers mark secrets with these formats; Windows' own clipboard history skips them too.
fn excluded() -> bool {
    unsafe {
        let exclude = RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing"));
        let viewer_ignore = RegisterClipboardFormatW(w!("Clipboard Viewer Ignore"));
        if IsClipboardFormatAvailable(exclude).is_ok() || IsClipboardFormatAvailable(viewer_ignore).is_ok() {
            return true;
        }
        get(RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory"))).is_some_and(|v| v.iter().take(4).all(|b| *b == 0))
    }
}

/// The bytes of one format. The clipboard must be open.
unsafe fn get(format: u32) -> Option<Vec<u8>> {
    IsClipboardFormatAvailable(format).ok()?;
    let h = HGLOBAL(GetClipboardData(format).ok()?.0);
    let p = GlobalLock(h) as *const u8;
    if p.is_null() {
        return None;
    }
    let bytes = std::slice::from_raw_parts(p, GlobalSize(h)).to_vec();
    let _ = GlobalUnlock(h);
    Some(bytes)
}

unsafe fn put(format: u32, bytes: &[u8]) -> Option<()> {
    let mem = GlobalAlloc(GMEM_MOVEABLE, bytes.len()).ok()?;
    let p = GlobalLock(mem) as *mut u8;
    if p.is_null() {
        let _ = GlobalFree(Some(mem));
        return None;
    }
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), p, bytes.len());
    let _ = GlobalUnlock(mem);
    if SetClipboardData(format, Some(HANDLE(mem.0))).is_err() {
        let _ = GlobalFree(Some(mem)); // Windows only takes it over on success
        return None;
    }
    Some(())
}

fn wide_bytes(s: &str) -> Vec<u8> {
    s.encode_utf16().chain(std::iter::once(0)).flat_map(u16::to_le_bytes).collect()
}

fn from_wide(bytes: &[u8]) -> String {
    let units: Vec<u16> = bytes.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|&u| u != 0).collect();
    String::from_utf16_lossy(&units)
}

enum Copied {
    Text(String, Option<Vec<u8>>),
    Files(Vec<String>),
    Png(Vec<u8>),
    Dib(Vec<u8>),
}

unsafe fn files() -> Option<Vec<String>> {
    IsClipboardFormatAvailable(CF_HDROP).ok()?;
    let drop = HDROP(GetClipboardData(CF_HDROP).ok()?.0);
    let count = DragQueryFileW(drop, u32::MAX, None);
    let list: Vec<String> = (0..count)
        .map(|i| {
            let mut buf = [0u16; 1024];
            let n = DragQueryFileW(drop, i, Some(&mut buf)) as usize;
            String::from_utf16_lossy(&buf[..n])
        })
        .collect();
    (!list.is_empty()).then_some(list)
}

fn read_clipboard() -> Option<Copied> {
    if !open() {
        return None;
    }
    let found = unsafe {
        if excluded() {
            None
        } else if let Some(f) = files() {
            Some(Copied::Files(f))
        } else if let Some(text) = get(CF_UNICODETEXT).map(|b| from_wide(&b)).filter(|t| !t.trim().is_empty()) {
            Some(Copied::Text(text, get(RegisterClipboardFormatW(w!("HTML Format"))).filter(|h| h.len() <= MAX_HTML_BYTES)))
        } else if let Some(png) = get(RegisterClipboardFormatW(w!("PNG"))) {
            Some(Copied::Png(png))
        } else {
            get(CF_DIB).map(Copied::Dib)
        }
    };
    unsafe {
        let _ = CloseClipboard();
    }
    found
}

/// A clipboard bitmap is a .bmp file without its 14-byte file header.
fn dib_to_image(dib: &[u8]) -> Option<image::DynamicImage> {
    let u32_at = |i: usize| dib.get(i..i + 4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]));
    let header = u32_at(0)?;
    // Checked before decoding; the height is negative when the rows run top to bottom.
    if u64::from((u32_at(4)? as i32).unsigned_abs()) * u64::from((u32_at(8)? as i32).unsigned_abs()) > MAX_PIXELS {
        return None;
    }
    let bits = u16::from_le_bytes([*dib.get(14)?, *dib.get(15)?]);
    let masks = if header == 40 && u32_at(16)? == 3 { 12 } else { 0 };
    let colours = if bits <= 8 { match u32_at(32)? { 0 => 1u32 << bits, n => n } } else { u32_at(32)? };
    let offset = colours.checked_mul(4)?.checked_add(14 + masks)?.checked_add(header)?;
    let mut file = b"BM".to_vec();
    file.extend((dib.len() as u32 + 14).to_le_bytes());
    file.extend([0; 4]);
    file.extend(offset.to_le_bytes());
    file.extend_from_slice(dib);
    image::load_from_memory_with_format(&file, image::ImageFormat::Bmp).ok()
}

/// None when it is not a picture, or too big to keep; the size is read before decoding.
fn decode_png(png: &[u8]) -> Option<image::DynamicImage> {
    let (w, h) = image::ImageReader::with_format(std::io::Cursor::new(png), image::ImageFormat::Png).into_dimensions().ok()?;
    if png.len() > MAX_PNG_BYTES || u64::from(w) * u64::from(h) > MAX_PIXELS {
        return None;
    }
    image::load_from_memory_with_format(png, image::ImageFormat::Png).ok()
}

fn png_of(image: &image::DynamicImage) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    image.write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Png).ok()?;
    Some(out)
}

/// The bottom-up 32-bit DIB that every program accepts.
fn image_to_dib(image: &image::DynamicImage) -> Vec<u8> {
    let rgba = image.to_rgba8();
    let (w, h) = rgba.dimensions();
    let mut out = Vec::with_capacity(40 + (w * h * 4) as usize);
    for v in [40u32, w, h] {
        out.extend(v.to_le_bytes());
    }
    out.extend(1u16.to_le_bytes());
    out.extend(32u16.to_le_bytes());
    out.extend([0u8; 24]);
    for y in (0..h).rev() {
        for x in 0..w {
            let [r, g, b, a] = rgba.get_pixel(x, y).0;
            out.extend([b, g, r, a]);
        }
    }
    out
}

fn drop_files(list: &str) -> Vec<u8> {
    let mut out = Vec::new();
    for v in [20u32, 0, 0, 0, 1] {
        out.extend(v.to_le_bytes()); // DROPFILES: list offset, point, non-client, wide
    }
    for path in list.lines() {
        out.extend(wide_bytes(path));
    }
    out.extend([0, 0]);
    out
}

/// The paths of a copied-files entry.
pub fn files_of(id: i64) -> Vec<String> {
    let data = store(|s| (s.clips.iter().any(|c| c.id == id && c.kind == "file")).then(|| s.data(id)).flatten()).flatten();
    data.map(|d| String::from_utf8_lossy(&d).lines().map(String::from).collect()).unwrap_or_default()
}

/// A picture (PNG bytes) onto the clipboard, for the screenshot tool.
pub fn copy_image(png: &[u8]) -> bool {
    let Ok(picture) = image::load_from_memory_with_format(png, image::ImageFormat::Png) else { return false };
    if !open() {
        return false;
    }
    unsafe {
        let _ = EmptyClipboard();
        let _ = put(RegisterClipboardFormatW(w!("PNG")), png);
        let ok = put(CF_DIB, &image_to_dib(&picture)).is_some();
        let _ = CloseClipboard();
        ok
    }
}

/// Puts an entry back on the clipboard. `plain` leaves out the formatting.
fn set_clipboard(id: i64, plain: bool) -> bool {
    let Some(Some((kind, data, html))) = store(|s| {
        let kind = s.clips.iter().find(|c| c.id == id)?.kind.clone();
        Some((kind, s.data(id)?, if plain { None } else { s.html(id) }))
    }) else {
        return false;
    };
    let picture = if kind == "image" { image::load_from_memory(&data).ok() } else { None };
    if kind == "image" && picture.is_none() || !open() {
        return false;
    }
    let ok = unsafe {
        let _ = EmptyClipboard();
        let ok = match kind.as_str() {
            "image" => {
                let _ = put(RegisterClipboardFormatW(w!("PNG")), &data);
                put(CF_DIB, &image_to_dib(picture.as_ref().unwrap()))
            }
            "file" => put(CF_HDROP, &drop_files(&String::from_utf8_lossy(&data))),
            _ => {
                if let Some(html) = &html {
                    let _ = put(RegisterClipboardFormatW(w!("HTML Format")), html);
                }
                put(CF_UNICODETEXT, &wide_bytes(&String::from_utf8_lossy(&data)))
            }
        };
        let _ = CloseClipboard();
        ok
    };
    ok.is_some()
}

/// Every memory-backed format on the clipboard, so borrowing it loses nothing (password marks, Office
/// formats, "cut" versus "copy" for files). None: it could not be opened, so leave it alone.
fn snapshot() -> Option<Vec<(u32, Vec<u8>)>> {
    if !open() {
        return None;
    }
    let mut all = Vec::new();
    unsafe {
        let mut format = EnumClipboardFormats(0);
        while format != 0 {
            // Skip GDI handles (not memory). Windows rebuilds CF_BITMAP from CF_DIB.
            if !matches!(format, 2 | 3 | 9 | 14 | 0x80..=0x8E | 0x200..=0x3FF) {
                if let Some(bytes) = get(format) {
                    all.push((format, bytes));
                }
            }
            format = EnumClipboardFormats(format);
        }
        let _ = CloseClipboard();
    }
    Some(all)
}

fn put_back(old: &[(u32, Vec<u8>)]) {
    if !open() {
        return;
    }
    unsafe {
        let _ = EmptyClipboard();
        for (format, bytes) in old {
            let _ = put(*format, bytes);
        }
        let _ = CloseClipboard();
    }
}

/// The text selected in the program in front, read by copying it and then putting the clipboard back.
/// Ctrl+Insert rather than Ctrl+C: in a terminal with nothing selected Ctrl+C would stop the running program.
pub fn grab_selection() -> Option<String> {
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    // Wait for the shortcut's keys to be let go (lifting a held Alt ourselves can open the program's menu).
    for _ in 0..60 {
        if [VK_SHIFT, VK_MENU, VK_CONTROL].iter().all(|k| unsafe { GetAsyncKeyState(k.0 as i32) } >= 0) {
            break;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    BORROWING.store(true, Ordering::SeqCst);
    let Some(old) = snapshot() else {
        BORROWING.store(false, Ordering::SeqCst);
        return None;
    };
    let before = unsafe { GetClipboardSequenceNumber() };
    let key = |vk: VIRTUAL_KEY, flags: KEYBD_EVENT_FLAGS| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, dwFlags: flags, dwExtraInfo: PASTE_MARK, ..Default::default() } } };
    let keys = [key(VK_CONTROL, Default::default()), key(VK_INSERT, KEYEVENTF_EXTENDEDKEY), key(VK_INSERT, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP), key(VK_CONTROL, KEYEVENTF_KEYUP)];
    unsafe { SendInput(&keys, std::mem::size_of::<INPUT>() as i32) };
    let copied = (0..40).any(|_| {
        std::thread::sleep(Duration::from_millis(20));
        unsafe { GetClipboardSequenceNumber() != before }
    });
    let mut selected = None;
    if copied {
        std::thread::sleep(Duration::from_millis(80)); // some programs write their formats one by one
        if let Some(Copied::Text(text, _)) = read_clipboard() {
            selected = Some(text);
        }
        put_back(&old);
        std::thread::sleep(Duration::from_millis(200));
    }
    BORROWING.store(false, Ordering::SeqCst);
    selected
}

// ── Recording ────────────────────────────────────────────────────────────────

fn source_app() -> String {
    let Some(path) = crate::usage::front_exe() else { return String::new() };
    let stem = std::path::Path::new(&path).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    if stem.eq_ignore_ascii_case("portik") {
        return "Portik".into();
    }
    crate::utils::exe_description(&path).unwrap_or(stem)
}

/// The text in a picture, one line per line read.
pub fn ocr(image: &image::DynamicImage) -> windows::core::Result<String> {
    use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::DataWriter;
    let max = OcrEngine::MaxImageDimension()?;
    let small;
    let image = if image.width() > max || image.height() > max {
        small = image.thumbnail(max, max);
        &small
    } else {
        image
    };
    let rgba = image.to_rgba8();
    let writer = DataWriter::new()?;
    writer.WriteBytes(rgba.as_raw())?;
    let bitmap = SoftwareBitmap::CreateCopyFromBuffer(&writer.DetachBuffer()?, BitmapPixelFormat::Rgba8, rgba.width() as i32, rgba.height() as i32)?;
    let mut lines = Vec::new();
    for line in OcrEngine::TryCreateFromUserProfileLanguages()?.RecognizeAsync(&bitmap)?.get()?.Lines()? {
        lines.push(line.Text()?.to_string());
    }
    Ok(lines.join("\n"))
}

fn changed() {
    if let Some(app) = APP.get() {
        let _ = app.emit("clips-changed", ());
        let _ = app.emit("clipboard-history", get_clipboard_history());
    }
}

fn add(new: New) -> Option<i64> {
    let added = store(|s| s.add(new)).and_then(|r| r.map_err(|e| crate::diagnostics::log(&format!("clipboard: {e}"))).ok()).flatten();
    changed();
    added
}

fn record() {
    if store(|s| s.paused()).unwrap_or(true) {
        return;
    }
    let app = source_app();
    let Some(copied) = read_clipboard() else { return };
    let plain = |kind, data: &[u8], html: Option<&[u8]>| {
        add(New { kind, data, html, thumb: None, app: &app, time: now(), size: (0, 0) });
    };
    let picture = match copied {
        Copied::Text(text, html) => {
            let text: String = text.chars().take(MAX_CHARS).collect();
            if let Some(handle) = APP.get() {
                crate::downloads::clipboard_saw(handle, &text);
            }
            return plain(kind_of(&text), text.as_bytes(), html.as_deref());
        }
        Copied::Files(list) => return plain("file", list.join("\n").as_bytes(), None),
        Copied::Png(png) => decode_png(&png).map(|i| (i, Some(png))),
        Copied::Dib(dib) => dib_to_image(&dib).map(|i| (i, None)),
    };
    let Some((picture, png)) = picture else { return };
    let size = (picture.width(), picture.height());
    let (Some(png), Some(thumb)) = (png.or_else(|| png_of(&picture)), png_of(&picture.thumbnail(520, 240))) else { return };
    if png.len() > MAX_PNG_BYTES {
        return;
    }
    let Some(id) = add(New { kind: "image", data: &png, html: None, thumb: Some(&thumb), app: &app, time: now(), size }) else { return };
    std::thread::spawn(move || {
        unsafe {
            let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
        }
        match ocr(&picture) {
            Ok(text) if !text.trim().is_empty() => {
                let _ = store(|s| s.set_ocr(id, &text.replace('\n', " "))); // searched as one run
                changed();
            }
            Ok(_) => {}
            Err(e) => crate::diagnostics::log(&format!("clipboard ocr: {e}")),
        }
    });
}

unsafe extern "system" fn proc(window: HWND, message: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if message == WM_CLIPBOARDUPDATE && !BORROWING.load(Ordering::SeqCst) {
        std::thread::sleep(Duration::from_millis(80)); // some programs write their formats one by one
        let _ = std::panic::catch_unwind(record);
        return LRESULT(0);
    }
    DefWindowProcW(window, message, wparam, lparam)
}

/// Opens the history and waits for clipboard changes (no polling).
pub fn start(app: AppHandle) {
    let file = app.path().app_data_dir().ok().map(|d| d.join("clipboard.db"));
    let _ = APP.set(app);
    std::thread::Builder::new()
        .name("portik-clipboard".into())
        .spawn(move || unsafe {
            // A file that cannot be read is left alone; this run then keeps its history in memory only.
            let opened = Store::open(file.as_deref())
                .or_else(|e| {
                    crate::diagnostics::log(&format!("clipboard history file: {e}"));
                    Store::open(None)
                })
                .ok()
                .map(|mut s| {
                    let _ = s.prune(now());
                    s
                });
            *STORE.lock().unwrap_or_else(|e| e.into_inner()) = opened;
            let class = w!("PortikClipboard");
            RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(proc), lpszClassName: class, ..Default::default() });
            let Ok(window) = CreateWindowExW(Default::default(), class, class, Default::default(), 0, 0, 0, 0, Some(HWND_MESSAGE), None, None, None) else { return };
            let _ = AddClipboardFormatListener(window);
            let mut message = MSG::default();
            while GetMessageW(&mut message, None, 0, 0).0 > 0 {
                DispatchMessageW(&message);
            }
        })
        .ok();
}

/// Ctrl+V into the window in front, after letting go of whatever modifiers are still held.
fn type_paste() {
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    let key = |vk: VIRTUAL_KEY, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, dwFlags: if up { KEYEVENTF_KEYUP } else { Default::default() }, dwExtraInfo: PASTE_MARK, ..Default::default() } },
    };
    let mut keys: Vec<INPUT> = [VK_SHIFT, VK_MENU, VK_LWIN].into_iter().filter(|k| unsafe { GetAsyncKeyState(k.0 as i32) } < 0).map(|k| key(k, true)).collect();
    keys.extend([key(VK_CONTROL, false), key(VK_V, false), key(VK_V, true), key(VK_CONTROL, true)]);
    unsafe {
        SendInput(&keys, std::mem::size_of::<INPUT>() as i32);
    }
}

// ── Commands ─────────────────────────────────────────────────────────────────

#[derive(Serialize)]
pub struct Item {
    id: i64,
    kind: String,
    time: i64,
    app: String,
    pinned: bool,
    folder: String,
    text: String,
    ocr: String,
    width: u32,
    height: u32,
}

#[derive(Serialize)]
pub struct List {
    items: Vec<Item>,
    total: usize,
    paused: bool,
    keep_days: i64,
    folders: Vec<String>,
}

#[tauri::command]
pub fn clip_list(query: String, filter: String) -> List {
    let cut = |s: &str, n: usize| s.chars().take(n).collect::<String>();
    store(|s| List {
        items: s
            .search(&query, &filter, 80)
            .into_iter()
            .map(|c| Item { text: cut(&c.text, 600), ocr: cut(&c.ocr, 200), id: c.id, kind: c.kind, time: c.time, app: c.app, pinned: c.pinned, folder: c.folder, width: c.width, height: c.height })
            .collect(),
        total: s.clips.len(),
        paused: s.paused(),
        keep_days: KEEP_DAYS,
        folders: s.folders(),
    })
    .unwrap_or(List { items: Vec::new(), total: 0, paused: false, keep_days: KEEP_DAYS, folders: Vec::new() })
}

/// What was copied last, when it is a picture.
#[tauri::command]
pub fn clip_newest_picture() -> Option<String> {
    let png = store(|s| s.clips.first().filter(|c| c.kind == "image").map(|c| c.id).and_then(|id| s.data(id)))??;
    Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png)))
}

#[tauri::command]
pub fn clip_thumb(id: i64) -> Option<String> {
    let png = store(|s| s.thumb(id))??;
    Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png)))
}

#[tauri::command]
pub async fn clip_paste(app: AppHandle, id: i64, plain: bool) -> bool {
    if !set_clipboard(id, plain) {
        return false;
    }
    paste_into_target(&app);
    true
}

/// Pastes text made from entries (converted, or several joined); it is recorded like any other copy.
#[tauri::command]
pub async fn clip_paste_text(app: AppHandle, text: String) -> bool {
    if text.is_empty() || !copy_to_clipboard(text) {
        return false;
    }
    paste_into_target(&app);
    true
}

/// The whole text of an entry (the list only carries its start); for pictures, what was read in them.
#[tauri::command]
pub fn clip_text(id: i64) -> Option<String> {
    store(|s| s.clips.iter().find(|c| c.id == id).map(|c| if c.kind == "image" { c.ocr.clone() } else { c.text.clone() }))?
}

#[tauri::command]
pub fn clip_file(id: i64, folder: String) {
    let _ = store(|s| s.file(id, &folder));
    changed();
}

/// Closes the popup and goes back to the window the user came from. False when it did not come to the front.
fn back_to_target(app: &AppHandle, label: &str) -> bool {
    crate::on_demand_windows::dismiss(app, label);
    let target = TARGET.load(Ordering::Relaxed);
    if target == 0 {
        return false;
    }
    unsafe {
        let _ = SetForegroundWindow(HWND(target as _));
    }
    std::thread::sleep(Duration::from_millis(90));
    unsafe { GetForegroundWindow() }.0 as isize == target
}

/// Closes the popup, goes back to the window the user came from and types Ctrl+V.
fn paste_into_target(app: &AppHandle) {
    // Only type if the window really came to the front; otherwise the entry just stays on the clipboard.
    if back_to_target(app, crate::on_demand_windows::CLIPBOARD) {
        type_paste();
    }
}

/// Types an emoji or symbol into the program the user came from, as characters, so the clipboard stays as it was.
/// With no such program it goes on the clipboard instead.
#[tauri::command]
pub async fn emoji_insert(app: AppHandle, text: String) {
    if back_to_target(&app, crate::on_demand_windows::EMOJI) {
        type_text(&text);
    } else {
        copy_to_clipboard(text);
    }
}

fn type_text(text: &str) {
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    let keys: Vec<INPUT> = text
        .encode_utf16()
        .flat_map(|unit| {
            [KEYEVENTF_UNICODE, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP].map(|flags| INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 { ki: KEYBDINPUT { wScan: unit, dwFlags: flags, dwExtraInfo: PASTE_MARK, ..Default::default() } },
            })
        })
        .collect();
    unsafe {
        SendInput(&keys, std::mem::size_of::<INPUT>() as i32);
    }
}

pub fn show_emoji(app: &AppHandle) {
    remember_target();
    crate::on_demand_windows::open(app, crate::on_demand_windows::EMOJI);
}

#[tauri::command]
pub fn emoji_open(app: AppHandle) {
    show_emoji(&app);
}

#[tauri::command]
pub fn clip_pin(id: i64) {
    let _ = store(|s| s.pin(id));
    changed();
}

#[tauri::command]
pub fn clip_delete(id: i64) {
    let _ = store(|s| s.delete(id));
    changed();
}

#[tauri::command]
pub fn clip_pause(on: bool) {
    let _ = store(|s| s.set_paused(on));
    changed();
}

pub fn show(app: &AppHandle) {
    remember_target();
    crate::on_demand_windows::open(app, crate::on_demand_windows::CLIPBOARD);
}

#[tauri::command]
pub fn clip_open(app: AppHandle) {
    show(&app);
}

#[tauri::command]
pub fn clip_hide(app: AppHandle) {
    crate::on_demand_windows::dismiss(&app, crate::on_demand_windows::CLIPBOARD);
}

/// The text on the clipboard right now, for saving it as a ready-made snippet.
#[tauri::command]
pub fn clip_current() -> String {
    if !open() {
        return String::new();
    }
    let text = unsafe { get(CF_UNICODETEXT) }.map(|b| from_wide(&b)).unwrap_or_default();
    unsafe {
        let _ = CloseClipboard();
    }
    text.chars().take(5000).collect()
}

/// Puts a snippet on the clipboard and types it into the program that was in front.
#[tauri::command]
pub fn snippet_paste(app: AppHandle, text: String) {
    if copy_to_clipboard(text) {
        paste_into_target(&app);
    }
}

/// The plain-text view the notch panel shows.
#[tauri::command]
pub fn get_clipboard_history() -> Vec<String> {
    store(|s| s.clips.iter().filter(|c| c.kind != "image" && c.kind != "file").take(25).map(|c| c.text.chars().take(5000).collect()).collect()).unwrap_or_default()
}

/// Removes everything that is not pinned.
#[tauri::command]
pub fn clear_clipboard_history() {
    let _ = store(|s| s.clear());
    changed();
}

#[tauri::command]
pub fn copy_to_clipboard(text: String) -> bool {
    if !open() {
        return false;
    }
    let ok = unsafe {
        let _ = EmptyClipboard();
        let ok = put(CF_UNICODETEXT, &wide_bytes(&text)).is_some();
        let _ = CloseClipboard();
        ok
    };
    ok
}

/// Like `copy_to_clipboard`, but marked so neither our history nor Windows' keeps it: for generated passwords.
#[tauri::command]
pub fn copy_secret(text: String) -> bool {
    if !open() {
        return false;
    }
    unsafe {
        let _ = EmptyClipboard();
        // The mark goes first: without it the text must not be there at all.
        let ok = put(RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing")), &[0]).is_some()
            && put(CF_UNICODETEXT, &wide_bytes(&text)).is_some();
        let _ = CloseClipboard();
        ok
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn an_image_survives_the_clipboard_bitmap_format() {
        let mut img = image::RgbaImage::from_pixel(3, 2, image::Rgba([10, 20, 30, 255]));
        img.put_pixel(2, 0, image::Rgba([200, 100, 50, 255]));
        let back = super::dib_to_image(&super::image_to_dib(&img.clone().into())).unwrap().to_rgb8();
        assert_eq!((back.dimensions(), back.get_pixel(2, 0).0, back.get_pixel(0, 1).0), ((3, 2), [200, 100, 50], [10, 20, 30]));
    }

    #[test]
    fn oversized_pictures_are_refused_from_their_header() {
        let mut dib = super::image_to_dib(&image::RgbaImage::new(2, 2).into());
        dib[4..8].copy_from_slice(&40_000i32.to_le_bytes());
        dib[8..12].copy_from_slice(&(-40_000i32).to_le_bytes());
        assert!(super::dib_to_image(&dib).is_none());
        let png = super::png_of(&image::RgbaImage::new(2, 2).into()).unwrap();
        assert!(super::decode_png(&png).is_some());
    }

    #[test]
    fn file_lists_are_double_terminated() {
        let bytes = super::drop_files("a\nb");
        assert_eq!(&bytes[20..], [b'a', 0, 0, 0, b'b', 0, 0, 0, 0, 0]);
    }
}
