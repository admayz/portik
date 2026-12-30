//! Files and text to and from a phone on the same network, and the phone as a remote and a desk panel,
//! started from the Control Center.
use crate::phone_server::{Hooks, Server, View};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

static OPEN: Mutex<Option<Arc<Server>>> = Mutex::new(None);

fn current() -> Option<Arc<Server>> {
    OPEN.lock().ok()?.clone().filter(|s| !s.is_closed())
}

#[derive(serde::Serialize)]
pub struct Shown {
    #[serde(flatten)]
    view: View,
    /// The QR code for the address, as a data URL.
    qr: String,
    /// Whether the panel may move the pointer and type.
    input: bool,
}

/// Marks a file as coming from outside, so Windows asks before running a program among them.
fn mark(path: &Path) {
    let mut stream = path.as_os_str().to_owned();
    stream.push(":Zone.Identifier");
    let _ = std::fs::write(stream, "[ZoneTransfer]\r\nZoneId=3\r\n");
}

/// What outlives a restart, encrypted for this Windows account: the certificate the phone has accepted, the port it
/// knows and the phone kept as the desk panel.
#[derive(serde::Serialize, serde::Deserialize, Default, Clone)]
struct Saved {
    year: i32,
    certificate: Vec<u8>,
    key: Vec<u8>,
    port: u16,
    /// Its name and token.
    panel: Option<(String, String)>,
    /// Whether the panel may move the pointer and type.
    #[serde(default)]
    input: bool,
}

fn saved_path(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_config_dir().ok()?.join("phone.dat"))
}

fn load(app: &AppHandle) -> Saved {
    let read = || serde_json::from_slice(&crate::clip_store::crypt(&std::fs::read(saved_path(app)?).ok()?, false)?).ok();
    read().unwrap_or_default()
}

fn store(app: &AppHandle, saved: &Saved) -> Result<(), String> {
    let path = saved_path(app).ok_or("no-folder")?;
    let data = serde_json::to_vec(saved).ok().and_then(|d| crate::clip_store::crypt(&d, true)).ok_or("no-encryption")?;
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    // Written beside it first, so a power cut can't leave half a file.
    let part = path.with_extension("part");
    std::fs::write(&part, data).and_then(|_| std::fs::rename(&part, &path)).map_err(|e| e.to_string())
}

/// What only the app's own windows know: the weather, the next event and the pinned apps.
#[derive(serde::Deserialize, Default)]
pub struct Desk {
    /// Passed on to the page as it is.
    show: serde_json::Value,
    /// The week's events and the forecast, for the panel's page of the day.
    #[serde(default)]
    day: serde_json::Value,
    apps: Vec<DeskApp>,
}

#[derive(serde::Deserialize)]
struct DeskApp {
    name: String,
    path: String,
    args: Option<String>,
    icon: Option<String>,
}

/// Below the ports Windows hands out or sets aside by itself, so it is still free after a restart.
const PORT: u16 = 47_831;
const APPS_MAX: usize = 12;
static DESK: Mutex<Option<Desk>> = Mutex::new(None);

fn load_now() -> (u32, Option<u32>, u32) {
    static LAST: Mutex<Option<(Instant, (u32, Option<u32>, u32))>> = Mutex::new(None);
    let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((at, value)) = *last {
        if at.elapsed() < Duration::from_secs(2) {
            return value;
        }
    }
    let value = (crate::commands::get_cpu_usage().unwrap_or(0), crate::gpu::usage(), crate::commands::get_ram_usage().unwrap_or(0.0).round() as u32);
    *last = Some((Instant::now(), value));
    value
}

/// Changes when the picture does, so the phone asks for it only then.
fn mark_of(picture: &str) -> String {
    use std::hash::{DefaultHasher, Hash, Hasher};
    let mut h = DefaultHasher::new();
    picture.hash(&mut h);
    format!("{:x}", h.finish())
}

fn cover() -> Option<String> {
    crate::commands::get_media_info().filter(|m| m.has_media)?.artwork?.into_iter().next()
}

fn picture(name: &str) -> Option<String> {
    if name == "art" {
        return cover();
    }
    let index: usize = name.strip_prefix("app/")?.parse().ok()?;
    DESK.lock().ok()?.as_ref()?.apps.get(index)?.icon.clone()
}

