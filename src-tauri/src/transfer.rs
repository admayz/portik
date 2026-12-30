//! Moving Portik to another computer with one file: Settings › About. transfer_file.rs knows the file itself.
//! Before an import everything here is kept in `before-transfer.bin`, locked to this Windows account, for "undo".
use crate::transfer_file::{self as file, Bundle, Contents, Files, Locked, Opened, Secrets, Store};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

const MAX_BYTES: u64 = 64 * 1024 * 1024;
const BACKUP: &str = "before-transfer.bin";
/// There while an import is under way, and after one that stopped halfway.
const UNFINISHED: &str = "before-transfer.unfinished";

enum Picked {
    Locked(Locked),
    Ready(Box<Bundle>),
}

/// The file being looked at. Its keys stay here; the page only gets counts.
static PICKED: Mutex<Option<Picked>> = Mutex::new(None);

fn hold(picked: Option<Picked>) {
    *PICKED.lock().unwrap_or_else(|e| e.into_inner()) = picked;
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir().map_err(|e| e.to_string())
}

fn home() -> String {
    std::env::var("USERPROFILE").unwrap_or_default()
}

/// The names in the folder that travel (transfer_file.rs has the list).
fn names_in(dir: &Path) -> Result<Vec<String>, String> {
    let mut names = Vec::new();
    for part in ["", "custom_icons/", "sounds/", "mdm/"] {
        let entries = match std::fs::read_dir(dir.join(part)) {
            Ok(entries) => entries,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(e) => return Err(e.to_string()),
        };
        for entry in entries.flatten() {
            let name = format!("{part}{}", entry.file_name().to_string_lossy());
            if file::travels(&name) && entry.path().is_file() {
                names.push(name);
            }
        }
    }
    Ok(names)
}

fn read_files(dir: &Path) -> Result<Files, String> {
    let mut files = Files::new();
    for name in names_in(dir)? {
        let bytes = std::fs::read(dir.join(&name)).map_err(|e| e.to_string())?;
        files.insert(name, STANDARD.encode(bytes));
    }
    Ok(file::sound_files(files))
}

