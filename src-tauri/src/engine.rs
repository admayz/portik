//! The download engine, Mister Download Manager (GPL-3.0): its author's own release, fetched on the person's click in
//! Downloads (or in the converter, which uses its ffmpeg) and named here by version and SHA-256.
//!
//! Until 1.0.5 it came with Portik, in the `mdm` folder beside portik.exe. A copy there stays in use.
//!
//! A newer engine: change VERSION, take the zip's line from that release's SHA256SUMS.txt into SHA256, then try downloads,
//! a video and a torrent with it, because Portik drives it over its command line and its RPC. Whoever has an engine keeps
//! that one: nothing replaces it yet.

use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::Duration;

use tauri::AppHandle;

const VERSION: &str = "0.6.1";
const SHA256: &str = "c9e0355962ec1cce19c3f9cb16e202f67f5c6806c0ef8baa6ab377a2d7c677d1";
const SOURCE: &str = "https://github.com/anefzaoui/misterdownloadmanager";
const EXE: &str = "misterdownloadmanager.exe";
/// Only what Portik uses. ffmpeg stays zipped, because the engine checks and unpacks it itself.
const FILES: [&str; 4] = [EXE, "LICENSE.txt", "ATTRIBUTION.txt", "ffmpeg/ffmpeg.zip"];
const NO_WINDOW: u32 = 0x0800_0000;

/// What the windows show: `percent` while it is being fetched (100: unpacking), then what went wrong, if anything.
#[derive(Clone, Default, serde::Serialize)]
pub struct State { installed: bool, percent: Option<u8>, error: String }
static NOW: Mutex<State> = Mutex::new(State { installed: false, percent: None, error: String::new() });
static FETCH: Mutex<Option<tokio::task::AbortHandle>> = Mutex::new(None);

/// In the user's own folder, because Portik's may be in Program Files.
fn folder() -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("com.admayz.portik").join("engine"))
}

/// By its full path, because uninstalling can run as administrator.
fn system32(name: &str) -> PathBuf {
    PathBuf::from(std::env::var_os("SystemRoot").unwrap_or("C:\\Windows".into())).join("System32").join(name)
}

fn file(name: &str) -> Option<PathBuf> {
    let beside = std::env::current_exe().ok().and_then(|exe| Some(exe.parent()?.join("mdm")));
    [folder(), beside].into_iter().flatten().map(|dir| dir.join(name)).find(|path| path.is_file())
}

pub fn exe() -> Option<PathBuf> {
    file(EXE)
}

pub fn ffmpeg() -> Option<PathBuf> {
    file("ffmpeg\\ffmpeg.zip")
}

fn address() -> String {
    format!("{SOURCE}/releases/download/v{VERSION}/MisterDownloadManager-{VERSION}-x64.zip")
}

async fn fetch(to: PathBuf, say: impl Fn(u8)) -> Result<(), String> {
    let failed = |e: reqwest::Error| format!("İndirme yöneticisi indirilemedi: {}", e.without_url());
    let client = reqwest::Client::builder().user_agent("Portik").connect_timeout(Duration::from_secs(15)).read_timeout(Duration::from_secs(30)).build().map_err(failed)?;
    let mut answer = client.get(address()).send().await.and_then(|r| r.error_for_status()).map_err(failed)?;
    let total = answer.content_length().unwrap_or(0).max(1);
    let mut file = std::fs::File::create(to).map_err(|e| e.to_string())?;
    let mut done = 0;
    while let Some(part) = answer.chunk().await.map_err(failed)? {
        file.write_all(&part).map_err(|e| e.to_string())?;
        done += part.len() as u64;
        say((done * 100 / total).min(99) as u8);
    }
    Ok(())
}

