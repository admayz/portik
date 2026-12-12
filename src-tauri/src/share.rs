//! Screenshot links on the user's own domain (share/worker.js). `share.json` in the app data folder holds the
//! address and key; share/setup.ps1 writes it. Nothing is uploaded unless the user presses the button.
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

fn toast(app: &AppHandle, title: &str, body: &str) {
    let _ = app.emit("notification-toast", serde_json::json!({ "app": "Paylaşım", "title": title, "body": body, "icon": null, "aumid": "" }));
}

async fn send(request: reqwest::RequestBuilder, key: &str) -> Result<String, String> {
    let answer = request.bearer_auth(key).timeout(std::time::Duration::from_secs(60)).send().await.map_err(|e| e.to_string())?;
    let status = answer.status();
    if !status.is_success() {
        return Err(format!("Sunucu {status} döndürdü"));
    }
    answer.text().await.map_err(|e| e.to_string())
}

/// Uploads a PNG for `days` (1, 7, or 0 for good) and puts the link on the clipboard.
pub fn upload(app: AppHandle, png: Vec<u8>, days: u32) {
    let Some(share) = config(&app) else {
        return toast(&app, "Paylaşım kurulu değil", "share/setup.ps1 betiğini çalıştır");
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

/// Where the user's links live, so the quick search can recognise one.
#[tauri::command]
pub fn share_base(app: AppHandle) -> Option<String> {
    config(&app).map(|s| s.url)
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