/// Makes the folder hold exactly these of the files that travel.
fn write_files(dir: &Path, files: &Files) -> Result<(), String> {
    // The backup leaves damaged files out, so they are set aside like everywhere else in Portik, not deleted.
    for path in names_in(dir)?.iter().filter(|name| name.ends_with(".json")).map(|name| dir.join(name)) {
        let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
        if serde_json::from_slice::<serde_json::Value>(&bytes).is_err() {
            std::fs::rename(&path, path.with_extension("broken.json")).map_err(|e| e.to_string())?;
        }
    }
    for (name, data) in files.iter().filter(|(name, _)| file::travels(name)) {
        let path = dir.join(name);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        write_whole(&path, &STANDARD.decode(data).map_err(|_| "damaged")?)?;
    }
    for name in names_in(dir)?.iter().filter(|name| !files.contains_key(*name)) {
        std::fs::remove_file(dir.join(name)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn write_whole(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes).and_then(|_| std::fs::rename(&tmp, path)).map_err(|e| e.to_string())
}

fn password_in(entry: keyring::Entry) -> Result<Option<String>, String> {
    match entry.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn read_secrets(app: &AppHandle) -> Result<Secrets, String> {
    let mut secrets = Secrets {
        virustotal: password_in(crate::downloads::vt_entry()?)?,
        accounts: crate::caldav::with_passwords(app)?,
        links: crate::ics::with_addresses(app)?,
        share: crate::share::current(app),
        ..Default::default()
    };
    for id in crate::ai::IDS {
        if let Some(key) = password_in(crate::ai::entry(id)?)? {
            secrets.ai.insert(id.into(), key);
        }
    }
    Ok(secrets)
}

/// With `only`, keys that are not in `secrets` are deleted: that is what undoing means.
fn write_secrets(app: &AppHandle, accounts_here: Vec<crate::caldav::Account>, secrets: &Secrets, only: bool) -> Result<(), String> {
    for id in crate::ai::IDS {
        match secrets.ai.get(id) {
            Some(key) => crate::ai::entry(id)?.set_password(key).map_err(|e| e.to_string())?,
            None if only => crate::ai::forget(id)?,
            None => {}
        }
    }
    match &secrets.virustotal {
        Some(key) => crate::downloads::vt_entry()?.set_password(key).map_err(|e| e.to_string())?,
        None if only => crate::downloads::downloads_vt_key(String::new())?,
        None => {}
    }
    crate::caldav::restore(app, accounts_here, &secrets.accounts, only)?;
    crate::ics::restore(app, &secrets.links, only)?;
    match &secrets.share {
        Some((url, key)) => crate::share::save(app, url, key)?,
        None if only && crate::share::ready(app) => std::fs::remove_file(data_dir(app)?.join("share.json")).map_err(|e| e.to_string())?,
        None => {}
    }
    Ok(())
}

fn collect(app: &AppHandle, store: Store, secrets: bool) -> Result<Bundle, String> {
    let dir = data_dir(app)?;
    Ok(Bundle {
        made: crate::utils::get_now_ms(),
        version: app.package_info().version.to_string(),
        computer: std::env::var("COMPUTERNAME").unwrap_or_default(),
        home: home(),
        settings: crate::utils::read_settings(&dir.join("settings.json"))?,
        store,
        files: read_files(&dir)?,
        secrets: if secrets { Some(read_secrets(app)?) } else { None },
    })
}

async fn blocking<T: Send + 'static>(work: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|e| e.to_string())?
}

/// Opens in front of Settings, never behind it.
fn dialog(app: &AppHandle) -> tauri_plugin_dialog::FileDialogBuilder<tauri::Wry> {
    let dialog = app.dialog().file();
    match app.get_webview_window("settings") {
        Some(settings) => dialog.set_parent(&settings),
        None => dialog,
    }
}

/// Writes the file where the user says. `store` is the page's localStorage. False when the dialog was closed.
#[tauri::command]
pub async fn transfer_save(app: AppHandle, store: Store, secrets: bool, password: String) -> Result<bool, String> {
    if (secrets || !password.is_empty()) && password.chars().count() < file::MIN_PASSWORD {
        return Err("password-short".into());
    }
    blocking(move || {
        let name = format!("Portik {}.portik", chrono::Local::now().format("%Y-%m-%d"));
        let Some(path) = dialog(&app).set_file_name(name).add_filter("Portik", &["portik"]).blocking_save_file() else { return Ok(false) };
        let mut bundle = collect(&app, store, secrets)?;
        if let Some(secrets) = &mut bundle.secrets {
            secrets.accounts.retain(|(_, password)| !password.is_empty());
            secrets.links.retain(|(_, url)| !url.is_empty());
        }
        let text = file::seal(&bundle, &password)?;
        if text.len() as u64 > MAX_BYTES {
            return Err("too-big".into());
        }
        std::fs::write(path.into_path().map_err(|e| e.to_string())?, text).map_err(|e| e.to_string())?;
        Ok(true)
    })
    .await
}

fn screens(app: &AppHandle) -> Vec<(i64, i64, i64, i64)> {
    let rect = |m: &tauri::Monitor| (m.position().x as i64, m.position().y as i64, m.size().width as i64, m.size().height as i64);
    let first = app.primary_monitor().ok().flatten().map(|m| rect(&m));
    let rest = app.available_monitors().unwrap_or_default();
    first.into_iter().chain(rest.iter().map(rect)).collect()
}

/// Fits the file to this computer, keeps it for `transfer_apply` and says what is in it.
fn fit(app: &AppHandle, mut bundle: Bundle) -> Contents {
    bundle.files = file::sound_files(std::mem::take(&mut bundle.files));
    file::move_home(&mut bundle, &home());
    let missing = file::drop_missing(&mut bundle, |path| Path::new(path).exists());
    let moved = file::place_widgets(&mut bundle.settings, &screens(app));
    let contents = Contents { missing, moved, ..file::contents(&bundle) };
    hold(Some(Picked::Ready(Box::new(bundle))));
    contents
}

#[derive(serde::Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Pick {
    Closed,
    Locked,
    Ready(Contents),
}

#[tauri::command]
pub async fn transfer_pick(app: AppHandle) -> Result<Pick, String> {
    blocking(move || {
        hold(None);
        let Some(path) = dialog(&app).add_filter("Portik", &["portik", "json"]).blocking_pick_file() else { return Ok(Pick::Closed) };
        let path = path.into_path().map_err(|e| e.to_string())?;
        if std::fs::metadata(&path).map_err(|e| e.to_string())?.len() > MAX_BYTES {
            return Err("too-big".into());
        }
        let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
        match file::read(&String::from_utf8(bytes).map_err(|_| "damaged")?)? {
            Opened::Ready(bundle) => Ok(Pick::Ready(fit(&app, bundle))),
            Opened::Locked(locked) => {
                hold(Some(Picked::Locked(locked)));
                Ok(Pick::Locked)
            }
        }
    })
    .await
}

#[tauri::command]
pub async fn transfer_unlock(app: AppHandle, password: String) -> Result<Contents, String> {
    blocking(move || {
        let bundle = match PICKED.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
            Some(Picked::Locked(locked)) => file::unlock(locked, &password)?,
            _ => return Err("damaged".into()),
        };
        Ok(fit(&app, bundle))
    })
    .await
}

#[tauri::command]
pub fn transfer_forget() {
    hold(None);
}

