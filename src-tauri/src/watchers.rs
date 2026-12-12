use std::collections::HashSet;
use std::path::PathBuf;
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Emitter};

fn card(app: &AppHandle, from: &str, title: String, body: String, url: Option<String>) {
    let _ = app.emit("notification-toast", serde_json::json!({ "app": from, "title": title, "body": body, "icon": null, "aumid": "", "url": url }));
}

fn screenshots_dir() -> Option<PathBuf> {
    use windows::Win32::UI::Shell::{FOLDERID_Screenshots, SHGetKnownFolderPath, KF_FLAG_DEFAULT};
    unsafe {
        let p = SHGetKnownFolderPath(&FOLDERID_Screenshots, KF_FLAG_DEFAULT, None).ok()?;
        let s = p.to_string().ok();
        windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as _));
        s.map(PathBuf::from)
    }
}

/// New files in Pictures\Screenshots (Win+PrtScn, Snipping Tool auto-save) go onto the notch Shelf.
fn watch_screenshots(app: AppHandle) {
    let Some(dir) = screenshots_dir() else { return };
    let since = SystemTime::now();
    let mut seen: HashSet<PathBuf> = HashSet::new();
    loop {
        std::thread::sleep(Duration::from_secs(5));
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for e in entries.flatten() {
            let path = e.path();
            let is_img = path.extension().and_then(|x| x.to_str()).is_some_and(|x| matches!(x.to_ascii_lowercase().as_str(), "png" | "jpg" | "jpeg"));
            let fresh = e.metadata().and_then(|m| m.modified()).is_ok_and(|t| t > since);
            if !is_img || !fresh || !seen.insert(path.clone()) { continue; }
            std::thread::sleep(Duration::from_millis(400)); // let the writer finish
            let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            let _ = app.emit("shelf-drag-drop", serde_json::json!({ "label": "screenshot", "paths": [path.to_string_lossy()] }));
            card(&app, "Ekran görüntüsü", "Raf'a eklendi".into(), name, None);
        }
    }
}

/// "kick:slug" -> Some((title)) when live. Kick has a public JSON API; Twitch's page carries isLiveBroadcast while live.
fn live(client: &reqwest::blocking::Client, entry: &str) -> Option<Option<String>> {
    let (site, name) = entry.split_once(':')?;
    let name = name.trim().to_lowercase();
    match site.trim() {
        "kick" => {
            let v: serde_json::Value = serde_json::from_str(&client.get(format!("https://kick.com/api/v2/channels/{name}")).send().ok()?.text().ok()?).ok()?;
            Some(v.get("livestream").filter(|l| !l.is_null()).map(|l| l["session_title"].as_str().unwrap_or("").to_string()))
        }
        "twitch" => {
            let html = client.get(format!("https://www.twitch.tv/{name}")).send().ok()?.text().ok()?;
            Some(html.contains("\"isLiveBroadcast\":true").then(String::new))
        }
        _ => None,
    }
}

fn watch_streams(app: AppHandle) {
    let Ok(client) = reqwest::blocking::Client::builder().user_agent("Mozilla/5.0").timeout(Duration::from_secs(10)).build() else { return };
    let mut was_live: HashSet<String> = HashSet::new();
    loop {
        let list: Vec<String> = crate::utils::get_setting_str(&app, "nectar-streams")
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        for entry in &list {
            let Some(state) = live(&client, entry) else { continue }; // network error: keep last state
            match state {
                Some(title) if !was_live.contains(entry) => {
                    was_live.insert(entry.clone());
                    let (site, name) = entry.split_once(':').unwrap_or(("", entry));
                    let url = if site == "kick" { format!("https://kick.com/{name}") } else { format!("https://www.twitch.tv/{name}") };
                    let from = if site == "kick" { "Kick" } else { "Twitch" };
                    card(&app, from, format!("{name} yayında"), if title.is_empty() { "Canlı yayın başladı".into() } else { title }, Some(url));
                }
                None => { was_live.remove(entry); }
                _ => {}
            }
        }
        std::thread::sleep(Duration::from_secs(60));
    }
}

pub fn start(app: AppHandle) {
    let a = app.clone();
    std::thread::spawn(move || watch_screenshots(a));
    std::thread::spawn(move || watch_streams(app));
}
