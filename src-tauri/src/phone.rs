//! Files and text to and from a phone on the same network, started from the Control Center.
use crate::phone_server::{Hooks, Server, View};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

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
}

/// Marks a file as coming from outside, so Windows asks before running a program among them.
fn mark(path: &Path) {
    let mut stream = path.as_os_str().to_owned();
    stream.push(":Zone.Identifier");
    let _ = std::fs::write(stream, "[ZoneTransfer]\r\nZoneId=3\r\n");
}

/// `texts` are the page's words in the app's language.
#[tauri::command]
pub fn phone_start(app: AppHandle, lang: String, texts: HashMap<String, String>) -> Result<(), String> {
    let mut open = OPEN.lock().map_err(|e| e.to_string())?;
    if open.as_ref().is_some_and(|s| !s.is_closed()) {
        return Ok(());
    }
    let ip = crate::downloads::lan_ip().ok_or("no-network")?;
    let folder = PathBuf::from(crate::dock_extras::downloads_dir().ok_or("no-folder")?);
    let words = serde_json::to_string(&texts).map_err(|e| e.to_string())?.replace('<', "\\u003c");
    let lang: String = lang.chars().filter(|c| c.is_ascii_alphabetic()).collect();
    let page = include_str!("phone.html").replace("{{lang}}", &lang).replace("{{dir}}", if lang == "ar" { "rtl" } else { "ltr" }).replace("{{texts}}", &words);
    let (news, copied) = (app.clone(), app.clone());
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
    };
    *open = Some(Server::open(ip, page, hooks).map_err(|e| e.to_string())?);
    drop(open);
    let _ = app.emit("phone-changed", ());
    Ok(())
}

#[tauri::command]
pub fn phone_state() -> Option<Shown> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let view = current()?.view();
    let qr = if view.phone.is_none() { crate::qr::picture(&view.url).map(|png| format!("data:image/png;base64,{}", STANDARD.encode(png))) } else { None };
    Some(Shown { view, qr: qr.unwrap_or_default() })
}

#[tauri::command]
pub fn phone_stop() {
    if let Some(s) = current() {
        s.close();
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
