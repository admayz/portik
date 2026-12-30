use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::HANDLE;
use windows::Win32::Storage::FileSystem::{
    FindCloseChangeNotification, FindFirstChangeNotificationW, FindNextChangeNotification, FILE_NOTIFY_CHANGE_FILE_NAME, FILE_NOTIFY_CHANGE_LAST_WRITE,
    FILE_NOTIFY_CHANGE_SIZE,
};
use windows::Win32::System::Threading::WaitForSingleObject;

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

/// Sleeps until something in a folder changes, so an idle folder costs nothing.
struct FolderWatch {
    dir: PathBuf,
    handle: Option<HANDLE>,
}

impl FolderWatch {
    fn new(dir: &Path) -> Self {
        let mut watch = FolderWatch { dir: dir.into(), handle: None };
        watch.listen();
        watch
    }

    fn listen(&mut self) {
        let name = windows::core::HSTRING::from(self.dir.as_os_str());
        let what = FILE_NOTIFY_CHANGE_FILE_NAME | FILE_NOTIFY_CHANGE_SIZE | FILE_NOTIFY_CHANGE_LAST_WRITE;
        self.handle = unsafe { FindFirstChangeNotificationW(&name, false, what) }.ok();
    }

    /// Changes made after this returns end the next wait at once, so none is missed.
    fn wait(&mut self) {
        let Some(handle) = self.handle else {
            // The folder is away or cannot be watched: look now and then, as before.
            std::thread::sleep(Duration::from_secs(5));
            return self.listen();
        };
        unsafe {
            // The time limit is for network folders that do not report every change.
            WaitForSingleObject(handle, 5 * 60_000);
            if FindNextChangeNotification(handle).is_err() {
                let _ = FindCloseChangeNotification(handle);
                self.handle = None;
            }
        }
    }
}