/// `kept` is the owner's own panel; the calendar is not for a phone that only came to swap files.
fn playing(app: &AppHandle, kept: bool) -> serde_json::Value {
    let media = crate::commands::get_media_info().filter(|m| m.has_media);
    let (cpu, gpu, ram) = load_now();
    let (mut desk, apps) = DESK.lock().ok().and_then(|d| {
        let d = d.as_ref()?;
        let apps: Vec<_> = d.apps.iter().map(|a| serde_json::json!({ "name": a.name, "icon": a.icon.as_deref().map(mark_of) })).collect();
        Some((d.show.clone(), apps))
    }).unwrap_or_default();
    if let (false, Some(d)) = (kept, desk.as_object_mut()) {
        d.remove("events");
    }
    // Where the song is now, counted here: the phone's clock may say something else.
    let time = media.as_ref().filter(|m| m.duration_ms > 0).map(|m| {
        let since = if m.is_playing && m.position_updated_at > 0 { (crate::services::now_ms() - m.position_updated_at as i64).max(0) } else { 0 };
        serde_json::json!({ "at": (m.position_ms + since).clamp(0, m.duration_ms), "of": m.duration_ms, "seek": m.seek_enabled })
    });
    serde_json::json!({
        "time": time,
        "title": media.as_ref().map(|m| &m.title),
        "artist": media.as_ref().map(|m| &m.artist),
        "playing": media.as_ref().is_some_and(|m| m.is_playing),
        "art": cover().as_deref().map(mark_of),
        "volume": (crate::commands::get_volume() * 100.0).round(),
        "brightness": crate::commands::get_brightness(),
        "cpu": cpu,
        "gpu": gpu,
        "ram": ram,
        "desk": desk,
        "apps": apps,
        "calls": kept.then(|| crate::phone_desk::calls(app)),
    })
}

fn open_app(app: &AppHandle, index: usize) -> bool {
    let wanted = DESK.lock().ok().and_then(|d| d.as_ref()?.apps.get(index).map(|a| (a.path.clone(), a.args.clone())));
    let (Some((path, args)), Some(main)) = (wanted, app.get_webview_window("main")) else { return false };
    let window = AsRef::<tauri::Webview>::as_ref(&main).window();
    tauri::async_runtime::spawn(crate::commands::open_app(app.clone(), window, path, args));
    true
}

fn act(app: &AppHandle, what: &str, value: u32) -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{VK_ESCAPE, VK_NEXT, VK_PRIOR};
    match what {
        "play" => crate::commands::media_play_pause(),
        "next" => crate::commands::media_next(),
        "previous" => crate::commands::media_previous(),
        "volume" => crate::commands::set_volume(value as f32 / 100.0),
        "seek" => crate::commands::media_seek(value.into()),
        "mute" => crate::commands::toggle_mute(),
        "brightness" => crate::commands::set_brightness(app.clone(), value),
        // Page Up and Page Down turn pages in PowerPoint, Google Slides and PDF readers alike.
        "slide-previous" => crate::dock_extras::send_combo(&[VK_PRIOR]),
        "slide-next" => crate::dock_extras::send_combo(&[VK_NEXT]),
        "slide-end" => crate::dock_extras::send_combo(&[VK_ESCAPE]),
        "app" => return open_app(app, value as usize),
        _ => return false,
    }
    true
}

type Words = (String, HashMap<String, String>);
/// The page's words in the app's language, for opening the page again without a window's help.
static WORDS: Mutex<Option<Words>> = Mutex::new(None);

fn page((lang, texts): &Words) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let words = serde_json::to_string(texts).map_err(|e| e.to_string())?.replace('<', "\\u003c");
    let lang: String = lang.chars().filter(|c| c.is_ascii_alphabetic()).collect();
    Ok(include_str!("phone.html")
        .replace("{{lang}}", &lang)
        .replace("{{dir}}", if lang == "ar" { "rtl" } else { "ltr" })
        .replace("{{latin}}", &STANDARD.encode(include_bytes!("../../site/fonts/latin.woff2")))
        .replace("{{latinExt}}", &STANDARD.encode(include_bytes!("../../site/fonts/latin-ext.woff2")))
        .replace("{{texts}}", &words))
}

