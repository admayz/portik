//! Screenshot links on the user's own domain (share/worker.js). `share.json` in the app data folder holds the
//! address and key; Settings (cloudflare.rs) or share/setup.ps1 writes it. Nothing is sent unless the user presses the button: a picture for a
//! link, or only the text read from it for a translation. Files are chosen by the user: a copied-files entry or the
//! system's file dialog, never a path named by a page.
use tauri::{AppHandle, Emitter, Manager};

struct Share {
    url: String,
    key: String,
}

fn config(app: &AppHandle) -> Option<Share> {
    let text = std::fs::read_to_string(app.path().app_data_dir().ok()?.join("share.json")).ok()?;
    let json: serde_json::Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    let url = json.get("url")?.as_str()?.trim_end_matches('/').to_string();
    let key = json.get("key")?.as_str()?.to_string();
    // The key only travels encrypted (or to a test server on this computer).
    (url.starts_with("https://") || url.starts_with("http://127.0.0.1:")).then_some(Share { url, key })
}

pub fn ready(app: &AppHandle) -> bool {
    config(app).is_some()
}

/// The address and key in use, for setting the server up again without breaking them.
pub fn current(app: &AppHandle) -> Option<(String, String)> {
    config(app).map(|s| (s.url, s.key))
}

pub fn save(app: &AppHandle, url: &str, key: &str) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    crate::utils::write_atomic(&dir.join("share.json"), &serde_json::json!({ "url": url, "key": key }).to_string())
}

/// Whether the server at `url` is up and knows `key`.
pub async fn answers(url: &str, key: &str) -> bool {
    send_within(reqwest::Client::new().get(format!("{url}/list")), key, 15).await.is_ok()
}

fn toast(app: &AppHandle, title: &str, body: &str) {
    let _ = app.emit("notification-toast", serde_json::json!({ "app": "Paylaşım", "title": title, "body": body, "icon": null, "aumid": "" }));
}

async fn send(request: reqwest::RequestBuilder, key: &str) -> Result<String, String> {
    send_within(request, key, 60).await
}

/// Errors leave the address out: they end up in the log, and the log in bug reports.
async fn send_within(request: reqwest::RequestBuilder, key: &str, seconds: u64) -> Result<String, String> {
    let answer = request.bearer_auth(key).timeout(std::time::Duration::from_secs(seconds)).send().await.map_err(|e| e.without_url().to_string())?;
    let status = answer.status();
    if !status.is_success() {
        return Err(format!("Sunucu {status} döndürdü"));
    }
    answer.text().await.map_err(|e| e.without_url().to_string())
}

/// Uploads a PNG for `days` (1, 7, or 0 for good) and puts the link on the clipboard.
pub fn upload(app: AppHandle, png: Vec<u8>, days: u32) {
    let Some(share) = config(&app) else {
        return toast(&app, "Paylaşım kurulu değil", "Ayarlar › Sor ve çeviri bölümünden kur");
    };
    toast(&app, "Yükleniyor…", &share.url);
    tauri::async_runtime::spawn(async move {
        let request = reqwest::Client::new().post(format!("{}/upload?days={days}", share.url)).header("content-type", "image/png").body(png);
        let link = send(request, &share.key).await.and_then(|body| {
            let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
            json.get("url").and_then(|u| u.as_str()).map(String::from).ok_or_else(|| "Bağlantı gelmedi".into())
        });
        match link {
            Ok(link) if crate::clipboard::copy_to_clipboard(link.clone()) => toast(&app, "Bağlantı kopyalandı", &link),
            Ok(link) => toast(&app, "Yüklendi, panoya yazılamadı", &link),
            Err(e) => {
                crate::diagnostics::log(&format!("share upload: {e}"));
                toast(&app, "Yüklenemedi", &e);
            }
        }
    });
}

/// The words in a selected piece of the screen (PNG bytes as the request body), translated by the service the user chose.
#[tauri::command]
pub async fn shot_translate(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(png) = request.body() else { return Err("Görüntü yok".into()) };
    let png = png.clone();
    let text = tauri::async_runtime::spawn_blocking(move || crate::shot::read_text(&png)).await.map_err(|e| e.to_string())?;
    crate::translate::auto(&app, text.ok_or("Seçilen alanda yazı bulunamadı")?).await
}

/// The Worker's own translation: Turkish from anything else, English from Turkish.
pub async fn translate(app: &AppHandle, text: String) -> Result<String, String> {
    let share = config(app).ok_or("Cloudflare sunucun kurulu değil. Ayarlar › Sor ve çeviri")?;
    if text.trim().is_empty() || text.chars().count() > 4000 {
        return Err("Çevrilecek yazı boş ya da 4000 harften uzun".into());
    }
    let request = reqwest::Client::new().post(format!("{}/translate", share.url)).header("content-type", "application/json").body(serde_json::json!({ "text": text }).to_string());
    let body = send(request, &share.key).await?;
    let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
    json.get("text").and_then(|t| t.as_str()).map(String::from).ok_or_else(|| "Çeviri gelmedi".into())
}