fn put(app: &AppHandle, bundle: &Bundle, only: bool) -> Result<(), String> {
    // An account of a very old version is only in the settings, which are about to change.
    let accounts = crate::caldav::list_accounts(app);
    write_files(&data_dir(app)?, &bundle.files)?;
    crate::commands::swap_settings(app, &bundle.settings)?;
    write_secrets(app, accounts, &bundle.secrets.clone().unwrap_or_default(), only)
}

/// Trying again after an import that stopped halfway keeps the backup from before the first try.
fn keep_backup(dir: &Path, backup: &[u8]) -> Result<(), String> {
    if !(dir.join(UNFINISHED).exists() && dir.join(BACKUP).exists()) {
        write_whole(&dir.join(BACKUP), backup)?;
    }
    write_whole(&dir.join(UNFINISHED), b"1")
}

/// Brings the opened file in and answers with the new localStorage. The page restarts Portik right after.
#[tauri::command]
pub async fn transfer_apply(app: AppHandle, store: Store) -> Result<Store, String> {
    blocking(move || {
        let here = collect(&app, store, true)?;
        // Kept until it is in, so a failed try can be repeated.
        let new = match PICKED.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
            Some(Picked::Ready(bundle)) => bundle.as_ref().clone(),
            _ => return Err("damaged".into()),
        };
        // No way back, no import.
        let backup = serde_json::to_vec(&here).map_err(|e| e.to_string())?;
        let dir = data_dir(&app)?;
        keep_backup(&dir, &crate::clip_store::crypt(&backup, true).ok_or("backup")?).map_err(|_| "backup")?;
        let all = file::merge(new, &here);
        put(&app, &all, false).map_err(|e| format!("half: {e}"))?;
        let _ = std::fs::remove_file(dir.join(UNFINISHED));
        hold(None);
        Ok(all.store)
    })
    .await
}

/// When the last import was, if it can be undone.
#[tauri::command]
pub fn transfer_undo_time(app: AppHandle) -> Option<i64> {
    let time = std::fs::metadata(data_dir(&app).ok()?.join(BACKUP)).ok()?.modified().ok()?;
    Some(time.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as i64)
}

/// Puts everything back as it was before the last import and answers with that localStorage.
#[tauri::command]
pub async fn transfer_undo(app: AppHandle) -> Result<Store, String> {
    blocking(move || {
        let path = data_dir(&app)?.join(BACKUP);
        let plain = crate::clip_store::crypt(&std::fs::read(&path).map_err(|e| e.to_string())?, false).ok_or("damaged")?;
        let before: Bundle = serde_json::from_slice(&plain).map_err(|_| "damaged")?;
        put(&app, &before, true)?;
        let _ = std::fs::remove_file(data_dir(&app)?.join(UNFINISHED));
        let _ = std::fs::remove_file(path);
        Ok(before.store)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_second_try_keeps_the_first_backup() {
        let dir = std::env::temp_dir().join(format!("portik-backup-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let saved = || std::fs::read(dir.join(BACKUP)).unwrap();
        keep_backup(&dir, b"first").unwrap();
        keep_backup(&dir, b"half").unwrap();
        assert_eq!(saved(), b"first");
        std::fs::remove_file(dir.join(UNFINISHED)).unwrap();
        keep_backup(&dir, b"next").unwrap();
        assert_eq!(saved(), b"next");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn the_folder_ends_up_with_exactly_the_files_that_travel() {
        let dir = std::env::temp_dir().join(format!("portik-transfer-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("custom_icons")).unwrap();
        for (name, text) in [("settings.json", "{}"), ("agent.json", "{}"), ("pinned_apps.json", "[]"), ("pinned_apps.DISPLAY1.json", "[]"), ("local_calendar.json", "{broken")] {
            std::fs::write(dir.join(name), text).unwrap();
        }
        let files = read_files(&dir).unwrap();
        assert_eq!(files.keys().collect::<Vec<_>>(), ["pinned_apps.DISPLAY1.json", "pinned_apps.json"]);

        let new: Files = [("pinned_apps.json", "[1]"), ("custom_icons/a.exe.png", "png"), ("../evil.json", "x")].map(|(n, t)| (n.to_string(), STANDARD.encode(t))).into();
        write_files(&dir, &new).unwrap();
        assert_eq!(std::fs::read_to_string(dir.join("pinned_apps.json")).unwrap(), "[1]");
        assert!(dir.join("custom_icons/a.exe.png").exists() && !dir.join("pinned_apps.DISPLAY1.json").exists());
        assert!(!dir.join("local_calendar.json").exists());
        assert_eq!(std::fs::read_to_string(dir.join("local_calendar.broken.json")).unwrap(), "{broken");
        assert!(dir.join("settings.json").exists() && dir.join("agent.json").exists() && !dir.parent().unwrap().join("evil.json").exists());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