/// Checks the zip and puts the engine into `dir` in one piece, by way of `fresh`.
fn unpack(zip: &Path, fresh: &Path, dir: &Path) -> Result<(), String> {
    if crate::downloads::sha256(zip)? != SHA256 {
        return Err("İnen dosya beklenen dosya değil, kurulmadı".into());
    }
    let out = fresh.join("engine");
    std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    let done = Command::new(system32("tar.exe")).arg("-xf").arg(zip).arg("-C").arg(&out).args(["--strip-components", "1"])
        .args(FILES.map(|f| format!("MisterDownloadManager-{VERSION}-x64/{f}")))
        .creation_flags(NO_WINDOW).status().map_err(|e| e.to_string())?;
    if !done.success() || !FILES.iter().all(|f| out.join(f).is_file()) {
        return Err("İndirme yöneticisi açılamadı, antivirüs engellemiş olabilir".into());
    }
    // The GPL asks that whoever gets the program is told where its source is
    let about = format!("Portik's download engine is Mister Download Manager {VERSION} by Ahmed Nefzaoui and contributors,\r\n\
        unchanged, under the GNU General Public License v3 (LICENSE.txt). Third-party parts: ATTRIBUTION.txt.\r\n\r\n\
        Its complete source code:\r\n{SOURCE}/tree/v{VERSION}\r\n{SOURCE}/archive/refs/tags/v{VERSION}.zip\r\n\r\n\
        ffmpeg/ffmpeg.zip is its own build of FFmpeg. The licences are inside, and the source is at:\r\n\
        https://github.com/anefzaoui/mdm-ffmpeg/releases\r\n");
    std::fs::write(out.join("SOURCE.txt"), about).map_err(|e| e.to_string())?;
    let _ = std::fs::remove_dir_all(dir); // what is left of one that lost its program
    // A virus scanner may hold the new files for a moment
    for _ in 0..40 {
        if std::fs::rename(&out, dir).is_ok() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    Err("İndirme yöneticisi yerine konamadı, yeniden dene".into())
}

/// Ok(false): stopped on purpose.
async fn install(dir: PathBuf, say: impl Fn(u8) + Clone + Send + 'static) -> Result<bool, String> {
    let fresh = dir.with_extension("new");
    let _ = std::fs::remove_dir_all(&fresh);
    std::fs::create_dir_all(&fresh).map_err(|e| e.to_string())?;
    let zip = fresh.join("engine.zip");
    let work = tokio::spawn(fetch(zip.clone(), say.clone()));
    if let Ok(mut f) = FETCH.lock() {
        *f = Some(work.abort_handle());
    }
    let result = match work.await {
        Err(e) if e.is_cancelled() => Ok(false),
        Err(e) => Err(e.to_string()),
        Ok(Err(e)) => Err(e),
        Ok(Ok(())) => {
            say(100);
            let (zip, fresh) = (zip.clone(), fresh.clone());
            tokio::task::spawn_blocking(move || unpack(&zip, &fresh, &dir)).await.map_err(|e| e.to_string()).and_then(|r| r).map(|_| true)
        }
    };
    let _ = std::fs::remove_dir_all(&fresh);
    result
}

/// For uninstalling: ends the engine that runs from Portik's own folder for it and deletes that folder.
pub fn remove() {
    let Some(dir) = folder() else { return };
    let _ = std::fs::remove_dir_all(dir.with_extension("new")); // a download that was cut off
    if dir.is_dir() {
        remove_from(&dir, std::env::var_os("APPDATA").map(|d| PathBuf::from(d).join("com.admayz.portik").join("mdm")));
    }
}

fn remove_from(dir: &Path, data: Option<PathBuf>) {
    let exe = dir.join(EXE);
    let gone = || (0..20).any(|_| {
        let gone = !exe.exists() || std::fs::remove_file(&exe).is_ok();
        if !gone {
            std::thread::sleep(Duration::from_millis(250));
        }
        gone
    });
    // It is asked to save and leave first. Never as administrator: the user can write to this folder, so the file could be anything
    if let Some(data) = data.filter(|_| exe.is_file() && !crate::native_uninstall::is_elevated()) {
        let _ = Command::new(&exe).arg("/exit").env("MDM_DATA_DIR", data).creation_flags(NO_WINDOW).spawn();
        std::thread::sleep(Duration::from_millis(500));
    }
    if !gone() {
        // The folder arrives in the environment, so nothing in its name is read as script
        let _ = Command::new(system32(r"WindowsPowerShell\v1.0\powershell.exe")).args(["-NoProfile", "-Command", "Get-Process -Name 'misterdownloadmanager*' -ErrorAction SilentlyContinue | \
            Where-Object { $_.Path -and (Split-Path -Parent $_.Path) -eq $env:PORTIK_DIR } | Stop-Process -Force -ErrorAction SilentlyContinue"])
            .env("PORTIK_DIR", dir).creation_flags(NO_WINDOW).status();
        gone();
    }
    let _ = std::fs::remove_dir_all(dir);
}

#[tauri::command]
pub fn engine_state() -> State {
    State { installed: exe().is_some(), ..NOW.lock().map(|n| n.clone()).unwrap_or_default() }
}

/// Fetches the engine; the windows follow it through `engine_state`.
#[tauri::command]
pub async fn engine_install(app: AppHandle) {
    {
        let Ok(mut now) = NOW.lock() else { return };
        if now.percent.is_some() || exe().is_some() {
            return;
        }
        *now = State { percent: Some(0), ..Default::default() };
    }
    let say = |percent| {
        if let Ok(mut now) = NOW.lock() {
            now.percent = Some(percent);
        }
    };
    let result = match folder() {
        Some(dir) => install(dir, say).await,
        None => Err("Klasörler bulunamadı".into()),
    };
    if let Ok(mut now) = NOW.lock() {
        *now = State { error: result.as_ref().err().cloned().unwrap_or_default(), ..Default::default() };
    }
    if result == Ok(true) {
        crate::downloads::restore_videos(&app);
    }
}

#[tauri::command]
pub fn engine_cancel() {
    if let Some(work) = FETCH.lock().ok().and_then(|mut f| f.take()) {
        work.abort();
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;

    /// The real engine, installed once for all tests the way the app does it. Only where PORTIK_ENGINE is set (the test
    /// workflow), because it is a big download.
    pub fn installed() -> Option<&'static Path> {
        static DIR: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
        std::env::var_os("PORTIK_ENGINE")?;
        Some(DIR.get_or_init(|| {
            let dir = std::env::temp_dir().join(format!("portik-engine-{}", std::process::id())).join("engine");
            let done = tauri::async_runtime::block_on(async { tokio::spawn(install(dir.clone(), |_| {})).await.unwrap() });
            assert_eq!(done, Ok(true));
            dir
        }))
    }

    #[test]
    fn another_file_is_never_installed() {
        let base = std::env::temp_dir().join(format!("portik-engine-wrong-{}", std::process::id()));
        std::fs::create_dir_all(&base).unwrap();
        std::fs::write(base.join("engine.zip"), "something else").unwrap();
        assert!(unpack(&base.join("engine.zip"), &base, &base.join("done")).is_err());
        assert!(!base.join("done").exists() && !base.join("engine").exists());
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn uninstalling_ends_and_removes_the_engine() {
        let Some(from) = installed() else { return };
        let base = std::env::temp_dir().join(format!("portik-engine-remove-{}", std::process::id()));
        let (dir, data) = (base.join("Adem\u{2019}s 'engine'"), base.join("data"));
        std::fs::create_dir_all(dir.join("ffmpeg")).unwrap();
        std::fs::write(dir.join("ffmpeg").join("ffmpeg.zip"), "x").unwrap();
        std::fs::copy(from.join(EXE), dir.join(EXE)).unwrap();
        let mut engine = Command::new(dir.join(EXE)).arg("--headless").arg("--data").arg(&data).arg("--downloads").arg(&data)
            .env("MDM_DATA_DIR", &data).env("MDM_REMOTE", "off").env("MDM_ARIA2", "off").creation_flags(NO_WINDOW).spawn().unwrap();
        std::thread::sleep(Duration::from_secs(3));
        assert!(matches!(engine.try_wait(), Ok(None)), "it did not stay open");
        remove_from(&dir, Some(data));
        let left = matches!(engine.try_wait(), Ok(Some(_)));
        let _ = engine.kill();
        assert!(left && !dir.exists());
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn the_window_says_how_big_the_download_is() {
        if std::env::var_os("PORTIK_ENGINE").is_none() { return }
        let answer = reqwest::blocking::Client::new().head(address()).send().unwrap();
        let bytes: f64 = answer.headers()["content-length"].to_str().unwrap().parse().unwrap();
        let said = format!("Yaklaşık {} MB iner", (bytes / 1_048_576.0 / 5.0).round() * 5.0);
        assert!(include_str!("../../src/components/EngineSetup.tsx").contains(&said), "{said}");
    }

    #[test]
    fn the_engine_installs_starts_answers_and_leaves() {
        let Some(dir) = installed() else { return };
        assert!(FILES.iter().all(|f| dir.join(f).is_file()) && dir.join("SOURCE.txt").is_file());
        assert!(!dir.with_extension("new").exists(), "nothing is left of the download");
        let data = dir.with_file_name("data");
        let port = 16899;
        let secret = "0123456789abcdef0123456789abcdef"; // it refuses short ones
        let run = |args: &[&str]| {
            let mut cmd = Command::new(dir.join(EXE));
            cmd.args(args).env("MDM_DATA_DIR", &data).creation_flags(NO_WINDOW);
            cmd
        };
        let mut engine = run(&["--headless", "--data"]).arg(&data).arg("--downloads").arg(&data)
            .env("MDM_REMOTE", "off").env("MDM_ARIA2", "on").env("MDM_ARIA2_PORT", port.to_string()).env("MDM_ARIA2_SECRET", secret).spawn().unwrap();
        let ask = || {
            let body = format!(r#"{{"jsonrpc":"2.0","id":1,"method":"aria2.getVersion","params":["token:{secret}"]}}"#);
            reqwest::blocking::Client::builder().no_proxy().build().unwrap().post(format!("http://127.0.0.1:{port}/jsonrpc")).body(body).send().and_then(|r| r.text()).ok()
        };
        let answer = (0..60).find_map(|_| { std::thread::sleep(Duration::from_millis(500)); ask() });
        let said = run(&["--cli", "--version"]).output().unwrap();
        let _ = run(&["/exit"]).status();
        let left = (0..80).any(|_| { std::thread::sleep(Duration::from_millis(250)); matches!(engine.try_wait(), Ok(Some(_))) });
        let _ = engine.kill();
        assert!(answer.is_some_and(|a| a.contains("\"version\"")), "it did not answer");
        assert!(String::from_utf8_lossy(&said.stdout).contains(VERSION), "{said:?}");
        assert!(left, "it did not leave when asked to");
    }
}