/// Opens the page unless it is open on the network this computer is on now.
fn open(app: &AppHandle) -> Result<Arc<Server>, String> {
    let mut open = OPEN.lock().map_err(|e| e.to_string())?;
    let ip = crate::downloads::lan_ip().ok_or("no-network")?;
    if let Some(s) = open.as_ref().filter(|s| !s.is_closed()) {
        // With a phone connected, another network card taking over must not cut it off.
        if s.address().ip() == ip || s.view().phone.is_some() || s.panel_here() {
            return Ok(s.clone());
        }
        s.close();
    }
    let page = page(WORDS.lock().map_err(|e| e.to_string())?.as_ref().ok_or("no-words")?)?;
    let folder = PathBuf::from(crate::dock_extras::downloads_dir().ok_or("no-folder")?);
    let year = chrono::Datelike::year(&chrono::Local::now());
    let mut saved = load(app);
    let fresh = saved.certificate.is_empty() || !(saved.year..saved.year + 2).contains(&year);
    if fresh {
        (saved.certificate, saved.key) = crate::phone_server::certificate(year).ok_or("no-certificate")?;
        saved.year = year;
    }
    let (news, copied, screen, pages, desk, here) = (app.clone(), app.clone(), app.clone(), app.clone(), app.clone(), app.clone());
    let hooks = Hooks {
        random: crate::agent_api::random_token,
        folder,
        changed: Box::new(move || {
            let _ = news.emit("phone-changed", ());
        }),
        text: Box::new(move |text| {
            if crate::clipboard::copy_to_clipboard(text.to_string()) {
                let body: String = text.chars().take(120).collect();
                let _ = copied.emit("notification-toast", serde_json::json!({ "app": "Telefon", "title": "Yazı panoya kopyalandı", "body": body, "icon": null, "aumid": "" }));
            }
        }),
        saved: Box::new(mark),
        picture: Box::new(picture),
        playing: Box::new(move |kept| playing(&here, kept)),
        act: Box::new(move |what, value| act(&screen, what, value)),
        part: Box::new(move |name| crate::phone_desk::part(&pages, name, || DESK.lock().ok().and_then(|d| d.as_ref().map(|d| d.day.clone())).unwrap_or_default())),
        run: Box::new(move |what| crate::phone_desk::run(&desk, what)),
    };
    let port = if saved.port == 0 { PORT } else { saved.port };
    let server = Server::open(ip, port, (&saved.certificate, &saved.key), saved.panel.clone(), page, hooks).map_err(|e| e.to_string())?;
    if fresh {
        if let Err(e) = store(app, &saved) {
            crate::diagnostics::log(&format!("phone: could not save the certificate: {e}"));
        }
    }
    *open = Some(server.clone());
    drop(open);
    let _ = app.emit("phone-changed", ());
    Ok(server)
}

/// Shows the QR code, opening the page first when needed.
#[tauri::command]
pub async fn phone_start(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || open(&app).map(|s| s.door(true))).await.map_err(|e| e.to_string())?
}

/// The page's words. From the first call on, the page of a kept panel is opened again whenever the network changes.
#[tauri::command]
pub fn phone_words(app: AppHandle, lang: String, texts: HashMap<String, String>) {
    let words = (lang, texts);
    if let (Some(s), Ok(page)) = (current(), page(&words)) {
        s.set_page(page);
    }
    if let Ok(mut w) = WORDS.lock() {
        *w = Some(words);
    }
    static WATCHING: std::sync::Once = std::sync::Once::new();
    WATCHING.call_once(|| {
        let saved = load(&app);
        PANEL.store(saved.panel.is_some(), Ordering::Relaxed);
        crate::phone_desk::INPUT.store(saved.panel.is_some() && saved.input, Ordering::Relaxed);
        crate::phone_desk::start(&app);
        crate::phone_chat::start();
        std::thread::spawn(move || loop {
            if PANEL.load(Ordering::Relaxed) {
                let _ = open(&app);
            }
            std::thread::sleep(Duration::from_secs(15));
        });
    });
}

