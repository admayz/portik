//! Translating text selected in any program (Alt+Shift+D) or picked from the clipboard history: a small window at
//! the pointer shows the translation from the user's Worker (see share.rs).
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

/// The text waiting for the window to ask for it.
static PENDING: Mutex<Option<String>> = Mutex::new(None);

fn show(app: &AppHandle, text: String) {
    *PENDING.lock().unwrap_or_else(|e| e.into_inner()) = Some(text);
    crate::on_demand_windows::open(app, crate::on_demand_windows::TRANSLATE);
}

/// Opens the notch on its question ("ask") or typed translation ("translate") panel.
/// The shortcuts also carry along whatever is selected in the program in front, so it can be asked about or translated.
pub fn open_notch(app: &AppHandle, tab: &str) {
    crate::clipboard::remember_target();
    let (app, tab) = (app.clone(), tab.to_string());
    std::thread::spawn(move || {
        if let Some(text) = crate::clipboard::grab_selection() {
            let _ = app.emit("notch-fill", serde_json::json!({ "kind": if tab == "ask" { "context" } else { "source" }, "text": text }));
        }
        let _ = app.emit("notch-ask", tab);
    });
}

/// Opens the notch on a tab with something already in it: "context" (asked about), "source" (to translate) or "result" (a finished translation).
#[tauri::command]
pub fn notch_fill(app: AppHandle, tab: String, kind: String, text: String) {
    let _ = app.emit("notch-fill", serde_json::json!({ "kind": kind, "text": text }));
    let _ = app.emit("notch-ask", tab);
}

#[tauri::command]
pub fn notch_ask(app: AppHandle, tab: String) {
    let _ = app.emit("notch-ask", tab);
}

/// Every lyric line in Turkish, in one request: the lines come back in the same order.
#[tauri::command]
pub async fn translate_lines(app: AppHandle, lines: Vec<String>, model: Option<String>) -> Result<Vec<String>, String> {
    // The Worker is quick: send the non-empty lines in pieces it accepts, and keep a piece only if every line came back.
    let filled: Vec<usize> = (0..lines.len()).filter(|&i| !lines[i].trim().is_empty()).collect();
    let mut result = vec![String::new(); lines.len()];
    let mut done = true;
    let mut start = 0;
    while start < filled.len() {
        let mut end = start;
        let mut size = 0;
        while end < filled.len() && size + lines[filled[end]].chars().count() < 3500 {
            size += lines[filled[end]].chars().count() + 1;
            end += 1;
        }
        let piece = &filled[start..end.max(start + 1)];
        let text = piece.iter().map(|&i| lines[i].replace('\n', " ")).collect::<Vec<_>>().join("\n");
        match crate::share::translate(&app, text).await {
            Ok(out) if out.lines().filter(|l| !l.trim().is_empty()).count() == piece.len() => {
                for (&i, l) in piece.iter().zip(out.lines().filter(|l| !l.trim().is_empty())) {
                    result[i] = l.trim().to_string();
                }
            }
            _ => { done = false; break; }
        }
        start = end.max(start + 1);
    }
    if done {
        return Ok(result);
    }
    tauri::async_runtime::spawn_blocking(move || crate::ask::translate_lines(&lines, model)).await.map_err(|e| e.to_string())?
}

/// The shortcut: copies the selection of the program in front and opens the window with it.
pub fn selection(app: &AppHandle) {
    crate::clipboard::remember_target();
    let app = app.clone();
    std::thread::spawn(move || match crate::clipboard::grab_selection() {
        Some(text) => show(&app, text),
        None => {
            let _ = app.emit("notification-toast", serde_json::json!({ "app": "Çeviri", "title": "Seçili yazı yok", "body": "Önce yazıyı seç, sonra Alt+Shift+D", "icon": null, "aumid": "" }));
        }
    });
}

#[tauri::command]
pub fn translate_open(app: AppHandle, text: String) {
    show(&app, text);
}

#[tauri::command]
pub fn translate_pending() -> Option<String> {
    PENDING.lock().ok()?.take()
}

/// Typed translation between any two languages ("auto" detects the source).
#[tauri::command]
pub async fn translate_to(app: AppHandle, text: String, from: String, to: String, model: Option<String>) -> Result<String, String> {
    if text.trim().is_empty() || text.chars().count() > 800 {
        return Err("Çevrilecek yazı boş ya da 800 harften uzun".into());
    }
    // Turkish and English go through the Worker (about a second); other languages need the model (a few seconds).
    let quick = to == "auto" || to == "Turkish" || (to == "English" && from == "Turkish");
    if quick {
        if let Ok(done) = crate::share::translate(&app, text.clone()).await {
            return Ok(done);
        }
    }
    tauri::async_runtime::spawn_blocking(move || crate::ask::translate(&text, &from, &to, model)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn translate_text(app: AppHandle, text: String) -> Result<String, String> {
    crate::share::translate(&app, text).await
}
