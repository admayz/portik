//! Translating text selected in any program (Alt+Shift+D) or picked from the clipboard history: a small window at
//! the pointer shows the translation. The user chooses who translates: the same service as for questions, another one
//! (ask.rs, ai.rs), or their own Cloudflare Worker (share.rs).
use crate::ask::Choice;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

/// The text waiting for the window to ask for it.
static PENDING: Mutex<Option<String>> = Mutex::new(None);

fn show(app: &AppHandle, text: String) {
    *PENDING.lock().unwrap_or_else(|e| e.into_inner()) = Some(text);
    crate::on_demand_windows::open(app, crate::on_demand_windows::TRANSLATE);
}

/// "ask" (whoever answers questions), "cloudflare" or a service of its own. Before there was a choice the Worker
/// translated where it was set up, so it still does.
pub fn route(app: &AppHandle) -> String {
    crate::utils::get_setting_str(app, "portik-translate-provider")
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| if crate::share::ready(app) { "cloudflare" } else { "ask" }.into())
}

/// The service behind a route. For Cloudflare, the one that takes over what the Worker can't do.
fn service(app: &AppHandle, route: &str) -> Option<Choice> {
    match route {
        "ask" | "cloudflare" => crate::ask::chosen(app),
        other => Some(crate::ask::with_model(app, other.into(), true)),
    }
}

/// Turkish from anything else, English from Turkish.
pub async fn auto(app: &AppHandle, text: String) -> Result<String, String> {
    let route = route(app);
    if route == "cloudflare" {
        return crate::share::translate(app, text).await;
    }
    if text.trim().is_empty() || text.chars().count() > 4000 {
        return Err("Çevrilecek yazı boş ya da 4000 harften uzun".into());
    }
    crate::ask::translate(service(app, &route), &text, "auto", "auto").await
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

/// Opens the notch on a tab with something already in it: "context" or "picture" (asked about), "source" (to translate) or "result" (a finished translation).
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
pub async fn translate_lines(app: AppHandle, lines: Vec<String>) -> Result<Vec<String>, String> {
    let route = route(&app);
    if route != "cloudflare" {
        return crate::ask::translate_lines(service(&app, &route), &lines).await;
    }
    // The Worker folds several lines into one, so each line goes on its own, eight at a time.
    let filled: Vec<usize> = (0..lines.len()).filter(|&i| !lines[i].trim().is_empty()).collect();
    let mut result = vec![String::new(); lines.len()];
    let mut failed = 0;
    for group in filled.chunks(8) {
        let tasks: Vec<_> = group.iter().map(|&i| {
            let (app, line) = (app.clone(), lines[i].clone());
            tauri::async_runtime::spawn(async move { crate::share::translate(&app, line).await })
        }).collect();
        for (&i, task) in group.iter().zip(tasks) {
            match task.await {
                Ok(Ok(text)) => result[i] = text.trim().to_string(),
                _ => failed += 1,
            }
        }
        if failed > 3 { break; }
    }
    if failed <= 3 {
        return Ok(result);
    }
    crate::ask::translate_lines(service(&app, &route), &lines).await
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
pub async fn translate_to(app: AppHandle, text: String, from: String, to: String) -> Result<String, String> {
    if text.trim().is_empty() || text.chars().count() > 800 {
        return Err("Çevrilecek yazı boş ya da 800 harften uzun".into());
    }
    let route = route(&app);
    // The Worker only knows Turkish and English; the service for questions does the rest.
    let quick = route == "cloudflare" && (to == "auto" || to == "Turkish" || (to == "English" && from == "Turkish"));
    if quick {
        if let Ok(done) = crate::share::translate(&app, text.clone()).await {
            return Ok(done);
        }
    }
    crate::ask::translate(service(&app, &route), &text, &from, &to).await
}

#[tauri::command]
pub async fn translate_text(app: AppHandle, text: String) -> Result<String, String> {
    auto(&app, text).await
}