/// Whether a phone is kept as the desk panel.
static PANEL: AtomicBool = AtomicBool::new(false);

/// What the panel shows, whenever it changes.
#[tauri::command]
pub fn phone_desk(mut desk: Desk) {
    desk.apps.truncate(APPS_MAX);
    if let Ok(mut d) = DESK.lock() {
        *d = Some(desk);
    }
}

/// Makes the connected phone the desk panel, which comes back by itself from now on.
#[tauri::command]
pub fn phone_keep(app: AppHandle) -> Result<(), String> {
    let busy = OPEN.lock().map_err(|e| e.to_string())?;
    let server = busy.as_ref().ok_or("no-phone")?;
    let kept = server.keep().ok_or("no-phone")?;
    // The panel only knows this port, so it is kept even when another program had taken the usual one.
    store(&app, &Saved { panel: Some(kept), port: server.address().port(), ..load(&app) })?;
    PANEL.store(true, Ordering::Relaxed);
    Ok(())
}

/// A removed panel hasn't heard of it yet, so the page stays a moment longer.
static LEAVING: AtomicBool = AtomicBool::new(false);

/// No phone, no panel and no code on the screen.
fn unused(view: &View) -> bool {
    view.phone.is_none() && view.panel.is_none() && view.url.is_none()
}

#[tauri::command]
pub fn phone_forget(app: AppHandle) -> Result<(), String> {
    let busy = OPEN.lock().map_err(|e| e.to_string())?;
    PANEL.store(false, Ordering::Relaxed);
    if let Some(s) = busy.as_ref() {
        s.forget_panel();
        // The panel asks every few seconds: it hears that it was removed, and lets its screen sleep, before the page closes.
        let s = s.clone();
        LEAVING.store(true, Ordering::SeqCst);
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(12));
            LEAVING.store(false, Ordering::SeqCst);
            if unused(&s.view()) {
                s.close();
            }
        });
    }
    // The next panel asks for the pointer again.
    crate::phone_desk::INPUT.store(false, Ordering::Relaxed);
    store(&app, &Saved { panel: None, input: false, ..load(&app) })
}

/// Lets the kept panel move the pointer and type, or stops it.
#[tauri::command]
pub fn phone_input(app: AppHandle, on: bool) -> Result<(), String> {
    let busy = OPEN.lock().map_err(|e| e.to_string())?;
    let saved = load(&app);
    if on && saved.panel.is_none() {
        return Err("no-panel".into());
    }
    // Stopping it counts even when it can't be saved.
    if !on {
        crate::phone_desk::INPUT.store(false, Ordering::Relaxed);
    }
    store(&app, &Saved { input: on, ..saved })?;
    crate::phone_desk::INPUT.store(on, Ordering::Relaxed);
    drop(busy);
    let _ = app.emit("phone-changed", ());
    Ok(())
}

#[tauri::command]
pub fn phone_state() -> Option<Shown> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let view = current()?.view();
    if unused(&view) {
        return None;
    }
    let qr = view.url.as_ref().filter(|_| view.phone.is_none()).and_then(|url| crate::qr::picture(url)).map(|png| format!("data:image/png;base64,{}", STANDARD.encode(png)));
    Some(Shown { view, qr: qr.unwrap_or_default(), input: crate::phone_desk::INPUT.load(Ordering::Relaxed) })
}

/// Sends the phone away and hides the QR code. The page itself closes too, unless a panel needs it.
#[tauri::command]
pub fn phone_stop() {
    if let Some(s) = current() {
        s.disconnect();
        if s.view().panel.is_none() && !LEAVING.load(Ordering::SeqCst) {
            s.close();
        }
    }
}

#[tauri::command]
pub fn phone_answer(allow: bool) {
    if let Some(s) = current() {
        s.answer(allow);
    }
}

#[tauri::command]
pub fn phone_send_files(paths: Vec<PathBuf>) {
    if let Some(s) = current() {
        s.send_files(paths);
    }
}

#[tauri::command]
pub fn phone_send_text(text: String) {
    if let Some(s) = current() {
        s.send_text(text);
    }
}

#[tauri::command]
pub fn phone_take_back(id: String) {
    if let Some(s) = current() {
        s.take_back(&id);
    }
}