/// New files in Pictures\Screenshots (Win+PrtScn, Snipping Tool auto-save) go onto the notch Shelf.
fn watch_screenshots(app: AppHandle) {
    let Some(dir) = screenshots_dir() else { return };
    let since = SystemTime::now();
    let mut seen: HashSet<PathBuf> = HashSet::new();
    let mut watch = FolderWatch::new(&dir);
    loop {
        watch.wait();
        std::thread::sleep(Duration::from_secs(1)); // one look for a burst of changes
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
        let list: Vec<String> = crate::utils::get_setting_str(&app, "portik-streams")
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

// ── Camera, microphone and location in use ──────────────────────────────────────

#[derive(Clone, Default, PartialEq, serde::Serialize)]
pub struct PrivacyUse {
    mic: Vec<String>,
    camera: Vec<String>,
    location: Vec<String>,
    /// Every microphone is switched off.
    muted: bool,
}

fn privacy_now() -> PrivacyUse {
    PrivacyUse {
        mic: crate::commands::mic_users(),
        camera: crate::privacy::users("webcam"),
        location: crate::privacy::users("location"),
        muted: crate::mic::muted() == Some(true),
    }
}

/// For a notch that opens after the last change.
#[tauri::command]
pub async fn privacy_state() -> PrivacyUse {
    tauri::async_runtime::spawn_blocking(privacy_now).await.unwrap_or_default()
}

fn watch_privacy(app: AppHandle) {
    let mut last = PrivacyUse::default();
    // A program that asks for the location every minute gets one card, not one a minute.
    let mut told: std::collections::HashMap<(&str, String), Instant> = Default::default();
    loop {
        std::thread::sleep(Duration::from_secs(3));
        // Also during a game: that is when a headset gets plugged back in.
        crate::mic::reopen();
        // Asking Windows for the audio sessions is not free, and no notch shows over a full-screen game.
        if crate::state::CURRENT_FOREGROUND_FULLSCREEN.load(std::sync::atomic::Ordering::Relaxed) { continue; }
        let now = privacy_now();
        if now == last { continue; }
        let kinds = [
            ("Mikrofon kullanılıyor", &now.mic, &last.mic),
            ("Kamera kullanılıyor", &now.camera, &last.camera),
            ("Konum kullanılıyor", &now.location, &last.location),
        ];
        for (title, names, before) in kinds {
            for name in names.iter().filter(|n| !before.contains(n)) {
                if told.get(&(title, name.clone())).is_none_or(|at| at.elapsed() > Duration::from_secs(600)) {
                    told.insert((title, name.clone()), Instant::now());
                    card(&app, "Gizlilik", title.into(), name.clone(), None);
                }
            }
        }
        last = now;
        let _ = app.emit("privacy-use", &last);
    }
}

// ── Finished downloads ──────────────────────────────────────────────────────────

/// Names a browser or downloader uses while it is still writing.
fn is_partial(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    [".crdownload", ".part", ".partial", ".tmp", ".download", ".opdownload", ".!ut", ".aria2", ".mdmpart", ".mdm.json", ".ini"].iter().any(|x| n.ends_with(x))
}

fn watch_downloads(app: AppHandle) {
    let Some(dir) = crate::dock_extras::downloads_dir().map(PathBuf::from) else { return };
    let list = |dir: &PathBuf| -> Vec<(PathBuf, u64, Option<SystemTime>)> {
        let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
        entries.flatten().filter_map(|e| {
            let m = e.metadata().ok()?;
            (m.is_file() && !is_partial(&e.file_name().to_string_lossy())).then(|| (e.path(), m.len(), m.modified().ok()))
        }).collect()
    };
    let mut watch = FolderWatch::new(&dir);
    let since = SystemTime::now();
    let mut known: HashSet<PathBuf> = list(&dir).into_iter().map(|f| f.0).collect();
    let mut growing: std::collections::HashMap<PathBuf, u64> = Default::default();
    loop {
        // While a new file is still growing its size is checked every 3 seconds; otherwise nothing runs.
        if growing.is_empty() { watch.wait(); }
        std::thread::sleep(Duration::from_secs(3));
        let files = list(&dir);
        // A deleted file that is downloaded again counts as new.
        known.retain(|p| files.iter().any(|f| &f.0 == p));
        growing.retain(|p, _| files.iter().any(|f| &f.0 == p));
        let mut done = Vec::new();
        for (path, len, modified) in &files {
            if known.contains(path) { continue; }
            // Wait until the size holds still; an empty file is only a browser's placeholder.
            if *len == 0 { growing.remove(path); continue; }
            if growing.insert(path.clone(), *len) != Some(*len) { continue; }
            growing.remove(path);
            known.insert(path.clone());
            // Something moved or unzipped here keeps its old date and isn't a download.
            if modified.is_some_and(|m| m > since) { done.push(path.clone()); }
        }
        let Some(first) = done.first() else { continue };
        let name = first.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let body = if done.len() > 1 { format!("{name} ve {} dosya daha", done.len() - 1) } else { name };
        let _ = app.emit("notification-toast", serde_json::json!({ "app": "İndirme", "title": "İndirme bitti", "body": body, "icon": null, "aumid": "", "path": first.to_string_lossy() }));
    }
}

/// Open a finished download, or show it in its folder. Only paths inside Downloads.
#[tauri::command]
pub fn open_download(path: String, reveal: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let dir = crate::dock_extras::downloads_dir().ok_or("no Downloads folder")?;
    let p = PathBuf::from(&path);
    if !p.starts_with(&dir) || p.components().any(|c| c == std::path::Component::ParentDir) || !p.is_file() {
        return Err("not a downloaded file".into());
    }
    let mut cmd = std::process::Command::new("explorer.exe");
    // explorer wants /select,"path" exactly, which normal argument quoting breaks.
    if reveal { cmd.raw_arg(format!("/select,\"{path}\"")); } else { cmd.raw_arg(format!("\"{path}\"")); }
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_new_file_wakes_the_folder_watch() {
        let dir = std::env::temp_dir().join(format!("portik-watch-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut watch = super::FolderWatch::new(&dir);
        assert!(watch.handle.is_some());
        let started = std::time::Instant::now();
        std::fs::write(dir.join("a.txt"), "x").unwrap();
        watch.wait();
        assert!(started.elapsed().as_secs() < 60);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn half_written_files_are_not_finished_downloads() {
        assert!(super::is_partial("Unconfirmed 12.crdownload"));
        assert!(super::is_partial("film.mkv.PART"));
        assert!(super::is_partial("film.mkv.mdm.json")); // the download manager's note beside a file in progress
        assert!(!super::is_partial("kurulum.exe"));
    }
}

pub fn start(app: AppHandle) {
    let a = app.clone();
    std::thread::spawn(move || watch_privacy(a));
    let a = app.clone();
    std::thread::spawn(move || watch_downloads(a));
    let a = app.clone();
    std::thread::spawn(move || watch_screenshots(a));
    std::thread::spawn(move || watch_streams(app));
}