/// Uploads files one by one for 1 or 7 days and puts the links on the clipboard.
fn upload_files(app: AppHandle, paths: Vec<std::path::PathBuf>, days: u32) {
    let Some(share) = config(&app) else {
        return toast(&app, "Paylaşım kurulu değil", "Ayarlar › Sor ve çeviri bölümünden kur");
    };
    tauri::async_runtime::spawn(async move {
        let mut links = Vec::new();
        for path in paths {
            let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            let fits = std::fs::metadata(&path).is_ok_and(|m| m.is_file() && m.len() > 0 && m.len() <= 100_000_000);
            if !fits {
                toast(&app, "Paylaşılamadı", &format!("{name}: klasör, boş ya da 100 MB'tan büyük"));
                continue;
            }
            toast(&app, "Yükleniyor…", &name);
            let sent = async {
                let data = std::fs::read(&path).map_err(|e| e.to_string())?;
                let request = reqwest::Client::new().post(format!("{}/file", share.url)).query(&[("days", days.to_string()), ("name", name.clone())]).body(data);
                let body = send_within(request, &share.key, 900).await?;
                let json: serde_json::Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
                json.get("url").and_then(|u| u.as_str()).map(String::from).ok_or_else(|| "Bağlantı gelmedi".to_string())
            };
            match sent.await {
                Ok(link) => links.push(link),
                Err(e) => {
                    crate::diagnostics::log(&format!("share file: {e}"));
                    toast(&app, "Yüklenemedi", &format!("{name}: {e}"));
                }
            }
        }
        if !links.is_empty() && crate::clipboard::copy_to_clipboard(links.join("\n")) {
            toast(&app, "Bağlantı kopyalandı", &links.join("  "));
        }
    });
}

/// A file Portik made itself (a screen recording).
pub fn share_file(app: AppHandle, path: std::path::PathBuf, days: u32) {
    upload_files(app, vec![path], days);
}

/// The files of a clipboard history entry.
#[tauri::command]
pub fn share_clip(app: AppHandle, id: i64, days: u32) {
    let paths = crate::clipboard::files_of(id).into_iter().map(Into::into).collect();
    upload_files(app, paths, days);
}

/// A file picked in the system's dialog.
#[tauri::command]
pub fn share_pick(app: AppHandle, days: u32) {
    use tauri_plugin_dialog::DialogExt;
    let handle = app.clone();
    app.dialog().file().set_title(crate::i18n::tr(&app, "share.pickFile").replace("{days}", &days.to_string())).pick_file(move |file| {
        if let Some(path) = file.and_then(|f| f.into_path().ok()) {
            upload_files(handle, vec![path], days);
        }
    });
}

/// Where the user's links live, so the quick search can recognise one.
#[tauri::command]
pub fn share_base(app: AppHandle) -> Option<String> {
    config(&app).map(|s| s.url)
}

/// What is on the server now.
#[tauri::command]
pub async fn share_list(app: AppHandle) -> Result<serde_json::Value, String> {
    let share = config(&app).ok_or("Paylaşım kurulu değil. Ayarlar › Sor ve çeviri")?;
    let body = send(reqwest::Client::new().get(format!("{}/list", share.url)), &share.key).await?;
    serde_json::from_str(&body).map_err(|e| e.to_string())
}

/// A shared picture, for its thumbnail (the page's own rules do not let it load the server directly).
#[tauri::command]
pub async fn share_image(app: AppHandle, link: String) -> Result<tauri::ipc::Response, String> {
    config(&app).filter(|s| link.starts_with(&format!("{}/", s.url))).ok_or("Bu paylaşım sunucuna ait değil")?;
    let answer = reqwest::Client::new().get(&link).timeout(std::time::Duration::from_secs(30)).send().await.map_err(|e| e.to_string())?;
    let bytes = answer.error_for_status().map_err(|e| e.to_string())?.bytes().await.map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(bytes.to_vec()))
}

#[tauri::command]
pub async fn share_delete(app: AppHandle, link: String) {
    // Only links of this server: the key must not be sent anywhere else.
    let Some(share) = config(&app).filter(|s| link.starts_with(&format!("{}/", s.url))) else { return };
    match send(reqwest::Client::new().delete(&link), &share.key).await {
        Ok(_) => toast(&app, "Paylaşım silindi", &link),
        Err(e) => toast(&app, "Silinemedi", &e),
    }
}
