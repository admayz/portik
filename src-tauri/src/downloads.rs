//! Downloads: Mister Download Manager (GPL-3.0) runs without a window as the engine, Portik draws it.
//! It is started when needed and stopped again once nothing is downloading and the window is closed.
//! Talked to over its aria2-compatible RPC on this computer only.
//!
//! "Browser mode" is for the browser extension: the engine then also serves its remote control (on this computer
//! only) and keeps running, so the extension, paired once with a code, can hand it the browser's downloads.

use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};

/// A video being downloaded by the command-line tool: shown in the list beside the engine's downloads.
struct Job {
    id: u32,
    url: String,
    title: String,
    /// The quality chosen ("1080p MP4 · AV1", "Yalnız ses MP3"), for the details.
    label: String,
    pid: u32,
    downloaded: u64,
    size: u64,
    speed: u64,
    /// "active" while it runs; then "complete" (with `path`) or "error" (with `message`), kept in the list until removed.
    state: &'static str,
    path: String,
    message: String,
    /// What to run, kept so an unfinished video comes back after a restart (None for galleries).
    spec: Option<Spec>,
    /// Told to start now, whatever the queue says.
    go: bool,
}
static JOBS: Mutex<Vec<Job>> = Mutex::new(Vec::new());
/// Video pages waiting for the person to pick a quality: (id, address).
static ASKING: Mutex<Vec<(u32, String)>> = Mutex::new(Vec::new());
/// Names asked for downloads still running (gid, name): the engine takes a new name only at its next start, so the file is
/// renamed when it is finished. `RENAMED` remembers where it went, for the list.
static RENAMES: Mutex<Vec<(String, String)>> = Mutex::new(Vec::new());
static RENAMED: Mutex<Vec<(String, String)>> = Mutex::new(Vec::new());
static NEXT_JOB: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(1);
const PORT: u16 = 6811; // not aria2's own 6800, in case the real one is installed
const NO_WINDOW: u32 = 0x0800_0000;

static ENGINE: Mutex<Option<Child>> = Mutex::new(None);
static WATCHING: AtomicBool = AtomicBool::new(false);
/// The engine was stopped on purpose, so its silence is no hiccup.
static STOPPED: AtomicBool = AtomicBool::new(false);

/// Browser mode is a file in the engine's data folder, so it survives restarts.
fn browser_mode(app: &AppHandle) -> bool {
    data_dir(app).is_ok_and(|d| d.join("browser-on").exists())
}

/// Phone access: the engine's web page, open to the home network (devices still pair with a code).
fn phone_mode(app: &AppHandle) -> bool {
    data_dir(app).is_ok_and(|d| d.join("phone-on").exists())
}

/// The engine stays up while something outside Portik may add downloads.
fn serving(app: &AppHandle) -> bool {
    browser_mode(app) || phone_mode(app)
}

/// The engine's web page: off, or for this computer. It never listens on the network itself (phones come through `bridge`).
fn remote_env(app: &AppHandle) -> [(&'static str, &'static str); 2] {
    [("MDM_REMOTE", if serving(app) { "on" } else { "off" }), ("MDM_REMOTE_LISTEN", "127.0.0.1")]
}

const WEB_PORT: u16 = 8463;
/// Where the bridge listens, while it does.
static BRIDGE: Mutex<Option<std::net::SocketAddr>> = Mutex::new(None);
/// Addresses with a listener still open: one whose address went away stays until its next connection.
static LISTENING: Mutex<Vec<std::net::SocketAddr>> = Mutex::new(Vec::new());
const MAX_PHONE_CONNECTIONS: usize = 64;
/// A connection with nothing sent either way for this long is closed.
const PHONE_IDLE: Duration = Duration::from_secs(5 * 60);

/// `std::io::copy` that gives up when nothing moved in either direction (`moved` is shared by both) for `idle`.
fn copy_until_idle(from: &mut std::net::TcpStream, to: &mut std::net::TcpStream, moved: &Mutex<std::time::Instant>, idle: Duration) {
    use std::io::{ErrorKind, Read, Write};
    let mut buf = [0u8; 16 * 1024];
    loop {
        match from.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => {
                if to.write_all(&buf[..n]).is_err() {
                    break;
                }
                if let Ok(mut m) = moved.lock() {
                    *m = std::time::Instant::now();
                }
            }
            Err(e) if e.kind() == ErrorKind::Interrupted => {}
            Err(e) if matches!(e.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock) && moved.lock().is_ok_and(|m| m.elapsed() < idle) => {}
            Err(_) => break,
        }
    }
    let _ = to.shutdown(std::net::Shutdown::Write);
}

/// This computer's address on the home network (never a public one).
pub fn lan_ip() -> Option<std::net::Ipv4Addr> {
    let socket = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("192.0.2.1:9").ok()?; // nothing is sent: it only picks the outgoing adapter
    match socket.local_addr().ok()?.ip() {
        std::net::IpAddr::V4(ip) if ip.is_private() => Some(ip),
        _ => None,
    }
}

/// Passes each connection to the home network address on to the engine's page, byte for byte (its TLS and pairing stay).
/// The engine itself can only listen on one of the two, and the browser extension needs this computer's.
fn bridge(listener: std::net::TcpListener, target: std::net::SocketAddr, on: impl Fn(std::net::SocketAddr) -> bool + Send + 'static) {
    std::thread::spawn(move || {
        let Ok(here) = listener.local_addr() else { return };
        let open = std::sync::Arc::new(()); // held by the two threads of every connection
        // A listener that fails is left; the scheduler opens it again.
        while let Ok((client, _)) = listener.accept() {
            if !on(here) {
                break;
            }
            if std::sync::Arc::strong_count(&open) > MAX_PHONE_CONNECTIONS * 2 {
                continue;
            }
            let Ok(server) = std::net::TcpStream::connect(target) else { continue };
            for s in [&client, &server] {
                let _ = s.set_read_timeout(Some(PHONE_IDLE));
                let _ = s.set_write_timeout(Some(PHONE_IDLE));
            }
            let moved = std::sync::Arc::new(Mutex::new(std::time::Instant::now()));
            for (from, to) in [(client.try_clone(), server.try_clone()), (server.try_clone(), client.try_clone())] {
                let (Ok(mut from), Ok(mut to)) = (from, to) else { continue };
                let (open, moved) = (open.clone(), moved.clone());
                std::thread::spawn(move || {
                    let _open = open;
                    copy_until_idle(&mut from, &mut to, &moved, PHONE_IDLE);
                });
            }
        }
        drop(listener);
        if let Ok(mut l) = LISTENING.lock() {
            l.retain(|a| *a != here);
        }
    });
}

/// Opens or closes the bridge to match the switch; gives the address a phone should open.
fn sync_bridge(app: &AppHandle) -> Result<Option<String>, String> {
    let mut current = BRIDGE.lock().map_err(|e| e.to_string())?;
    let want = if phone_mode(app) { Some(std::net::SocketAddr::from((lan_ip().ok_or("Ev ağı bağlantısı bulunamadı")?, WEB_PORT))) } else { None };
    let listening = |a: &std::net::SocketAddr| LISTENING.lock().is_ok_and(|l| l.contains(a));
    if *current != want || want.is_some_and(|a| !listening(&a)) {
        // The old listener leaves on its next connection, so give it one.
        if let Some(old) = current.take() {
            let _ = std::net::TcpStream::connect_timeout(&old, Duration::from_millis(500));
        }
        if let Some(addr) = want {
            if listening(&addr) {
                *current = Some(addr); // back on a network it was on before: that listener serves again
                return Ok(Some(format!("https://{addr}/")));
            }
            let listener = std::net::TcpListener::bind(addr).map_err(|e| format!("Ağ kapısı açılamadı: {e}"))?;
            *current = Some(addr);
            if let Ok(mut l) = LISTENING.lock() {
                l.push(addr);
            }
            bridge(listener, std::net::SocketAddr::from(([127, 0, 0, 1], WEB_PORT)), |here| BRIDGE.lock().is_ok_and(|b| *b == Some(here)));
        }
    }
    Ok(want.map(|a| format!("https://{a}/")))
}

const NO_ENGINE: &str = "İndirme motoru kurulu değil";

/// The engine lives in an `mdm` folder next to Portik (scripts/get-engine.ps1 puts it there for a release).
fn engine_exe() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?.parent()?.join("mdm").join("misterdownloadmanager.exe");
    exe.is_file().then_some(exe)
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("mdm");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Kept in a file, so a Portik that restarted can still talk to the engine it left running.
fn secret(app: &AppHandle) -> Result<String, String> {
    let file = data_dir(app)?.join("portik-secret");
    if let Some(s) = std::fs::read_to_string(&file).ok().filter(|s| s.len() == 32) {
        return Ok(s);
    }
    let mut bytes = [0u8; 16];
    use windows::Win32::Security::Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG};
    unsafe { BCryptGenRandom(None, &mut bytes, BCRYPT_USE_SYSTEM_PREFERRED_RNG) }.ok().map_err(|e| e.to_string())?;
    let s: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    std::fs::write(&file, &s).map_err(|e| e.to_string())?;
    Ok(s)
}

fn call(secret: &str, method: &str, params: Vec<Value>) -> Result<Value, String> {
    let mut all = vec![json!(format!("token:{secret}"))];
    all.extend(params);
    let body = json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": all }).to_string();
    let client = reqwest::blocking::Client::builder().no_proxy().timeout(Duration::from_secs(5)).build().map_err(|e| e.to_string())?;
    let bytes = client.post(format!("http://127.0.0.1:{PORT}/jsonrpc")).body(body).send().and_then(|r| r.bytes()).map_err(|e| e.to_string())?;
    let mut reply: Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    match reply["error"]["message"].as_str() {
        Some(e) => Err(e.to_string()),
        None => Ok(reply["result"].take()),
    }
}

/// Starts the engine unless it already answers, and returns the secret to talk to it with.
fn ensure(app: &AppHandle) -> Result<String, String> {
    let secret = secret(app)?;
    let mut engine = ENGINE.lock().map_err(|e| e.to_string())?;
    if call(&secret, "aria2.getVersion", vec![]).is_err() {
        let exe = engine_exe().ok_or(NO_ENGINE)?;
        let downloads = crate::dock_extras::downloads_dir().ok_or("İndirilenler klasörü bulunamadı")?;
        let child = Command::new(exe)
            .arg("--headless").arg("--data").arg(data_dir(app)?).arg("--downloads").arg(downloads)
            .envs(remote_env(app))
            .env("MDM_ARIA2", "on")
            .env("MDM_ARIA2_PORT", PORT.to_string())
            .env("MDM_ARIA2_SECRET", &secret)
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
            .creation_flags(NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
        *engine = Some(child);
        let up = (0..40).any(|_| {
            std::thread::sleep(Duration::from_millis(250));
            call(&secret, "aria2.getVersion", vec![]).is_ok()
        });
        if !up {
            return Err("İndirme motoru açılmadı".into());
        }
        apply_limits(app, &secret);
    }
    STOPPED.store(false, Ordering::SeqCst);
    drop(engine);
    watch(app.clone(), secret.clone());
    Ok(secret)
}

/// The queue: how many downloads run at once, the scheduler (start and stop times), and what to do when it is all done.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(default)]
pub struct Queue {
    concurrent: u32,
    enabled: bool,
    start: String,
    stop: String,
    after: String,
    /// Wake the computer from sleep at the start time.
    wake: bool,
}
impl Default for Queue {
    fn default() -> Self {
        Queue { concurrent: 4, enabled: false, start: "03:00".into(), stop: String::new(), after: "none".into(), wake: false }
    }
}

fn queue(app: &AppHandle) -> Queue {
    data_dir(app).ok().and_then(|d| std::fs::read(d.join("queue.json")).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

/// "HH:MM" as minutes into the day.
fn minutes(hhmm: &str) -> Option<u32> {
    let (h, m) = hhmm.split_once(':')?;
    let (h, m): (u32, u32) = (h.parse().ok()?, m.parse().ok()?);
    (h < 24 && m < 60).then_some(h * 60 + m)
}

/// Is `now` inside the window from `start` to `stop`? It may cross midnight. Without a stop time it lasts 8 hours.
fn in_window(start: u32, stop: Option<u32>, now: u32) -> bool {
    let stop = stop.unwrap_or((start + 480) % 1440);
    match stop {
        s if s == start => true,
        s if start < s => (start..s).contains(&now),
        s => now >= start || now < s,
    }
}

/// Downloads added while the scheduler says "not now" wait paused until its start time.
fn waiting_for_start(app: &AppHandle) -> bool {
    let q = queue(app);
    let Some(start) = minutes(&q.start).filter(|_| q.enabled) else { return false };
    let now = chrono::Local::now().format("%H:%M").to_string();
    !in_window(start, minutes(&q.stop), minutes(&now).unwrap_or(0))
}

/// A Windows scheduled task that wakes the computer at the start time (it runs nothing: the awake Portik does the rest).
/// It exists only while the scheduler is on and "wake" is ticked.
fn sync_wake(app: &AppHandle) {
    let q = queue(app);
    let task = "Portik Wake";
    let start = minutes(&q.start).filter(|_| q.enabled && q.wake);
    let Some(start) = start else {
        let _ = Command::new("schtasks").args(["/Delete", "/TN", task, "/F"]).creation_flags(NO_WINDOW).output();
        return;
    };
    let Ok(dir) = data_dir(app) else { return };
    let when = chrono::Local::now().format("%Y-%m-%d").to_string() + &format!("T{:02}:{:02}:00", start / 60, start % 60);
    let user = std::env::var("USERDOMAIN").unwrap_or_default() + "\\" + &std::env::var("USERNAME").unwrap_or_default();
    let xml = format!(r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers><CalendarTrigger><StartBoundary>{when}</StartBoundary><Enabled>true</Enabled><ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>{user}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>false</StartWhenAvailable><WakeToRun>true</WakeToRun><ExecutionTimeLimit>PT1M</ExecutionTimeLimit><Enabled>true</Enabled></Settings>
  <Actions Context="Author"><Exec><Command>cmd.exe</Command><Arguments>/c exit 0</Arguments></Exec></Actions>
</Task>"#);
    let file = dir.join("wake.xml");
    let mut bytes = vec![0xFF, 0xFE];
    bytes.extend(xml.encode_utf16().flat_map(|u| u.to_le_bytes()));
    if std::fs::write(&file, bytes).is_ok() {
        let _ = Command::new("schtasks").args(["/Create", "/TN", task, "/XML"]).arg(&file).arg("/F").creation_flags(NO_WINDOW).output();
        let _ = std::fs::remove_file(file);
    }
}

/// What to do when the queue has finished, with a minute to change one's mind.
/// Paused downloads the scheduler lets go one by one as the number running at once allows.
static HELD: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// Changes the held list (the order they will start in) and keeps it in a file, so a restart does not forget it.
fn held_edit<T>(app: &AppHandle, f: impl FnOnce(&mut Vec<String>) -> T) -> Option<T> {
    let mut held = HELD.lock().ok()?;
    let out = f(&mut held);
    if let Ok(dir) = data_dir(app) {
        let _ = std::fs::write(dir.join("held.json"), json!(*held).to_string());
    }
    Some(out)
}

fn held_load(app: &AppHandle) {
    let list: Vec<String> = data_dir(app).ok().and_then(|d| std::fs::read(d.join("held.json")).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    if let Ok(mut h) = HELD.lock() {
        *h = list;
    }
}

/// Lets held downloads go, in their order, while fewer than the allowed number run and the scheduler's window is open.
fn release_held(app: &AppHandle, secret: &str, active: usize) {
    if HELD.lock().map_or(true, |h| h.is_empty()) || waiting_for_start(app) {
        return;
    }
    let room = (queue(app).concurrent.clamp(1, 16) as usize).saturating_sub(active + videos_running());
    for _ in 0..room {
        let Some(gid) = held_edit(app, |h| if h.is_empty() { None } else { Some(h.remove(0)) }).flatten() else { break };
        known(&gid);
        let _ = call(secret, "aria2.unpause", vec![json!(gid)]);
    }
}
static AFTER: Mutex<Option<(std::time::Instant, &'static str)>> = Mutex::new(None);

fn after_done(app: &AppHandle, what: &str) {
    let kind = if what == "shutdown" { "shutdown" } else { "sleep" };
    let when = std::time::Instant::now() + Duration::from_secs(60);
    if AFTER.lock().map(|mut a| { let fresh = a.is_none(); *a = Some((when, kind)); fresh }).unwrap_or(false) {
        toast(app, "İndirmeler bitti", if kind == "shutdown" { "Bilgisayar 60 saniye içinde kapanacak" } else { "Bilgisayar 60 saniye içinde uykuya geçecek" });
        show(app);
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_secs(1));
            let Ok(a) = AFTER.lock() else { return };
            match *a {
                None => return,
                Some((at, k)) if std::time::Instant::now() >= at => {
                    drop(a);
                    if let Ok(mut a) = AFTER.lock() {
                        *a = None;
                    }
                    let _ = if k == "shutdown" { Command::new("shutdown").args(["/s", "/t", "0"]).creation_flags(NO_WINDOW).status() } else { Command::new("rundll32.exe").args(["powrprof.dll,SetSuspendState", "0,1,0"]).creation_flags(NO_WINDOW).status() };
                    return;
                }
                _ => {}
            }
        });
    }
}

fn after_entry() -> Vec<Value> {
    match AFTER.lock().ok().and_then(|a| *a) {
        Some((at, kind)) => vec![json!({ "gid": "after", "status": "after", "totalLength": at.saturating_duration_since(std::time::Instant::now()).as_secs().to_string(), "completedLength": "0", "downloadSpeed": "0", "files": [{ "path": kind, "uris": [] }] })],
        None => vec![],
    }
}

/// Every 15 seconds: the scheduler's start and stop, and the "when done" action. Works without the engine running.
fn scheduler(app: AppHandle) {
    std::thread::spawn(move || {
        let mut inside: Option<bool> = None;
        let mut busy_since: Option<u64> = None; // finished downloads counted when work began
        loop {
            std::thread::sleep(Duration::from_secs(15));
            // The network may come up after Portik, or give this computer another address.
            if phone_mode(&app) {
                let _ = sync_bridge(&app);
            }
            start_timed(&app);
            let q = queue(&app);
            let Ok(secret) = secret(&app) else { continue };
            if q.enabled {
                if let Some(start) = minutes(&q.start) {
                    let now = chrono::Local::now().format("%H:%M").to_string();
                    let inw = in_window(start, minutes(&q.stop), minutes(&now).unwrap_or(0));
                    if inside != Some(inw) {
                        let first = inside.is_none();
                        inside = Some(inw);
                        // A Portik that just started does not resume what the person paused by hand.
                        if inw {
                            hold_videos(false);
                            if !first && ensure(&app).is_ok() {
                                let paused = call(&secret, "aria2.tellWaiting", vec![json!(0), json!(200), json!(["gid", "status"])]).ok();
                                if let Some(list) = paused {
                                    held_edit(&app, |held| {
                                        for d in list.as_array().into_iter().flatten().filter(|d| d["status"] == "paused") {
                                            let gid = d["gid"].as_str().unwrap_or("").to_string();
                                            if !held.contains(&gid) && !is_timed(&gid) {
                                                held.push(gid);
                                            }
                                        }
                                    });
                                }
                            }
                        } else if !first {
                            hold_videos(true);
                            let _ = call(&secret, "aria2.pauseAll", vec![]);
                            toast(&app, "Zamanlayıcı", "Kuyruk durduruldu");
                        }
                    }
                }
            } else {
                inside = None;
            }
            // "When done": work began (something running) and more downloads have finished since, with nothing left running or waiting.
            let stat = call(&secret, "aria2.getGlobalStat", vec![]).unwrap_or_default();
            let videos = JOBS.lock().map_or(0, |j| j.iter().filter(|x| x.spec.is_some() && matches!(x.state, "active" | "waiting")).count()) as u64;
            let (active, waiting, finished) = (number(&stat["numActive"]) + videos, number(&stat["numWaiting"]), number(&stat["numStoppedTotal"]) + VIDEOS_DONE.load(Ordering::SeqCst) as u64);
            if active > 0 && busy_since.is_none() {
                busy_since = Some(finished);
            }
            if active == 0 && waiting == 0 {
                if let (Some(before), true) = (busy_since, q.after != "none") {
                    if finished > before {
                        after_done(&app, &q.after);
                    }
                }
                busy_since = None;
            }
        }
    });
}

#[tauri::command]
pub fn downloads_queue(app: AppHandle) -> Queue {
    queue(&app)
}

#[tauri::command]
pub async fn downloads_queue_set(app: AppHandle, queue: Queue) -> Result<(), String> {
    blocking(move || {
        let q = Queue { concurrent: queue.concurrent.clamp(1, 16), after: if ["sleep", "shutdown"].contains(&queue.after.as_str()) { queue.after } else { "none".into() }, ..queue };
        std::fs::write(data_dir(&app)?.join("queue.json"), serde_json::to_vec(&q).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        sync_wake(&app);
        if let Ok(secret) = secret(&app) {
            if call(&secret, "aria2.getVersion", vec![]).is_ok() {
                apply_limits(&app, &secret);
            }
        }
        Ok(())
    })
    .await
}

/// Starts or stops the whole queue by hand.
#[tauri::command]
pub async fn downloads_queue_run(app: AppHandle, on: bool) -> Result<(), String> {
    blocking(move || {
        let secret = ensure(&app)?;
        if on {
            let waiting = call(&secret, "aria2.tellWaiting", vec![json!(0), json!(200), json!(["gid"])]).ok();
            waiting.iter().filter_map(Value::as_array).flatten().filter_map(|d| d["gid"].as_str()).for_each(known);
        }
        call(&secret, if on { "aria2.unpauseAll" } else { "aria2.pauseAll" }, vec![]).map(|_| ())
    })
    .await
}

/// Moves a held download earlier (-1) or later (+1) in the order they start, or to the front (-100).
#[tauri::command]
pub fn downloads_move(app: AppHandle, gid: String, delta: i32) {
    held_edit(&app, |h| {
        if let Some(i) = h.iter().position(|g| *g == gid) {
            let to = if delta <= -100 { 0 } else { (i as i32 + delta).clamp(0, h.len() as i32 - 1) as usize };
            let g = h.remove(i);
            h.insert(to, g);
        }
    });
}

#[tauri::command]
pub fn downloads_after_cancel() {
    if let Ok(mut a) = AFTER.lock() {
        *a = None;
    }
}

/// Connections per download and the speed limit for all of them, kept in a file and given to the engine each time it starts.
fn limits(app: &AppHandle) -> (u32, u32) {
    let v: Value = data_dir(app).ok().and_then(|d| std::fs::read(d.join("limits.json")).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null);
    (v["split"].as_u64().unwrap_or(8).clamp(1, 16) as u32, v["limit_kb"].as_u64().unwrap_or(0) as u32)
}

fn apply_limits(app: &AppHandle, secret: &str) {
    // The engine takes the speed limit globally; the number of parts is given to each download as it is added.
    let kb = limits(app).1;
    let concurrent = queue(app).concurrent.clamp(1, 16);
    let _ = call(secret, "aria2.changeGlobalOption", vec![json!({ "max-overall-download-limit": (kb as u64 * 1024).to_string(), "max-concurrent-downloads": concurrent.to_string() })]);
}

#[tauri::command]
pub fn downloads_settings(app: AppHandle) -> Value {
    let (split, limit_kb) = limits(&app);
    json!({ "split": split, "limitKb": limit_kb })
}

#[tauri::command]
pub async fn downloads_settings_set(app: AppHandle, split: u32, limit_kb: u32) -> Result<(), String> {
    blocking(move || {
        let body = json!({ "split": split.clamp(1, 16), "limit_kb": limit_kb });
        std::fs::write(data_dir(&app)?.join("limits.json"), body.to_string()).map_err(|e| e.to_string())?;
        apply_limits(&app, &ensure(&app)?);
        Ok(())
    })
    .await
}

/// One download's speed limit (KB/s, 0 for none), at once.
#[tauri::command]
pub async fn downloads_limit(app: AppHandle, gid: String, limit_kb: u32) -> Result<(), String> {
    blocking(move || {
        call(&ensure(&app)?, "aria2.changeOption", vec![json!(gid), json!({ "max-download-limit": (limit_kb as u64 * 1024).to_string() })]).map(|_| ())
    })
    .await
}

/// Binary search in the country table: 6 bytes a range (first IPv4 address, two-letter code), sorted. Read from disk each
/// time, so it costs no memory. Data: IP Geolocation by DB-IP (https://db-ip.com), CC BY 4.0.
fn country_in(table: &mut (impl std::io::Read + std::io::Seek), ip: std::net::Ipv4Addr) -> Option<String> {
    use std::io::SeekFrom;
    let want = u32::from(ip);
    let (mut lo, mut hi) = (0u64, table.seek(SeekFrom::End(0)).ok()? / 6);
    let mut found = None;
    let mut row = [0u8; 6];
    while lo < hi {
        let mid = (lo + hi) / 2;
        table.seek(SeekFrom::Start(mid * 6)).ok()?;
        table.read_exact(&mut row).ok()?;
        if u32::from_be_bytes([row[0], row[1], row[2], row[3]]) <= want {
            found = Some([row[4], row[5]]);
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    found.filter(|c| c != b"ZZ").and_then(|c| String::from_utf8(c.to_vec()).ok())
}

fn country(app: &AppHandle, ip: std::net::IpAddr) -> Option<String> {
    let std::net::IpAddr::V4(ip) = ip else { return None };
    country_in(&mut std::fs::File::open(data_dir(app).ok()?.join("countries.bin")).ok()?, ip)
}

/// How long a connection to the server takes, in milliseconds (a round trip's worth), and the country it is in.
#[tauri::command]
pub async fn downloads_ping(app: AppHandle, url: String) -> Option<Value> {
    blocking(move || {
        use std::net::ToSocketAddrs;
        let rest = url.split("://").nth(1).ok_or("")?;
        let host = rest.split(['/', '?']).next().unwrap_or("");
        let addr = if host.contains(':') { host.to_string() } else { format!("{host}:{}", if url.starts_with("https") { 443 } else { 80 }) };
        let all: Vec<_> = addr.to_socket_addrs().map_err(|e| e.to_string())?.collect();
        let ip = *all.iter().find(|a| a.is_ipv4()).or_else(|| all.first()).ok_or("")?;
        let start = std::time::Instant::now();
        std::net::TcpStream::connect_timeout(&ip, Duration::from_secs(3)).map_err(|e| e.to_string())?;
        Ok(json!({ "ms": start.elapsed().as_millis() as u64, "cc": country(&app, ip.ip()) }))
    })
    .await
    .ok()
}

/// Gives a download that has not finished another name: its file gets it once it is complete.
#[tauri::command]
pub async fn downloads_rename(app: AppHandle, gid: String, name: String) -> Result<(), String> {
    blocking(move || {
        let name = name.trim().to_string();
        if name.is_empty() || name.len() > 200 || name.chars().any(|c| "\\/:*?\"<>|".contains(c) || c.is_control()) {
            return Err("Geçersiz dosya adı".into());
        }
        ensure(&app)?;
        if let Ok(mut r) = RENAMES.lock() {
            r.retain(|(g, _)| *g != gid);
            r.push((gid, name));
        }
        Ok(())
    })
    .await
}

/// A download's details: status, connections and servers, and its own speed limit.
#[tauri::command]
pub async fn downloads_details(app: AppHandle, gid: String) -> Result<Value, String> {
    blocking(move || {
        if let Some(id) = gid.strip_prefix("video-").and_then(|i| i.parse::<u32>().ok()) {
            let j = JOBS.lock().map_err(|e| e.to_string())?;
            let x = j.iter().find(|x| x.id == id).ok_or("Video bitti")?;
            // Video and sound come as separate streams, each with its own connections and state file in the scratch folder.
            let mut streams = Vec::new();
            for f in data_dir(&app).ok().and_then(|d| std::fs::read_dir(d.join("video").join(id.to_string())).ok()).into_iter().flatten().flatten() {
                let path = f.path();
                if path.to_string_lossy().ends_with(".mdm.json") {
                    if let Some(v) = std::fs::read(&path).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()) {
                        streams.push(json!({ "size": v["size"], "list": v["segments"] }));
                    }
                }
            }
            return Ok(json!({ "video": true, "url": x.url, "label": x.label, "streams": streams }));
        }
        let secret = ensure(&app)?;
        let status = call(&secret, "aria2.tellStatus", vec![json!(gid), json!(["status", "connections", "dir", "errorMessage", "numPieces", "pieceLength", "files", "infoHash", "numSeeders"])])?;
        let servers = call(&secret, "aria2.getServers", vec![json!(gid)]).unwrap_or(json!([]));
        let option = call(&secret, "aria2.getOption", vec![json!(gid)]).unwrap_or(json!({}));
        // The engine writes where each connection started, got to and ends beside the file while it downloads.
        let segments = status["files"][0]["path"].as_str()
            .and_then(|p| std::fs::read(format!("{p}.mdm.json")).ok())
            .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
            .map(|v| json!({ "size": v["size"], "list": v["segments"] }))
            .unwrap_or(Value::Null);
        // A torrent has peers instead of servers: where each is, how fast it sends and how much of the torrent it has.
        let pieces = status["numPieces"].as_str().and_then(|n| n.parse::<f64>().ok()).unwrap_or(0.0);
        let peers = if status["infoHash"].is_string() {
            let mut list: Vec<Value> = call(&secret, "aria2.getPeers", vec![json!(gid)]).ok().and_then(|p| p.as_array().cloned()).unwrap_or_default().iter().map(|p| {
                let have: u32 = p["bitfield"].as_str().unwrap_or("").chars().filter_map(|c| c.to_digit(16)).map(|d| d.count_ones()).sum();
                json!({ "ip": p["ip"], "cc": p["ip"].as_str().and_then(|i| i.parse().ok()).and_then(|i| country(&app, i)), "down": number(&p["downloadSpeed"]), "up": number(&p["uploadSpeed"]), "pct": if pieces > 0.0 { (have as f64 * 100.0 / pieces).min(100.0) } else { 0.0 }, "seeder": p["seeder"] == "true" })
            }).collect();
            list.sort_by_key(|p| std::cmp::Reverse(p["down"].as_u64().unwrap_or(0)));
            list.truncate(40);
            list
        } else {
            vec![]
        };
        Ok(json!({ "status": status, "servers": servers, "option": option, "segments": segments, "peers": peers }))
    })
    .await
}

/// Asks the engine to save and leave; ends it if it doesn't.
fn stop(app: &AppHandle) {
    let Ok(mut engine) = ENGINE.lock() else { return };
    STOPPED.store(true, Ordering::SeqCst);
    if let (Some(exe), Ok(dir)) = (engine_exe(), data_dir(app)) {
        let _ = Command::new(exe).arg("/exit").env("MDM_DATA_DIR", dir).creation_flags(NO_WINDOW).status();
    }
    if let Some(mut child) = engine.take() {
        for _ in 0..20 {
            if matches!(child.try_wait(), Ok(Some(_))) {
                return;
            }
            std::thread::sleep(Duration::from_millis(250));
        }
        let _ = child.kill();
        let _ = child.wait();
    }
}

/// Video pages (YouTube, Vimeo) are not files: the engine would save the page's HTML. They go to yt-dlp instead.
fn is_video_page(url: &str) -> bool {
    let u = url.to_ascii_lowercase();
    let rest = u.split("://").nth(1).unwrap_or("");
    let rest = rest.strip_prefix("www.").or_else(|| rest.strip_prefix("m.")).unwrap_or(rest);
    rest.starts_with("youtu.be/") || rest.starts_with("youtube.com/watch") || rest.starts_with("youtube.com/shorts/") || rest.starts_with("youtube.com/playlist") || rest.starts_with("vimeo.com/")
}

/// The engine as its own command line, on Portik's data. (Its separate command-line program only starts this, and
/// antivirus programs may block that one, so it isn't shipped.)
fn cli(app: &AppHandle) -> Option<Command> {
    let mut cmd = Command::new(engine_exe()?);
    cmd.arg("--cli").env("MDM_DATA_DIR", data_dir(app).ok()?).creation_flags(NO_WINDOW);
    Some(cmd)
}

/// Fetches one of the engine's helpers through the engine, which checks its signature.
fn install_helper(app: &AppHandle, command: &str) -> Result<(), String> {
    let out = cli(app).ok_or(NO_ENGINE)?.args(["--json", command]).output().map_err(|e| e.to_string())?;
    if out.status.success() {
        return Ok(());
    }
    let said = String::from_utf8_lossy(&out.stdout).lines().find_map(|l| serde_json::from_str::<Value>(l).ok()?["error"].as_str().map(String::from));
    Err(said.or_else(|| String::from_utf8_lossy(&out.stderr).lines().last().map(String::from)).unwrap_or_else(|| "Yardımcı araç kurulamadı".into()))
}

/// Videos need yt-dlp, which a new install doesn't have yet: it is fetched the first time a video is asked for.
fn need_ytdlp(app: &AppHandle) -> Result<(), String> {
    static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());
    let _turn = ONE_AT_A_TIME.lock();
    if data_dir(app)?.join("tools").join("yt-dlp").join("current.json").exists() {
        return Ok(());
    }
    install_helper(app, "install-ytdlp").map_err(|e| format!("Video aracı (yt-dlp) indirilemedi: {e}"))
}

/// A look-up came back complete, so yt-dlp has the JavaScript runtime it needs (or nothing asked for one yet).
static RUNTIME_SETTLED: AtomicBool = AtomicBool::new(false);

/// What yt-dlp says a page holds. YouTube lists its qualities only with a JavaScript runtime, so a missing one is fetched
/// and the page asked again. Without one the short list is still an answer.
fn look_up(app: &AppHandle, url: &str) -> Result<Value, String> {
    let look = || -> Result<Value, String> {
        let out = cli(app).ok_or(NO_ENGINE)?.args(["--json", "video-info"]).arg(url).output().map_err(|e| e.to_string())?;
        let text = String::from_utf8_lossy(&out.stdout);
        let line = text.lines().find(|l| l.trim_start().starts_with('{')).ok_or("Video bilgisi alınamadı")?;
        serde_json::from_str(line).map_err(|e| e.to_string())
    };
    let mut v = look()?;
    if v["needs_js_runtime"] == true && install_helper(app, "install-js-runtime").is_ok() {
        v = look()?;
    }
    if is_youtube(url) && v["needs_js_runtime"] == false {
        RUNTIME_SETTLED.store(true, Ordering::SeqCst);
    }
    Ok(v)
}

fn is_youtube(url: &str) -> bool {
    url.contains("youtube.com/") || url.contains("youtu.be/")
}

/// A playlist's videos and those left from before start without a look-up of their own, so the first one makes it.
fn need_runtime(app: &AppHandle, url: &str) {
    static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());
    if !is_youtube(url) {
        return;
    }
    let _turn = ONE_AT_A_TIME.lock();
    if !RUNTIME_SETTLED.load(Ordering::SeqCst) {
        let _ = look_up(app, url);
    }
}

fn toast(app: &AppHandle, title: &str, body: &str) {
    let _ = app.emit("notification-toast", json!({ "app": "İndirmeler", "title": title, "body": body, "icon": null, "aumid": "" }));
}

/// Downloads a video with yt-dlp (through the command-line tool) into a scratch folder, then moves the result to Downloads
/// in one piece, so the half-made streams never look like finished downloads.
fn video_get(app: AppHandle, spec: Spec) {
    if !spec.url.starts_with("http://") && !spec.url.starts_with("https://") {
        return;
    }
    let Some(mut cmd) = cli(&app) else { return toast(&app, "Video indirilemedi", NO_ENGINE) };
    let Spec { url, format, container, title, label, subs, chapters, folder, paused } = spec.clone();
    // The extension may hand over the same page more than once; one run per page at a time.
    let id = NEXT_JOB.fetch_add(1, Ordering::SeqCst);
    let state = if paused { "paused" } else { "waiting" };
    if !JOBS.lock().is_ok_and(|mut j| !j.iter().any(|x| x.url == url && unfinished(x.state)) && { j.push(Job { id, url: url.clone(), title: title.clone().unwrap_or_default(), label: label.clone().unwrap_or_default(), pid: 0, downloaded: 0, size: 0, speed: 0, state, path: String::new(), message: String::new(), spec: Some(spec), go: false }); true }) {
        return;
    }
    save_videos(&app);
    std::thread::spawn(move || {
        let finish = |app: &AppHandle, tmp: Option<&PathBuf>, failed: Option<&str>, saved: Option<&PathBuf>| {
            if let Some(why) = failed {
                toast(app, "Video indirilemedi", why);
            }
            if let Some(tmp) = tmp {
                let _ = std::fs::remove_dir_all(tmp);
            }
            if let Ok(mut j) = JOBS.lock() {
                match (failed, saved) {
                    (None, Some(path)) => j.iter_mut().filter(|x| x.id == id).for_each(|x| (x.state, x.path, x.speed) = ("complete", path.to_string_lossy().into_owned(), 0)),
                    (Some(why), _) => j.iter_mut().filter(|x| x.id == id).for_each(|x| (x.state, x.message, x.speed) = ("error", why.to_string(), 0)),
                    _ => j.retain(|x| x.id != id), // stopped on purpose
                }
            }
            if saved.is_some() && failed.is_none() {
                VIDEOS_DONE.fetch_add(1, Ordering::SeqCst);
            }
            save_videos(app);
        };
        let (Ok(data), Some(dest)) = (data_dir(&app), crate::dock_extras::downloads_dir().map(PathBuf::from)) else { return finish(&app, None, Some("Klasörler bulunamadı"), None) };
        // Its turn: the scheduler and "how many at once" hold for videos too.
        loop {
            match take_turn(&app, id) {
                None => return,
                Some(true) => break,
                Some(false) => std::thread::sleep(Duration::from_secs(1)),
            }
        }
        // A new name each run: a tool left over from before must not share the folder.
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis());
        let tmp = data.join("video").join(format!("{id}-{stamp}"));
        if std::fs::create_dir_all(&tmp).is_err() {
            return finish(&app, None, Some("Geçici klasör açılamadı"), None);
        }
        if let Err(e) = need_ytdlp(&app) {
            return finish(&app, Some(&tmp), Some(&e), None);
        }
        need_runtime(&app, &url);
        cmd.arg("--json").arg("video-get");
        match format.as_deref().filter(|f| !f.is_empty()) {
            Some(f) => cmd.args(["-f", f]),
            None => cmd.args(["-q", "1080"]),
        };
        if let Some(c) = container.as_deref().filter(|c| ["mp4", "mkv"].contains(c)) {
            cmd.args(["--container", c]);
        }
        // Subtitles: the chosen language codes, put inside the video. Chapters: one file each.
        if let Some(s) = subs.as_deref().filter(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_,.".contains(c))) {
            cmd.args(["--subs", s, "--auto-subs", "--embed-subs"]);
        }
        if chapters {
            cmd.arg("--split-chapters");
        }
        let parts = rule_for(&prefs(&app).rules, &url).map(|r| r.split).filter(|s| *s > 0).unwrap_or_else(|| limits(&app).0).clamp(1, 16);
        cmd.args(["--connections", &parts.to_string()]);
        let own = proxy_address(&prefs(&app).proxy);
        let limit = video_limit(&app, &url);
        // Kept until the tool is done.
        let paced = if limit > 0 { relay(limit, own.clone()) } else { None };
        if let Some(proxy) = paced.as_ref().map(|r| format!("127.0.0.1:{}", r.port)).or(own) {
            cmd.args(["--proxy", &format!("http://{proxy}")]);
        }
        let child = cmd.arg("-o").arg(&tmp).arg(&url).stdout(Stdio::piped()).stderr(Stdio::null()).spawn();
        let Ok(mut child) = child else { return finish(&app, Some(&tmp), Some("İndirme motoru açılmadı"), None) };
        if let Ok(mut j) = JOBS.lock() {
            for x in j.iter_mut().filter(|x| x.id == id) {
                x.pid = child.id();
                // Paused, or the scheduler closed, while it was starting.
                if x.state != "active" {
                    suspend_tree(x.pid, true);
                }
            }
        }
        if JOBS.lock().is_ok_and(|j| !j.iter().any(|x| x.id == id)) {
            let _ = child.kill();
        }
        let (mut saved, mut error) = (None::<PathBuf>, None::<String>);
        let mut told_full = false;
        for line in std::io::BufRead::lines(std::io::BufReader::new(child.stdout.take().expect("piped"))).map_while(Result::ok) {
            let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
            match v["event"].as_str() {
                Some("progress") => {
                    let need = v["size"].as_u64().unwrap_or(0).saturating_sub(v["downloaded"].as_u64().unwrap_or(0));
                    if !told_full && free_space(&dest).is_some_and(|free| need > free) {
                        told_full = true;
                        let _ = video_pause(&app, id, true);
                        toast(&app, "Diskte yer yok", "Video duraklatıldı");
                    }
                    if let Ok(mut j) = JOBS.lock() {
                        j.iter_mut().filter(|x| x.id == id).for_each(|x| {
                            (x.downloaded, x.size, x.speed) = (v["downloaded"].as_u64().unwrap_or(0), v["size"].as_u64().unwrap_or(0), v["speed"].as_u64().unwrap_or(0))
                        });
                    }
                }
                Some("done") => saved = v["path"].as_str().map(PathBuf::from),
                _ => {}
            }
            if let Some(e) = v["error"].as_str() {
                error = Some(e.to_string());
            }
        }
        let _ = child.wait();
        let Some(file) = saved.filter(|p| p.exists()) else {
            // A video taken off the list was stopped on purpose: no card for that.
            let stopped = JOBS.lock().is_ok_and(|j| !j.iter().any(|x| x.id == id));
            return finish(&app, Some(&tmp), if stopped { None } else { Some(error.as_deref().unwrap_or("Bilinmeyen hata")) }, None);
        };
        // Everything the tool left in the scratch folder is the result: the video, subtitle files, chapter files.
        let mut made: Vec<PathBuf> = Vec::new();
        let mut folders = vec![tmp.clone()];
        while let Some(f) = folders.pop() {
            for e in std::fs::read_dir(f).into_iter().flatten().flatten() {
                let p = e.path();
                let name = p.to_string_lossy();
                if p.is_dir() {
                    folders.push(p);
                } else if !name.contains(".mdm.") && !name.ends_with(".part") {
                    made.push(p);
                }
            }
        }
        let mut home = match folder.as_deref().and_then(folder_name) {
            Some(f) => dest.join(f),
            None => folder_for(&app, &dest, &file.to_string_lossy()),
        };
        if made.len() > 1 {
            home = home.join(file.file_stem().unwrap_or_default());
        }
        let _ = std::fs::create_dir_all(&home);
        let (mut moved, mut shown, mut bytes) = (true, None, 0);
        for f in made {
            let mut target = home.join(f.file_name().unwrap_or_default());
            for n in 1.. {
                if !target.exists() {
                    break;
                }
                let stem = f.file_stem().unwrap_or_default().to_string_lossy().into_owned();
                let ext = f.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
                target = home.join(format!("{stem} ({n}){ext}"));
            }
            bytes += std::fs::metadata(&f).map_or(0, |m| m.len());
            let ok = std::fs::rename(&f, &target).is_ok() || std::fs::copy(&f, &target).is_ok() || {
                let _ = std::fs::remove_file(&target); // half a copy; nothing was there before
                false
            };
            moved &= ok;
            if shown.is_none() || f == file {
                shown = Some(target);
            }
        }
        if moved {
            record_finished(&app, &format!("video-{id}-{bytes}"), bytes);
        }
        if !moved {
            let _ = std::fs::write(tmp.join("keep"), b""); // restore_videos leaves it alone
        }
        finish(&app, moved.then_some(&tmp), if moved { None } else { Some("Dosya İndirilenler klasörüne taşınamadı; Portik'in video klasöründe duruyor") }, shown.as_ref());
    });
}

/// The videos in progress, shaped like the engine's entries so the list shows them the same way.
fn video_entries() -> Vec<Value> {
    JOBS.lock().map(|j| j.iter().map(|x| {
        let name = if x.title.is_empty() { format!("Video · {}", x.url.split("://").last().unwrap_or(&x.url).replace('/', "›")) } else { x.title.clone() };
        let done = x.state == "complete";
        let (total, got) = if done { let n = std::fs::metadata(&x.path).map_or(0, |m| m.len()); (n, n) } else { (x.size, x.downloaded) };
        json!({ "gid": format!("video-{}", x.id), "video": true, "status": x.state, "errorMessage": x.message, "totalLength": total.to_string(), "completedLength": got.to_string(), "downloadSpeed": x.speed.to_string(), "files": [{ "path": if done { x.path.clone() } else { name }, "uris": [{ "uri": x.url }] }] })
    }).collect()).unwrap_or_default()
}

/// Asks which quality to download: the window opens with the page's choices.
fn ask_video(app: &AppHandle, url: String) {
    let known = JOBS.lock().is_ok_and(|j| j.iter().any(|x| x.url == url && unfinished(x.state)));
    let id = NEXT_JOB.fetch_add(1, Ordering::SeqCst);
    let added = ASKING.lock().is_ok_and(|mut a| !known && !a.iter().any(|(_, u)| *u == url) && { a.push((id, url)); true });
    if added {
        show(app);
    }
}

fn asking_entries() -> Vec<Value> {
    ASKING.lock().map(|a| a.iter().map(|(id, url)| json!({ "gid": format!("ask-{id}"), "status": if is_video_page(url) { "ask" } else { "found" }, "totalLength": "0", "completedLength": "0", "downloadSpeed": "0", "files": [{ "path": "", "uris": [{ "uri": url }] }] })).collect()).unwrap_or_default()
}

/// What a video page holds: its title and the choices (quality, codec, size, audio only, MP3...).
#[tauri::command]
pub async fn downloads_video_info(app: AppHandle, url: String) -> Result<Value, String> {
    blocking(move || {
        if !url.starts_with("http://") && !url.starts_with("https://") {
            return Err("Bu bir video adresi değil".into());
        }
        need_ytdlp(&app)?;
        let v = look_up(&app, &url)?;
        match v["error"].as_str() {
            Some(e) => Err(e.to_string()),
            None => Ok(v),
        }
    })
    .await
}

/// Starts the chosen quality (`format` is a selector from the page's choices; empty: best up to 1080p).
#[tauri::command]
pub fn downloads_video_start(app: AppHandle, url: String, format: Option<String>, container: Option<String>, title: Option<String>, label: Option<String>, subs: Option<String>, chapters: Option<bool>, folder: Option<String>) {
    // The page may have been waiting on the card for a quality.
    if let Ok(mut a) = ASKING.lock() {
        a.retain(|(_, u)| *u != url);
    }
    video_get(app, Spec { url, format, container, title, label, subs, chapters: chapters.unwrap_or(false), folder, paused: false });
}

#[tauri::command]
pub fn downloads_video_cancel(url: String) {
    if let Ok(mut a) = ASKING.lock() {
        a.retain(|(_, u)| *u != url);
    }
}

/// One video download as the person chose it.
#[derive(Clone, Default, serde::Serialize, serde::Deserialize)]
#[serde(default)]
pub struct Spec {
    url: String,
    format: Option<String>,
    container: Option<String>,
    title: Option<String>,
    label: Option<String>,
    subs: Option<String>,
    chapters: bool,
    /// Folder under Downloads (a playlist's).
    folder: Option<String>,
    paused: bool,
}
static VIDEOS_DONE: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

/// Not finished: waiting its turn, running or paused.
fn unfinished(state: &str) -> bool {
    matches!(state, "active" | "paused" | "waiting")
}

fn save_videos(app: &AppHandle) {
    let Ok(dir) = data_dir(app) else { return };
    let list: Vec<Spec> = JOBS.lock().map(|j| j.iter().filter(|x| unfinished(x.state)).filter_map(|x| x.spec.clone().map(|s| Spec { paused: x.state == "paused", ..s })).collect()).unwrap_or_default();
    let _ = std::fs::write(dir.join("videos.json"), serde_json::to_vec(&list).unwrap_or_default());
}

/// Videos left unfinished when Portik closed start over (their tool cannot pick a half file up).
fn restore_videos(app: &AppHandle) {
    let Ok(dir) = data_dir(app) else { return };
    let list: Vec<Spec> = std::fs::read(dir.join("videos.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    for e in std::fs::read_dir(dir.join("video")).into_iter().flatten().flatten() {
        if !e.path().join("keep").exists() {
            let _ = std::fs::remove_dir_all(e.path());
        }
    }
    for spec in list {
        video_get(app.clone(), spec);
    }
}

fn videos_running() -> usize {
    JOBS.lock().map_or(0, |j| j.iter().filter(|x| x.spec.is_some() && x.state == "active").count())
}

/// May this waiting video start? None when it was taken off the list.
fn take_turn(app: &AppHandle, id: u32) -> Option<bool> {
    // Only the one next in line asks further: a long playlist must not poll the engine once per video.
    {
        let jobs = JOBS.lock().ok()?;
        let job = jobs.iter().find(|x| x.id == id)?;
        let ahead = jobs.iter().any(|x| x.spec.is_some() && x.state == "waiting" && x.pid == 0 && x.id < id);
        if job.state == "paused" || (!job.go && ahead) {
            return Some(false);
        }
    }
    let engine = secret(app).ok().and_then(|s| call(&s, "aria2.tellActive", vec![json!(["seeder"])]).ok()).and_then(|a| a.as_array().map(|a| a.iter().filter(|d| d["seeder"] != "true").count())).unwrap_or(0);
    let closed = waiting_for_start(app);
    let places = queue(app).concurrent.clamp(1, 16) as usize;
    let mut jobs = JOBS.lock().ok()?;
    let running = jobs.iter().filter(|x| x.spec.is_some() && x.state == "active").count();
    let first = jobs.iter().filter(|x| x.spec.is_some() && x.state == "waiting" && x.pid == 0).map(|x| x.id).min();
    let job = jobs.iter_mut().find(|x| x.id == id)?;
    if job.state == "paused" || (!job.go && (closed || first != Some(id) || running + engine >= places)) {
        return Some(false);
    }
    job.state = "active";
    Some(true)
}

/// The scheduler's window closing or opening, for videos (the engine pauses its own).
fn hold_videos(hold: bool) {
    let Ok(mut jobs) = JOBS.lock() else { return };
    let (from, to) = if hold { ("active", "waiting") } else { ("waiting", "active") };
    for x in jobs.iter_mut().filter(|x| x.spec.is_some() && x.state == from && (hold || x.pid != 0)) {
        if x.pid != 0 {
            suspend_tree(x.pid, hold);
        }
        (x.state, x.speed) = (to, 0);
    }
}

/// The speed a video may have, in bytes a second (0 for none): the site's rule, and its share of the overall limit.
fn video_limit(app: &AppHandle, url: &str) -> u64 {
    let overall = limits(app).1 as u64 * 1024 / videos_running().max(1) as u64;
    let site = rule_for(&prefs(app).rules, url).map_or(0, |r| r.limit as u64 * 1_048_576);
    [overall, site].into_iter().filter(|l| *l > 0).min().unwrap_or(0)
}

/// A playlist's name as a folder name.
fn folder_name(name: &str) -> Option<String> {
    let clean: String = name.chars().filter(|c| !c.is_control() && !r#"\/:*?"<>|"#.contains(*c)).take(80).collect();
    let clean = clean.trim().trim_matches('.').trim();
    (!clean.is_empty()).then(|| clean.to_string())
}

/// The videos in a playlist or channel (the first 200).
#[tauri::command]
pub async fn downloads_playlist(app: AppHandle, url: String) -> Result<Value, String> {
    blocking(move || {
        if !url.starts_with("http") {
            return Err("Oynatma listesi adresi gerekli".into());
        }
        need_ytdlp(&app)?;
        let out = cli(&app).ok_or(NO_ENGINE)?.args(["--json", "playlist-info", "--count", "200"]).arg(&url).output().map_err(|e| e.to_string())?;
        let lines: Vec<Value> = String::from_utf8_lossy(&out.stdout).lines().filter_map(|l| serde_json::from_str(l).ok()).collect();
        let entries: Vec<&Value> = lines.iter().filter(|v| v["url"].is_string() && v["unavailable"] != true).collect();
        if entries.is_empty() {
            return Err(lines.iter().find_map(|v| v["error"].as_str()).unwrap_or("Listede video bulunamadı").to_string());
        }
        let title = lines.iter().find(|v| v["listed"].is_number()).and_then(|v| v["title"].as_str()).unwrap_or("Oynatma listesi");
        Ok(json!({ "title": title, "entries": entries }))
    })
    .await
}

/// Downloads that did not come through our window (phone, extension).
static OUTSIDE: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// Gives one of those the site's rule now, and remembers to sort its file when it is done.
fn adopt(app: &AppHandle, secret: &str, gid: &str, url: &str) {
    OUTSIDE.lock().map(|mut o| o.push(gid.to_string())).ok();
    let rules = prefs(app).rules;
    let Some(rule) = rule_for(&rules, url) else { return };
    let mut options = json!({});
    if rule.limit > 0 {
        options["max-download-limit"] = json!((rule.limit as u64 * 1_048_576).to_string());
    }
    if rule.split > 0 {
        options["split"] = json!(rule.split.min(16).to_string()); // the engine uses this from its next start
    }
    let _ = call(secret, "aria2.changeOption", vec![json!(gid), options]);
}

/// The engine cannot change an added download's folder, so the finished file is moved.
/// ponytail: the list forgets the new place at the next start, as with renames.
fn sort_outside(app: &AppHandle, secret: &str) {
    let wanted = OUTSIDE.lock().map(|o| o.clone()).unwrap_or_default();
    if wanted.is_empty() || !prefs(app).categories {
        return;
    }
    let Some(downloads) = crate::dock_extras::downloads_dir().map(PathBuf::from) else { return };
    let Ok(list) = call(secret, "aria2.tellStopped", vec![json!(0), json!(50), json!(["gid", "status", "files", "bittorrent"])]) else { return };
    for d in list.as_array().into_iter().flatten() {
        let gid = d["gid"].as_str().unwrap_or("");
        // A rename still to come goes first.
        if !wanted.iter().any(|g| g == gid) || RENAMES.lock().is_ok_and(|r| r.iter().any(|(g, _)| g == gid)) {
            continue;
        }
        let renamed = RENAMED.lock().ok().and_then(|r| r.iter().find(|(g, _)| g == gid).map(|(_, p)| p.clone()));
        let Some(old) = renamed.or_else(|| d["files"][0]["path"].as_str().map(str::to_string)).map(PathBuf::from) else { continue };
        if d["status"] != "complete" || !old.is_file() {
            continue;
        }
        OUTSIDE.lock().map(|mut o| o.retain(|g| g != gid)).ok();
        let Some(name) = old.file_name().map(|n| n.to_owned()) else { continue };
        let folder = folder_for(app, &downloads, &name.to_string_lossy());
        // Only what landed loose in Downloads, and never over another file.
        let loose = old.parent().is_some_and(|p| p.components().eq(downloads.components()));
        let target = folder.join(&name);
        if d["bittorrent"].is_object() || !loose || folder == downloads || target.exists() || std::fs::create_dir_all(&folder).is_err() {
            continue;
        }
        if std::fs::rename(&old, &target).is_ok() {
            RENAMED.lock().map(|mut r| {
                r.retain(|(g, _)| g != gid);
                r.push((gid.to_string(), target.to_string_lossy().replace('\\', "/")));
            }).ok();
        }
    }
}

/// Freezes or thaws a process and everything it started. Ending the tool would start the video over; this keeps its place.
/// ponytail: kept only while Portik runs, like the video job itself.
fn suspend_tree(root: u32, on: bool) {
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_SUSPEND_RESUME};
    #[link(name = "ntdll")]
    extern "system" {
        fn NtSuspendProcess(process: HANDLE) -> i32;
        fn NtResumeProcess(process: HANDLE) -> i32;
    }
    let mut all = Vec::new(); // (pid, parent)
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(snapshot, &mut e).is_ok();
        while more {
            all.push((e.th32ProcessID, e.th32ParentProcessID));
            more = Process32NextW(snapshot, &mut e).is_ok();
        }
        let _ = CloseHandle(snapshot);
    }
    let mut tree = vec![root];
    let mut i = 0;
    while i < tree.len() {
        let parent = tree[i];
        tree.extend(all.iter().filter(|(pid, p)| *p == parent && !tree.contains(pid)).map(|(pid, _)| *pid).collect::<Vec<_>>());
        i += 1;
    }
    for pid in tree {
        unsafe {
            let Ok(h) = OpenProcess(PROCESS_SUSPEND_RESUME, false, pid) else { continue };
            if on { NtSuspendProcess(h) } else { NtResumeProcess(h) };
            let _ = CloseHandle(h);
        }
    }
}

fn video_pause(app: &AppHandle, id: u32, on: bool) -> Result<(), String> {
    {
        let mut jobs = JOBS.lock().map_err(|e| e.to_string())?;
        let Some(job) = jobs.iter_mut().find(|x| x.id == id && unfinished(x.state)) else { return Ok(()) };
        let (state, pid) = (job.state, job.pid);
        match (on, state) {
            (true, "active") => {
                if pid != 0 {
                    suspend_tree(pid, true);
                }
                job.state = "paused";
            }
            (true, "waiting") => job.state = "paused", // already frozen, or not started
            (false, "paused" | "waiting") if pid != 0 => {
                suspend_tree(pid, false);
                job.state = "active";
            }
            (false, "paused") => job.state = "waiting",
            (false, "waiting") => job.go = true, // "start now"
            _ => {}
        }
        job.speed = 0;
    }
    save_videos(app);
    Ok(())
}

/// Stops a video download: its tool (and yt-dlp under it) is ended, and the job leaves the list.
fn video_stop(app: &AppHandle, id: u32) {
    let Some((pid, running)) = JOBS.lock().ok().and_then(|mut j| { let r = j.iter().find(|x| x.id == id).map(|x| (x.pid, unfinished(x.state))); j.retain(|x| x.id != id); r }) else { return };
    if pid != 0 && running {
        let _ = Command::new("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"]).creation_flags(NO_WINDOW).status();
    }
    save_videos(app);
}

/// Finished downloads that were given a name: the file is renamed (never over another file) and the list shows the new place.
fn apply_renames(secret: &str) {
    let wanted = RENAMES.lock().map(|r| r.clone()).unwrap_or_default();
    if wanted.is_empty() {
        return;
    }
    let Ok(list) = call(secret, "aria2.tellStopped", vec![json!(0), json!(50), json!(["gid", "status", "files"])]) else { return };
    for d in list.as_array().into_iter().flatten() {
        let gid = d["gid"].as_str().unwrap_or("");
        let Some((_, name)) = wanted.iter().find(|(g, _)| g == gid) else { continue };
        if d["status"] != "complete" {
            if d["status"] == "error" || d["status"] == "removed" {
                RENAMES.lock().map(|mut r| r.retain(|(g, _)| g != gid)).ok();
            }
            continue;
        }
        let Some(old) = d["files"][0]["path"].as_str().map(PathBuf::from) else { continue };
        let mut target = old.with_file_name(name);
        for n in 1.. {
            if !target.exists() {
                break;
            }
            let (stem, ext) = (std::path::Path::new(name).file_stem().unwrap_or_default().to_string_lossy().into_owned(), std::path::Path::new(name).extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default());
            target = old.with_file_name(format!("{stem} ({n}){ext}"));
        }
        // The engine may still be putting the finished file in place: try again next second.
        if !old.exists() {
            continue;
        }
        if std::fs::rename(&old, &target).is_ok() {
            RENAMED.lock().map(|mut r| r.push((gid.to_string(), target.to_string_lossy().replace('\\', "/")))).ok();
        }
        RENAMES.lock().map(|mut r| r.retain(|(g, _)| g != gid)).ok();
    }
}

/// Video pages the browser extension handed the engine as plain links: take them back (with the page saved in their place)
/// and download the video instead.
fn redirect_videos(app: &AppHandle, secret: &str) {
    if cli(app).is_none() {
        return;
    }
    let keys = json!(["gid", "files"]);
    for (method, mut params) in [("aria2.tellActive", vec![]), ("aria2.tellStopped", vec![json!(0), json!(20)])] {
        params.push(keys.clone());
        let Ok(list) = call(secret, method, params) else { continue };
        for d in list.as_array().into_iter().flatten() {
            let file = &d["files"][0];
            let Some(url) = file["uris"].as_array().and_then(|u| u.iter().filter_map(|u| u["uri"].as_str()).find(|u| is_video_page(u))) else { continue };
            let gid = json!(d["gid"]);
            let _ = call(secret, "aria2.remove", vec![gid.clone()]);
            let _ = call(secret, "aria2.removeDownloadResult", vec![gid]);
            if let Some(path) = file["path"].as_str() {
                for p in [path.to_string(), format!("{path}.mdm.part"), format!("{path}.mdm.json")] {
                    let _ = std::fs::remove_file(p);
                }
            }
            ask_video(app, url.to_string());
        }
    }
}

fn number(v: &Value) -> u64 {
    v.as_str().and_then(|s| s.parse().ok()).unwrap_or(0)
}

/// While the engine runs: progress for the notch once a second, and stop it after half a minute of nothing to do.
fn watch(app: AppHandle, secret: String) {
    if WATCHING.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        let mut idle = 0;
        let mut failures = 0;
        let mut first = true;
        let mut recorded = std::collections::HashSet::new();
        let mut warned = std::collections::HashSet::new();
        loop {
            std::thread::sleep(Duration::from_secs(1));
            let Ok(active) = call(&secret, "aria2.tellActive", vec![json!(["gid", "completedLength", "totalLength", "downloadSpeed", "seeder", "files"])]) else {
                // One slow or failed answer is no reason to leave; an engine that was stopped is.
                failures += 1;
                if failures >= 5 || STOPPED.load(Ordering::SeqCst) {
                    break;
                }
                continue;
            };
            failures = 0;
            let downloading: Vec<&Value> = active.as_array().map(|a| a.iter().filter(|d| d["seeder"] != "true").collect()).unwrap_or_default();
            let sum = |key: &str| downloading.iter().map(|d| number(&d[key])).sum::<u64>();
            let (done, total) = (sum("completedLength"), sum("totalLength"));
            let pct = if total > 0 { done as f64 * 100.0 / total as f64 } else { 0.0 };
            let _ = app.emit("downloads-progress", json!({ "count": downloading.len(), "pct": pct, "speed": sum("downloadSpeed") }));

            redirect_videos(&app, &secret);
            apply_renames(&secret);
            sort_outside(&app, &secret);
            hold_new(&app, &secret, active.as_array().map_or(&[][..], |a| a), first);
            first = false;
            check_space(&app, &secret, active.as_array().map_or(&[][..], |a| a), &mut warned);
            record_engine(&app, &secret, &mut recorded);
            release_held(&app, &secret, active.as_array().map_or(0, |a| a.len()));
            let queued = call(&secret, "aria2.tellWaiting", vec![json!(0), json!(100), json!(["status"])])
                .ok()
                .and_then(|w| w.as_array().map(|a| a.iter().any(|d| d["status"] == "waiting")))
                .unwrap_or(false);
            let shown = app.get_webview_window(crate::on_demand_windows::DOWNLOADS).is_some_and(|w| w.is_visible().unwrap_or(false));
            // Seeding torrents count as work, as do queued downloads; paused ones don't.
            let busy = shown || queued || active.as_array().is_some_and(|a| !a.is_empty());
            idle = if busy { 0 } else { idle + 1 };
            if idle >= 30 && !serving(&app) {
                stop(&app);
                break;
            }
        }
        let _ = app.emit("downloads-progress", json!({ "count": 0, "pct": 0, "speed": 0 }));
        WATCHING.store(false, Ordering::SeqCst);
        // Started again while this was on its way out: that start found a watcher and added none.
        if !STOPPED.load(Ordering::SeqCst) && call(&secret, "aria2.getVersion", vec![]).is_ok() {
            watch(app, secret);
        }
    });
}

/// An engine left running by the Portik before this one is picked up again, so it still gets stopped.
pub fn start(app: AppHandle) {
    held_load(&app);
    timed_load(&app);
    sync_wake(&app);
    scheduler(app.clone());
    std::thread::spawn(move || {
        restore_videos(&app);
        if serving(&app) {
            let _ = sync_bridge(&app);
            let _ = ensure(&app);
            return;
        }
        let Ok(secret) = secret(&app) else { return };
        if call(&secret, "aria2.getVersion", vec![]).is_ok() {
            watch(app, secret);
        }
    });
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

pub fn show(app: &AppHandle) {
    crate::on_demand_windows::open(app, crate::on_demand_windows::DOWNLOADS);
}

#[tauri::command]
pub fn downloads_open(app: AppHandle) {
    show(&app);
}

/// Everything in the engine's list, running first.
#[tauri::command]
pub async fn downloads_list(app: AppHandle) -> Result<Vec<Value>, String> {
    blocking(move || {
        let secret = ensure(&app)?;
        let keys = json!(["gid", "status", "totalLength", "completedLength", "downloadSpeed", "files", "bittorrent", "errorMessage"]);
        let mut out = Vec::new();
        for (method, mut params) in [
            ("aria2.tellActive", vec![]),
            ("aria2.tellWaiting", vec![json!(0), json!(200)]),
            ("aria2.tellStopped", vec![json!(0), json!(200)]),
        ] {
            params.push(keys.clone());
            out.extend(call(&secret, method, params)?.as_array().cloned().unwrap_or_default());
        }
        let held = HELD.lock().map(|h| h.clone()).unwrap_or_default();
        for d in out.iter_mut() {
            if let Some(at) = TIMED.lock().ok().and_then(|t| t.iter().find(|(g, _)| d["gid"] == g.as_str()).map(|(_, at)| *at)) {
                d["startAt"] = json!(chrono::DateTime::from_timestamp(at as i64, 0).map(|t| t.with_timezone(&chrono::Local).format("%H:%M").to_string()));
            }
            if let Some(n) = held.iter().position(|g| d["gid"] == g.as_str()) {
                d["queued"] = json!(n + 1);
            }
            if let Some(path) = RENAMED.lock().ok().and_then(|r| r.iter().find(|(g, _)| d["gid"] == g.as_str()).map(|(_, p)| p.clone())) {
                d["files"][0]["path"] = json!(path);
            }
        }
        // Active first, then the held ones in the order they will start, then the rest.
        out.sort_by_key(|d| match (d["status"].as_str(), d["queued"].as_u64()) { (Some("active"), _) => (0, 0), (_, Some(n)) => (1, n), (Some("waiting" | "paused"), _) => (2, 0), _ => (3, 0) });
        out.splice(0..0, after_entry().into_iter().chain(asking_entries()).into_iter().chain(video_entries()));
        Ok(out)
    })
    .await
}

fn is_address(url: &str) -> bool {
    let u = url.to_ascii_lowercase();
    ["http://", "https://", "ftp://", "ftps://", "magnet:"].iter().any(|p| u.starts_with(p))
}

/// Adds a link or magnet, or (with `torrent`) the Base64 of a .torrent file. Files land in Downloads.
fn listed(secret: &str, url: &str) -> bool {
    let keys = json!(["files"]);
    [("aria2.tellActive", vec![]), ("aria2.tellWaiting", vec![json!(0), json!(200)]), ("aria2.tellStopped", vec![json!(0), json!(200)])].into_iter().any(|(method, mut params)| {
        params.push(keys.clone());
        call(secret, method, params).ok().and_then(|l| l.as_array().map(|l| l.iter().any(|d| d["files"][0]["uris"].as_array().is_some_and(|u| u.iter().any(|u| u["uri"] == url))))).unwrap_or(false)
    })
}

#[tauri::command]
pub async fn downloads_add(app: AppHandle, url: String, torrent: Option<String>, select: Option<String>, user: Option<String>, password: Option<String>, force: Option<bool>) -> Result<(), String> {
    blocking(move || {
        // "address | mirror | mirror": the same file from several places, parts coming from all of them.
        let mut addresses: Vec<String> = url.split(" | ").map(|u| u.trim().to_string()).filter(|u| !u.is_empty()).collect();
        let url = addresses.first().cloned().unwrap_or_default();
        if torrent.is_none() && !addresses.iter().all(|u| is_address(u)) {
            return Err("Bu bir indirme bağlantısı değil".into());
        }
        if torrent.is_none() && is_video_page(&url) {
            ask_video(&app, url);
            return Ok(());
        }
        let site = |u: &str| reqwest::Url::parse(u).ok().map(|u| (u.scheme().to_string(), u.host_str().map(str::to_string), u.port_or_known_default()));
        if torrent.is_none() && user.as_deref().is_some_and(|u| !u.is_empty()) && addresses.iter().any(|a| site(a) != site(&url)) {
            return Err("Parola yalnızca aynı sitedeki adreslerle kullanılabilir".into());
        }
        let secret = ensure(&app)?;
        if torrent.is_none() && url.starts_with("http") && force != Some(true) && listed(&secret, &url) {
            return Err("AYNI: bu adres listede zaten var".into());
        }
        let downloads = PathBuf::from(crate::dock_extras::downloads_dir().ok_or("İndirilenler klasörü bulunamadı")?);
        let mut parts = limits(&app).0;
        let mut options = json!({});
        let rules = prefs(&app).rules;
        if let Some(rule) = rule_for(&rules, &url) {
            if rule.split > 0 {
                parts = rule.split.min(16);
            }
            if rule.limit > 0 {
                options["max-download-limit"] = json!((rule.limit as u64 * 1_048_576).to_string());
            }
        }
        if torrent.is_none() && url.starts_with("http") {
            if let Some(proxy) = proxy_address(&prefs(&app).proxy) {
                options["all-proxy"] = json!(format!("http://{proxy}"));
            }
            // For sites that ask with the browser's own sign-in box. The engine keeps it with the download.
            if let Some(user) = user.filter(|u| !u.is_empty()) {
                use base64::Engine;
                let pair = base64::engine::general_purpose::STANDARD.encode(format!("{user}:{}", password.unwrap_or_default()));
                options["header"] = json!([format!("Authorization: Basic {pair}")]);
            }
        }
        options["split"] = json!(parts.to_string());
        options["max-connection-per-server"] = json!(parts.to_string());
        // A torrent whose files are already there gets a folder of its own; a plain file may be sorted by type.
        let dir = match &torrent {
            Some(data) => {
                use base64::Engine;
                let name = base64::engine::general_purpose::STANDARD.decode(data.trim()).ok().and_then(|b| torrent_files(&b)).map(|t| t.0).unwrap_or_default();
                free_dir(&downloads, &name)
            }
            None if url.starts_with("magnet:") => free_dir(&downloads, &magnet_name(&url)),
            None => folder_for(&app, &downloads, &reqwest::Url::parse(&url).map(|u| u.path().to_string()).unwrap_or_default()),
        };
        options["dir"] = json!(dir.to_string_lossy());
        let named = reqwest::Url::parse(&url).ok().and_then(|u| u.path_segments().and_then(|mut s| s.next_back().map(str::to_string))).filter(|n| !n.is_empty());
        if torrent.is_none() && url.starts_with("http") && force != Some(true) && named.is_some_and(|n| kind_of(&format!("/{n}")).is_some() && dir.join(&n).is_file()) {
            return Err("AYNI: bu adda bir dosya zaten inmiş".into());
        }
        // Held in our own order (so it can be changed) when the scheduler says not now, or all the places are taken.
        let running = call(&secret, "aria2.tellActive", vec![json!(["gid"])]).ok().and_then(|a| a.as_array().map(|a| a.len())).unwrap_or(0);
        let crowded = running + videos_running() >= queue(&app).concurrent.clamp(1, 16) as usize || HELD.lock().is_ok_and(|h| !h.is_empty());
        // For a torrent: the files to take, as "1,3,4" (the engine accepts this only as the torrent is added).
        if let Some(sel) = select.filter(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit() || b == b',' || b == b'-')) {
            options["select-file"] = json!(sel);
        }
        if waiting_for_start(&app) || crowded {
            options["pause"] = json!("true");
        }
        let held = options["pause"] == "true";
        let gid = match torrent {
            Some(data) => call(&secret, "aria2.addTorrent", vec![json!(data), json!([]), options])?,
            None => call(&secret, "aria2.addUri", vec![json!(std::mem::take(&mut addresses)), options])?,
        };
        if let Some(gid) = gid.as_str() {
            if held {
                held_edit(&app, |h| h.push(gid.to_string()));
            } else {
                known(gid);
            }
        }
        Ok(())
    })
    .await
}

/// A piece of bencode, the format of .torrent files.
enum Ben {
    Int(i64),
    Str(Vec<u8>),
    List(Vec<Ben>),
    Dict(Vec<(Vec<u8>, Ben)>),
}

fn bencode(d: &[u8], i: &mut usize, depth: u8) -> Option<Ben> {
    if depth > 32 {
        return None;
    }
    match *d.get(*i)? {
        b'i' => {
            let end = d[*i..].iter().position(|&c| c == b'e')? + *i;
            let n = std::str::from_utf8(&d[*i + 1..end]).ok()?.parse().ok()?;
            *i = end + 1;
            Some(Ben::Int(n))
        }
        b'l' | b'd' => {
            let dict = d[*i] == b'd';
            *i += 1;
            let mut items = Vec::new();
            while *d.get(*i)? != b'e' {
                items.push(bencode(d, i, depth + 1)?);
            }
            *i += 1;
            if !dict {
                return Some(Ben::List(items));
            }
            let mut it = items.into_iter();
            let mut pairs = Vec::new();
            while let (Some(Ben::Str(k)), Some(v)) = (it.next(), it.next()) {
                pairs.push((k, v));
            }
            Some(Ben::Dict(pairs))
        }
        b'0'..=b'9' => {
            let colon = d[*i..].iter().position(|&c| c == b':')? + *i;
            let n: usize = std::str::from_utf8(&d[*i..colon]).ok()?.parse().ok()?;
            let s = d.get(colon + 1..colon + 1 + n)?.to_vec();
            *i = colon + 1 + n;
            Some(Ben::Str(s))
        }
        _ => None,
    }
}

impl Ben {
    fn get(&self, key: &str) -> Option<&Ben> {
        match self {
            Ben::Dict(p) => p.iter().find(|(k, _)| k == key.as_bytes()).map(|(_, v)| v),
            _ => None,
        }
    }
    fn text(&self) -> Option<String> {
        match self {
            Ben::Str(s) => Some(String::from_utf8_lossy(s).into_owned()),
            _ => None,
        }
    }
}

/// The name and files (path, size) a .torrent holds, in the order the engine numbers them from 1.
fn torrent_files(data: &[u8]) -> Option<(String, Vec<(String, u64)>)> {
    let root = bencode(data, &mut 0, 0)?;
    let info = root.get("info")?;
    let name = info.get("name.utf-8").or_else(|| info.get("name"))?.text()?;
    let files = match info.get("files") {
        Some(Ben::List(list)) => list
            .iter()
            .filter_map(|f| {
                let len = match f.get("length")? { Ben::Int(n) => *n as u64, _ => return None };
                let path = match f.get("path.utf-8").or_else(|| f.get("path"))? { Ben::List(p) => p.iter().filter_map(Ben::text).collect::<Vec<_>>().join("/"), _ => return None };
                Some((path, len))
            })
            .collect(),
        _ => vec![(name.clone(), match info.get("length")? { Ben::Int(n) => *n as u64, _ => return None })],
    };
    Some((name, files))
}

/// What is inside a .torrent (base64), to choose from before it is added.
#[tauri::command]
pub fn downloads_torrent_info(data: String) -> Result<Value, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(data.trim()).map_err(|_| "Torrent dosyası okunamadı".to_string())?;
    let (name, files) = torrent_files(&bytes).ok_or("Bu geçerli bir .torrent dosyası değil")?;
    Ok(json!({ "name": name, "files": files.iter().enumerate().map(|(i, (p, l))| json!({ "index": i + 1, "path": p, "length": l })).collect::<Vec<_>>() }))
}

/// Extra preferences: sort finished files into folders by type, and rules per site.
#[derive(Clone, Default, serde::Serialize, serde::Deserialize)]
#[serde(default)]
pub struct Prefs {
    categories: bool,
    rules: Vec<SiteRule>,
    /// Watch the clipboard for links; unpack finished archives; an HTTP proxy ("host:port").
    clipboard: bool,
    extract: bool,
    proxy: String,
}
#[derive(Clone, Default, serde::Serialize, serde::Deserialize)]
#[serde(default)]
pub struct SiteRule {
    host: String,
    split: u32,
    limit: u32, // MB/s, 0 for none
}

fn prefs(app: &AppHandle) -> Prefs {
    data_dir(app).ok().and_then(|d| std::fs::read(d.join("prefs.json")).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

#[tauri::command]
pub fn downloads_prefs(app: AppHandle) -> Prefs {
    prefs(&app)
}

#[tauri::command]
pub fn downloads_prefs_set(app: AppHandle, prefs: Prefs) -> Result<(), String> {
    if !prefs.proxy.trim().is_empty() && proxy_address(&prefs.proxy).is_none() {
        return Err("Proxy adresi host:port biçiminde olmalı (HTTP, şifresiz)".into());
    }
    std::fs::write(data_dir(&app)?.join("prefs.json"), serde_json::to_vec(&prefs).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

/// The rule for an address: its host is the rule's, or under it.
fn rule_for<'a>(rules: &'a [SiteRule], url: &str) -> Option<&'a SiteRule> {
    let host = reqwest::Url::parse(url).ok()?.host_str()?.to_ascii_lowercase();
    rules.iter().find(|r| {
        let want = r.host.trim().to_ascii_lowercase();
        !want.is_empty() && (host == want || host.ends_with(&format!(".{want}")))
    })
}

/// The folder under Downloads for a file of this name, when sorting is on.
fn category_of(name: &str) -> Option<&'static str> {
    Some(match kind_of(&format!("/{name}"))? {
        "video" => "Video",
        "ses" => "Müzik",
        "resim" => "Resimler",
        "arşiv" => "Arşivler",
        "belge" => "Belgeler",
        "program" => "Programlar",
        _ => return None,
    })
}

/// Where a file called `name` goes.
fn folder_for(app: &AppHandle, downloads: &std::path::Path, name: &str) -> PathBuf {
    match category_of(name).filter(|_| prefs(app).categories) {
        Some(c) => downloads.join(c),
        None => downloads.to_path_buf(),
    }
}

/// The engine never writes over a torrent's files that are already there, so such a torrent goes into a numbered folder.
fn free_dir(downloads: &std::path::Path, name: &str) -> PathBuf {
    // The name comes from a stranger's torrent or link: a path in it must never reach the disk or the network.
    let Some(name) = folder_name(name) else { return downloads.to_path_buf() };
    if !downloads.join(&name).exists() {
        return downloads.to_path_buf();
    }
    (2..).map(|n| downloads.join(format!("{name} ({n})"))).find(|d| !d.join(&name).exists()).unwrap_or_else(|| downloads.to_path_buf())
}

/// The name a magnet link carries (dn=).
fn magnet_name(url: &str) -> String {
    reqwest::Url::parse(url).ok().and_then(|u| u.query_pairs().find(|(k, _)| k == "dn").map(|(_, v)| v.into_owned())).unwrap_or_default()
}

// ---------- statistics ----------
/// Finished downloads, one line each: "unix-seconds bytes id". The id keeps one from being counted twice.
fn record_finished(app: &AppHandle, id: &str, bytes: u64) -> bool {
    static DONE: Mutex<()> = Mutex::new(());
    let _one = DONE.lock();
    let Ok(path) = data_dir(app).map(|d| d.join("history.txt")) else { return false };
    let mut text = std::fs::read_to_string(&path).unwrap_or_default();
    if bytes == 0 || text.lines().any(|l| l.ends_with(&format!(" {id}"))) {
        return false;
    }
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    text.push_str(&format!("{now} {bytes} {id}\n"));
    std::fs::write(path, text).is_ok()
}

/// Count and bytes finished in the last day, 7 days, 30 days, and ever.
fn totals(history: &str, now: u64) -> [(u64, u64); 4] {
    let mut out = [(0, 0); 4];
    for line in history.lines() {
        let mut f = line.split(' ');
        let (Some(at), Some(bytes)) = (f.next().and_then(|x| x.parse::<u64>().ok()), f.next().and_then(|x| x.parse::<u64>().ok())) else { continue };
        for (slot, days) in out.iter_mut().zip([1, 7, 30, u64::MAX / 86_400]) {
            if now.saturating_sub(at) <= days * 86_400 {
                slot.0 += 1;
                slot.1 += bytes;
            }
        }
    }
    out
}

#[tauri::command]
pub fn downloads_stats(app: AppHandle) -> Value {
    let text = data_dir(&app).ok().and_then(|d| std::fs::read_to_string(d.join("history.txt")).ok()).unwrap_or_default();
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    json!(totals(&text, now).map(|(n, b)| json!({ "count": n, "bytes": b })))
}

/// Once a second while the engine runs: count what finished.
fn record_engine(app: &AppHandle, secret: &str, seen: &mut std::collections::HashSet<String>) {
    let Ok(list) = call(secret, "aria2.tellStopped", vec![json!(0), json!(30), json!(["gid", "status", "totalLength", "files", "bittorrent"])]) else { return };
    for d in list.as_array().into_iter().flatten().filter(|d| d["status"] == "complete") {
        let gid = d["gid"].as_str().unwrap_or("");
        if seen.insert(gid.to_string()) && record_finished(app, gid, number(&d["totalLength"])) && d["bittorrent"].is_null() {
            let moved = RENAMED.lock().ok().and_then(|r| r.iter().find(|(g, _)| g == gid).map(|(_, p)| p.clone()));
            if let Some(path) = moved.or_else(|| d["files"][0]["path"].as_str().map(str::to_string)) {
                vt_check(app, PathBuf::from(&path));
                if prefs(app).extract {
                    extract(app, PathBuf::from(path));
                }
            }
        }
    }
}

// ---------- the scheduler also holds what the browser extension adds ----------
/// Downloads already seen running (or started by the person), so they are not held again.
static KNOWN: Mutex<Option<std::collections::HashSet<String>>> = Mutex::new(None);

fn known(gid: &str) {
    if let Ok(mut k) = KNOWN.lock() {
        k.get_or_insert_with(Default::default).insert(gid.to_string());
    }
}

/// A download that appears running outside the scheduler's window (the browser extension's) is paused and waits in line.
fn hold_new(app: &AppHandle, secret: &str, active: &[Value], first: bool) {
    let wait = !first && waiting_for_start(app);
    for d in active {
        let Some(gid) = d["gid"].as_str() else { continue };
        let new = KNOWN.lock().is_ok_and(|mut k| k.get_or_insert_with(Default::default).insert(gid.to_string()));
        if new && !first {
            adopt(app, secret, gid, d["files"][0]["uris"][0]["uri"].as_str().unwrap_or(""));
        }
        if new && wait && call(secret, "aria2.forcePause", vec![json!(gid)]).is_ok() {
            KNOWN.lock().ok().and_then(|mut k| k.as_mut().map(|k| k.remove(gid)));
            held_edit(app, |h| h.push(gid.to_string()));
            toast(app, "Zamanlayıcı", "İndirme başlangıç saatini bekliyor");
        }
    }
}

// ---------- speed limit for videos, a proxy, clipboard, archives, checksums ----------

/// The video tool has no speed limit of its own, so it is sent through this relay on this computer, which paces what
/// comes back. `upstream` is the person's proxy (bytes are relayed to it as they are); without one, the relay is the proxy.
struct Relay {
    port: u16,
    closed: std::sync::Arc<AtomicBool>,
}

impl Drop for Relay {
    fn drop(&mut self) {
        self.closed.store(true, Ordering::SeqCst);
        let _ = std::net::TcpStream::connect(("127.0.0.1", self.port)); // wakes the listener so it can leave
    }
}

fn relay(limit: u64, upstream: Option<String>) -> Option<Relay> {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").ok()?;
    let port = listener.local_addr().ok()?.port();
    let closed = std::sync::Arc::new(AtomicBool::new(false));
    let stop = closed.clone();
    // When the next bytes may go out; one for all connections, so together they keep to the limit.
    let next = std::sync::Arc::new(Mutex::new(std::time::Instant::now()));
    std::thread::spawn(move || {
        for client in listener.incoming().flatten() {
            if stop.load(Ordering::SeqCst) {
                break;
            }
            let (next, upstream) = (next.clone(), upstream.clone());
            std::thread::spawn(move || relay_one(client, upstream, limit.max(1), &next));
        }
    });
    Some(Relay { port, closed })
}

fn relay_one(mut client: std::net::TcpStream, upstream: Option<String>, limit: u64, next: &Mutex<std::time::Instant>) -> Option<()> {
    use std::io::{Read, Write};
    let mut server = match &upstream {
        Some(address) => std::net::TcpStream::connect(address).ok()?,
        None => {
            // The request's head says where to go.
            let (mut head, mut byte) = (Vec::new(), [0u8]);
            while !head.ends_with(b"\r\n\r\n") {
                if head.len() > 16_384 || client.read(&mut byte).ok()? == 0 {
                    return None;
                }
                head.push(byte[0]);
            }
            let text = String::from_utf8_lossy(&head);
            let mut first = text.lines().next()?.split(' ');
            let (method, target) = (first.next()?, first.next()?);
            if method == "CONNECT" {
                let server = std::net::TcpStream::connect(target).ok()?;
                client.write_all(b"HTTP/1.1 200 Connection established\r\n\r\n").ok()?;
                server
            } else {
                let url = reqwest::Url::parse(target).ok()?;
                let mut server = std::net::TcpStream::connect((url.host_str()?, url.port_or_known_default()?)).ok()?;
                server.write_all(&head).ok()?;
                server
            }
        }
    };
    let (mut up_from, mut up_to) = (client.try_clone().ok()?, server.try_clone().ok()?);
    std::thread::spawn(move || {
        let _ = std::io::copy(&mut up_from, &mut up_to);
        let _ = up_to.shutdown(std::net::Shutdown::Write);
    });
    let mut chunk = [0u8; 16_384];
    loop {
        let n = server.read(&mut chunk).ok()?;
        if n == 0 || client.write_all(&chunk[..n]).is_err() {
            let _ = client.shutdown(std::net::Shutdown::Write);
            return Some(());
        }
        let now = std::time::Instant::now();
        let until = {
            let mut at = next.lock().ok()?;
            *at = (*at).max(now) + Duration::from_secs_f64(n as f64 / limit as f64);
            *at
        };
        std::thread::sleep(until.saturating_duration_since(now));
    }
}

/// An HTTP proxy as "host:port", from what was typed. None when empty or not usable (no sign-ins: they would be on a command line).
fn proxy_address(text: &str) -> Option<String> {
    let t = text.trim().trim_end_matches('/');
    let t = t.strip_prefix("http://").unwrap_or(t);
    let (host, port) = t.rsplit_once(':')?;
    let ok = !host.is_empty() && host.chars().all(|c| c.is_ascii_alphanumeric() || ".-[]:".contains(c)) && port.parse::<u16>().is_ok();
    ok.then(|| t.to_string())
}

/// A copied address that names a file, a torrent or a video.
fn downloadable(text: &str) -> Option<&str> {
    let t = text.trim();
    if t.len() > 4000 || t.contains(char::is_whitespace) {
        return None;
    }
    if t.starts_with("magnet:?") {
        return Some(t);
    }
    if !is_address(t) || !t.starts_with("http") {
        return None;
    }
    let path = reqwest::Url::parse(t).ok()?.path().to_string();
    (is_video_page(t) || kind_of(&path).is_some_and(|k| k != "resim")).then_some(t)
}

/// Called by the clipboard history on every copied text: with the setting on, a link waits in the window as a card.
pub fn clipboard_saw(app: &AppHandle, text: &str) {
    let Some(link) = downloadable(text) else { return };
    if !prefs(app).clipboard {
        return;
    }
    let id = NEXT_JOB.fetch_add(1, Ordering::SeqCst);
    let added = ASKING.lock().is_ok_and(|mut a| {
        let new = !a.iter().any(|(_, u)| u == link);
        if new {
            a.push((id, link.to_string()));
            if a.len() > 5 {
                a.remove(0);
            }
        }
        new
    });
    if added {
        toast(app, "Bağlantı kopyalandı", "İndirmeler penceresinde bekliyor (Alt+Shift+I)");
    }
}

/// Unpacks a finished archive into a new folder beside it, with Windows' own tar (which refuses paths that climb out).
fn extract(app: &AppHandle, path: PathBuf) {
    let name = path.file_name().map(|n| n.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    let archive = [".zip", ".rar", ".7z", ".tar", ".tar.gz", ".tgz", ".tar.xz", ".tar.bz2"].iter().find(|e| name.ends_with(**e));
    // Of a split RAR only the first part is opened; it brings the others with it.
    let later_part = name.strip_suffix(".rar").and_then(|n| n.rsplit_once(".part")).is_some_and(|(_, k)| k.parse::<u32>().is_ok_and(|k| k > 1));
    let (Some(ext), false, Some(parent)) = (archive, later_part, path.parent().map(PathBuf::from)) else { return };
    if !path.is_file() {
        return;
    }
    let full = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let stem: String = full.chars().take(full.chars().count() - ext.chars().count()).collect();
    let Some(dest) = (1..100).map(|n| parent.join(if n == 1 { stem.clone() } else { format!("{stem} ({n})") })).find(|d| !d.exists()) else { return };
    let app = app.clone();
    std::thread::spawn(move || {
        if std::fs::create_dir(&dest).is_err() {
            return;
        }
        let tar = PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into())).join(r"System32\tar.exe");
        let done = Command::new(tar).arg("-xf").arg(&path).arg("-C").arg(&dest).creation_flags(NO_WINDOW).status().is_ok_and(|s| s.success());
        if done {
            if let Ok(mark) = std::fs::read(format!("{}:Zone.Identifier", path.display())) {
                let mut dirs = vec![dest.clone()];
                while let Some(d) = dirs.pop() {
                    for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
                        match e.file_type() {
                            Ok(t) if t.is_dir() => dirs.push(e.path()),
                            Ok(t) if t.is_file() => {
                                let _ = std::fs::write(format!("{}:Zone.Identifier", e.path().display()), &mark);
                            }
                            _ => {}
                        }
                    }
                }
            }
            toast(&app, "Arşiv açıldı", &stem);
        } else {
            let _ = std::fs::remove_dir_all(&dest); // the folder made just now
            toast(&app, "Arşiv açılamadı", "Şifreli ya da eksik parçalı olabilir");
        }
    });
}

/// The SHA-256 of a file, by Windows' certutil.
fn sha256(file: &std::path::Path) -> Result<String, String> {
    if !file.is_file() {
        return Err("Dosya bulunamadı".into());
    }
    let out = Command::new("certutil").arg("-hashfile").arg(file).arg("SHA256").creation_flags(NO_WINDOW).output().map_err(|e| e.to_string())?;
    String::from_utf8_lossy(&out.stdout).lines().map(|l| l.replace(' ', "")).find(|l| l.len() == 64 && l.bytes().all(|b| b.is_ascii_hexdigit())).map(|l| l.to_ascii_lowercase()).ok_or_else(|| "Kod hesaplanamadı".into())
}

#[tauri::command]
pub async fn downloads_hash(path: String) -> Result<String, String> {
    blocking(move || sha256(std::path::Path::new(&path.replace('/', "\\")))).await
}

// ---------- list upkeep, disk space, preview, a start time per download, VirusTotal ----------

/// Takes the finished and failed ones off the list; their files stay.
#[tauri::command]
pub async fn downloads_clear(app: AppHandle) -> Result<(), String> {
    blocking(move || {
        if let Ok(mut j) = JOBS.lock() {
            j.retain(|x| unfinished(x.state));
        }
        call(&ensure(&app)?, "aria2.purgeDownloadResult", vec![]).map(|_| ())
    })
    .await
}

/// Free bytes on the disk holding `dir` (or its closest existing parent).
fn free_space(dir: &std::path::Path) -> Option<u64> {
    use windows::core::HSTRING;
    let existing = dir.ancestors().find(|d| d.is_dir())?;
    let mut free = 0u64;
    unsafe { windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW(&HSTRING::from(existing.as_os_str()), Some(&mut free), None, None).ok()? };
    Some(free)
}

/// A download that will not fit is paused (once) and said so.
fn check_space(app: &AppHandle, secret: &str, active: &[Value], warned: &mut std::collections::HashSet<String>) {
    for d in active {
        let Some(gid) = d["gid"].as_str() else { continue };
        let need = number(&d["totalLength"]).saturating_sub(number(&d["completedLength"]));
        if need == 0 || d["seeder"] == "true" || warned.contains(gid) {
            continue;
        }
        let Some(free) = d["files"][0]["path"].as_str().and_then(|p| free_space(std::path::Path::new(p))) else { continue };
        if need > free {
            warned.insert(gid.to_string());
            let _ = call(secret, "aria2.forcePause", vec![json!(gid)]);
            toast(app, "Diskte yer yok", &format!("İndirme duraklatıldı: {} MB gerekiyor, {} MB boş", need / 1_048_576, free / 1_048_576));
        }
    }
}

/// Plays what has arrived of a video still downloading: its first part begins at the start of the file.
/// The player is given a second name (a hard link) for the half file, with a video extension.
#[tauri::command]
pub async fn downloads_preview(app: AppHandle, gid: String) -> Result<(), String> {
    blocking(move || {
        let status = call(&secret(&app)?, "aria2.tellStatus", vec![json!(gid), json!(["files", "bittorrent"])])?;
        if status["bittorrent"].is_object() {
            return Err("Torrent parça sırasıyla inmediği için önizlenemiyor".into());
        }
        let path = status["files"][0]["path"].as_str().unwrap_or("").replace('/', "\\");
        if kind_of(&format!("/{}", path.rsplit('\\').next().unwrap_or(""))) != Some("video") {
            return Err("Önizleme yalnızca video dosyalarında".into());
        }
        let part = PathBuf::from(format!("{path}.mdm.part"));
        if !part.is_file() {
            return Err("Henüz oynatılacak bir şey yok".into());
        }
        let dir = data_dir(&app)?.join("preview");
        let _ = std::fs::remove_dir_all(&dir); // old second names; the files themselves stay
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let link = dir.join(std::path::Path::new(&path).file_name().unwrap_or_default());
        std::fs::hard_link(&part, &link).map_err(|_| "Önizleme yalnızca C: diskindeki indirmelerde".to_string())?;
        Command::new("explorer.exe").arg(&link).spawn().map(|_| ()).map_err(|e| e.to_string())
    })
    .await
}

/// Downloads with a start time of their own: (gid, unix seconds).
static TIMED: Mutex<Vec<(String, u64)>> = Mutex::new(Vec::new());

fn now_seconds() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

fn timed_edit<T>(app: &AppHandle, f: impl FnOnce(&mut Vec<(String, u64)>) -> T) -> Option<T> {
    let mut list = TIMED.lock().ok()?;
    let out = f(&mut list);
    if let Ok(dir) = data_dir(app) {
        let _ = std::fs::write(dir.join("timed.json"), serde_json::to_vec(&*list).unwrap_or_default());
    }
    Some(out)
}

fn timed_load(app: &AppHandle) {
    let list = data_dir(app).ok().and_then(|d| std::fs::read(d.join("timed.json")).ok()).and_then(|b| serde_json::from_slice(&b).ok());
    if let (Some(list), Ok(mut t)) = (list, TIMED.lock()) {
        *t = list;
    }
}

fn is_timed(gid: &str) -> bool {
    TIMED.lock().is_ok_and(|t| t.iter().any(|(g, _)| g == gid))
}

/// Seconds from now to the next time the clock shows `minute` of the day.
fn seconds_until(minute: u32, now_minute: u32, now_second: u32) -> u64 {
    let ahead = (minute + 1440 - now_minute) % 1440;
    let ahead = if ahead == 0 { 1440 } else { ahead };
    (ahead as u64 * 60).saturating_sub(now_second as u64)
}

/// Pauses a download and starts it at "HH:MM"; an empty time takes the appointment away.
#[tauri::command]
pub async fn downloads_start_at(app: AppHandle, gid: String, at: String) -> Result<(), String> {
    blocking(move || {
        let secret = ensure(&app)?;
        timed_edit(&app, |t| t.retain(|(g, _)| *g != gid));
        if at.is_empty() {
            return Ok(());
        }
        let minute = minutes(&at).ok_or("Saat SS:DD biçiminde olmalı")?;
        let clock = chrono::Local::now().format("%H:%M:%S").to_string();
        let now = minutes(&clock[..5]).unwrap_or(0);
        let when = now_seconds() + seconds_until(minute, now, clock[6..].parse().unwrap_or(0));
        let _ = call(&secret, "aria2.pause", vec![json!(gid)]); // one already paused says no, which is fine
        held_edit(&app, |h| h.retain(|g| *g != gid));
        timed_edit(&app, |t| t.push((gid.clone(), when)));
        Ok(())
    })
    .await
}

/// Starts those whose time has come.
fn start_timed(app: &AppHandle) {
    let now = now_seconds();
    let due: Vec<String> = TIMED.lock().map(|t| t.iter().filter(|(_, at)| *at <= now).map(|(g, _)| g.clone()).collect()).unwrap_or_default();
    if due.is_empty() {
        return;
    }
    let Ok(secret) = ensure(app) else { return };
    for gid in due {
        known(&gid);
        let _ = call(&secret, "aria2.unpause", vec![json!(gid)]);
        timed_edit(app, |t| t.retain(|(g, _)| *g != gid));
    }
}

// VirusTotal: only a file's SHA-256 is ever sent, with the person's own key, kept in Windows' credential store.
const VT: &str = "https://www.virustotal.com/api/v3/files/";

pub fn vt_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new("com.admayz.portik", "virustotal").map_err(|e| e.to_string())
}

#[tauri::command]
pub fn downloads_vt_has_key() -> bool {
    vt_entry().is_ok_and(|e| e.get_password().is_ok())
}

/// Saves the key; an empty one removes it.
#[tauri::command]
pub fn downloads_vt_key(key: String) -> Result<(), String> {
    let key = key.trim();
    let entry = vt_entry()?;
    if key.is_empty() {
        let _ = entry.delete_credential();
        return Ok(());
    }
    if key.len() != 64 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("VirusTotal API anahtarı 64 karakter olur".into());
    }
    entry.set_password(key).map_err(|e| e.to_string())
}

/// What VirusTotal's answer says, in a sentence.
fn vt_verdict(v: &Value) -> String {
    let stats = &v["data"]["attributes"]["last_analysis_stats"];
    let count = |k: &str| stats[k].as_u64().unwrap_or(0);
    let (bad, odd) = (count("malicious"), count("suspicious"));
    let all = bad + odd + count("harmless") + count("undetected");
    match (bad, odd) {
        _ if all == 0 => "VirusTotal'da sonuç yok".into(),
        (0, 0) => format!("Temiz: {all} motorun hiçbiri bir şey bulmadı"),
        _ => format!("DİKKAT: {all} motordan {bad} zararlı, {odd} şüpheli diyor"),
    }
}

fn vt_ask(hash: &str) -> Result<String, String> {
    if hash.len() != 64 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Geçersiz kod".into());
    }
    let key = vt_entry()?.get_password().map_err(|_| "VirusTotal anahtarı girilmemiş")?;
    let client = reqwest::blocking::Client::builder().timeout(Duration::from_secs(20)).redirect(reqwest::redirect::Policy::none()).build().map_err(|e| e.to_string())?;
    let response = client.get(format!("{VT}{hash}")).header("x-apikey", key).send().map_err(|e| e.to_string())?;
    match response.status().as_u16() {
        200 => serde_json::from_str::<Value>(&response.text().map_err(|e| e.to_string())?).map(|v| vt_verdict(&v)).map_err(|e| e.to_string()),
        404 => Ok("VirusTotal bu dosyayı hiç görmemiş".into()),
        401 => Err("VirusTotal anahtarı kabul etmedi".into()),
        429 => Err("VirusTotal sorgu sınırı doldu, biraz sonra dene".into()),
        other => Err(format!("VirusTotal yanıtı: {other}")),
    }
}

#[tauri::command]
pub async fn downloads_vt(hash: String) -> Result<String, String> {
    blocking(move || vt_ask(&hash)).await
}

/// With a key saved, every finished file that isn't a picture, a sound or a video is looked up.
fn vt_check(app: &AppHandle, path: PathBuf) {
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let media = matches!(kind_of(&format!("/{name}")), Some("video" | "ses" | "resim"));
    if media || !path.is_file() || !downloads_vt_has_key() {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        if let Ok(result) = sha256(&path).and_then(|h| vt_ask(&h)) {
            toast(&app, &name, &result);
        }
    });
}

// ---------- torrents, galleries, accounts ----------
/// The files behind a magnet link, numbered as the engine numbers them (from 1). Looks the torrent up, so it can take a while.
#[tauri::command]
pub async fn downloads_magnet_info(app: AppHandle, url: String) -> Result<Value, String> {
    blocking(move || {
        if !url.starts_with("magnet:?") {
            return Err("Bu bir magnet bağlantısı değil".into());
        }
        let out = cli(&app).ok_or(NO_ENGINE)?.args(["--json", "torrent-info"]).arg(&url).output().map_err(|e| e.to_string())?;
        let text = String::from_utf8_lossy(&out.stdout);
        let v: Value = text.lines().find_map(|l| serde_json::from_str(l).ok()).ok_or("Torrent'in dosyaları bulunamadı")?;
        let files: Vec<Value> = v["files"].as_array().ok_or_else(|| v["error"].as_str().unwrap_or("Torrent'in dosyaları bulunamadı").to_string())?
            .iter().map(|f| json!({ "index": f["index"].as_u64().unwrap_or(0) + 1, "path": f["path"], "length": f["size"] })).collect();
        Ok(json!({ "name": v["name"], "files": files }))
    })
    .await
}

fn gallery_installed(app: &AppHandle) -> bool {
    data_dir(app).is_ok_and(|d| d.join("tools").join("gallery-dl").join("current.json").exists() || d.join("tools").join("gallery-dl.exe").exists())
}

/// Installs gallery-dl through the engine's own tool (which checks its signature). Only on the person's click.
#[tauri::command]
pub async fn downloads_gallery_install(app: AppHandle) -> Result<(), String> {
    blocking(move || install_helper(&app, "install-gallery-dl")).await
}

/// Downloads an image gallery's page into Downloads\Galeri, shown in the list like a video.
#[tauri::command]
pub async fn downloads_gallery(app: AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("http") {
        return Err("Galeri için sayfa adresi gerekli".into());
    }
    if !gallery_installed(&app) {
        return Err("gallery-dl kurulu değil".into());
    }
    let mut cmd = cli(&app).ok_or(NO_ENGINE)?;
    let dest = PathBuf::from(crate::dock_extras::downloads_dir().ok_or("İndirilenler klasörü bulunamadı")?).join("Galeri");
    let id = NEXT_JOB.fetch_add(1, Ordering::SeqCst);
    let title = url.split("://").nth(1).unwrap_or(&url).trim_end_matches('/').to_string();
    JOBS.lock().map_err(|e| e.to_string())?.push(Job { id, url: url.clone(), title, label: "Galeri".into(), pid: 0, downloaded: 0, size: 0, speed: 0, state: "active", path: String::new(), message: String::new(), spec: None, go: false });
    std::thread::spawn(move || {
        let proxy = proxy_address(&prefs(&app).proxy).map(|p| vec!["--proxy".to_string(), format!("http://{p}")]).unwrap_or_default();
        let child = cmd.args(["--json", "gallery-get"]).args(proxy).arg("-o").arg(&dest).arg(&url).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn();
        let result = child.map_err(|e| e.to_string()).and_then(|child| {
            if let Ok(mut j) = JOBS.lock() {
                j.iter_mut().filter(|x| x.id == id).for_each(|x| x.pid = child.id());
            }
            let out = child.wait_with_output().map_err(|e| e.to_string())?;
            let done = String::from_utf8_lossy(&out.stdout).lines().find_map(|l| serde_json::from_str::<Value>(l).ok().filter(|v| v["folder"].is_string()));
            done.ok_or_else(|| String::from_utf8_lossy(&out.stderr).lines().last().unwrap_or("Galeri indirilemedi").to_string())
        });
        if let Ok(mut j) = JOBS.lock() {
            for x in j.iter_mut().filter(|x| x.id == id) {
                match &result {
                    Ok(v) => {
                        let bytes = v["bytes"].as_u64().unwrap_or(0);
                        (x.state, x.path, x.downloaded, x.size) = ("complete", v["folder"].as_str().unwrap_or("").to_string(), bytes, bytes);
                    }
                    Err(e) => (x.state, x.message) = ("error", e.clone()),
                }
            }
        }
        if let Ok(v) = &result {
            record_finished(&app, &format!("gallery-{id}-{}", std::process::id()), v["bytes"].as_u64().unwrap_or(0));
        }
    });
    Ok(())
}

/// Opens the engine's own window (same data), where debrid accounts and other rarely needed settings live.
#[tauri::command]
pub async fn downloads_open_engine(app: AppHandle) -> Result<(), String> {
    blocking(move || {
        stop(&app);
        let secret = secret(&app)?;
        let downloads = crate::dock_extras::downloads_dir().ok_or("İndirilenler klasörü bulunamadı")?;
        Command::new(engine_exe().ok_or(NO_ENGINE)?)
            .arg("--data").arg(data_dir(&app)?).arg("--downloads").arg(downloads)
            .envs(remote_env(&app))
            .env("MDM_ARIA2", "on")
            .env("MDM_ARIA2_PORT", PORT.to_string())
            .env("MDM_ARIA2_SECRET", &secret)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    })
    .await
}

/// What kind of file an address points to, by its ending (None: not a file worth offering).
fn kind_of(path: &str) -> Option<&'static str> {
    let ext = path.rsplit('/').next()?.rsplit_once('.')?.1.to_ascii_lowercase();
    Some(match ext.as_str() {
        "mp4" | "mkv" | "webm" | "avi" | "mov" | "m4v" | "flv" | "wmv" | "ts" | "m3u8" => "video",
        "mp3" | "m4a" | "flac" | "wav" | "ogg" | "opus" | "aac" => "ses",
        "jpg" | "jpeg" | "png" | "gif" | "webp" | "bmp" | "svg" | "avif" | "tif" | "tiff" => "resim",
        "zip" | "rar" | "7z" | "tar" | "gz" | "xz" | "bz2" | "iso" | "img" => "arşiv",
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "epub" | "txt" | "csv" => "belge",
        "torrent" => "torrent",
        "exe" | "msi" | "apk" | "dmg" | "deb" | "rpm" | "msix" | "appx" => "program",
        _ => return None,
    })
}

/// Limits for reading a page, so a hostile one cannot keep a thread busy: addresses kept, addresses looked at, longest address.
const MAX_LINKS: usize = 5000;
const MAX_FOUND: usize = 20_000;
const MAX_ADDRESS: usize = 4096;
/// Most entries offered from a page.
const MAX_GRAB: usize = 500;

/// Every address in a page or a pasted text: in href/src attributes (made absolute against `base`) and written out in full.
fn links_in(text: &str, base: Option<&reqwest::Url>) -> Vec<reqwest::Url> {
    let mut found: Vec<String> = Vec::new();
    let lower = text.to_ascii_lowercase();
    for attr in ["href=", "src=", "data-src=", "data-url=", "content="] {
        let mut from = 0;
        while let Some(i) = lower[from..].find(attr).filter(|_| found.len() < MAX_FOUND) {
            let start = from + i + attr.len();
            from = start;
            let rest = &text[start..];
            let Some(q) = rest.chars().next().filter(|c| *c == '"' || *c == '\'') else { continue };
            if let Some(end) = rest[1..].find(q) {
                found.push(rest[1..1 + end].replace("&amp;", "&"));
            }
        }
    }
    let mut from = 0;
    while let Some(i) = text[from..].find("http").filter(|_| found.len() < MAX_FOUND) {
        let start = from + i;
        from = start + 4;
        let rest = &text[start..];
        if rest.starts_with("http://") || rest.starts_with("https://") {
            let end = rest.char_indices().take(MAX_ADDRESS).find(|(_, c)| c.is_whitespace() || "\"'<>)\\".contains(*c)).map(|(i, _)| i);
            let Some(end) = end.or_else(|| (rest.len() <= MAX_ADDRESS).then_some(rest.len())) else {
                found.push(String::new()); // too long to be an address, but it counts
                continue;
            };
            found.push(rest[..end].trim_end_matches([',', '.', ';']).replace("&amp;", "&"));
        }
    }
    let mut out: Vec<reqwest::Url> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for f in found.iter().filter(|f| !f.is_empty()) {
        if out.len() >= MAX_LINKS {
            break;
        }
        let url = match base {
            Some(b) => b.join(f.trim()),
            None => reqwest::Url::parse(f.trim()),
        };
        if let Ok(mut u) = url {
            u.set_fragment(None);
            if matches!(u.scheme(), "http" | "https") && seen.insert(u.clone()) {
                out.push(u);
            }
        }
    }
    out
}

/// The links of a page with the words they carry, as (address, text): `<a href="x">Click Here</a>`.
fn anchors(html: &str, base: &reqwest::Url) -> Vec<(reqwest::Url, String)> {
    let lower = html.to_ascii_lowercase();
    let mut out = Vec::new();
    let mut from = 0;
    while let Some(i) = lower[from..].find("<a ").filter(|_| out.len() < MAX_LINKS) {
        let start = from + i;
        from = start + 3;
        // A link ends where the next one begins, closed or not; every part of the page is then read once.
        let limit = lower[from..].find("<a ").map_or(html.len(), |n| from + n);
        let Some(tag_end) = lower[start..limit].find('>').map(|e| start + e) else { continue };
        let tag = &html[start..tag_end];
        let Some(h) = tag.to_ascii_lowercase().find("href=") else { continue };
        let rest = &tag[h + 5..];
        let Some(q) = rest.chars().next().filter(|c| *c == '"' || *c == '\'') else { continue };
        let Some(end) = rest[1..].find(q) else { continue };
        let close = lower[tag_end..limit].find("</a>").map_or(limit, |c| tag_end + c);
        let mut text = String::new();
        let mut in_tag = false;
        for c in html[tag_end + 1..close].chars() {
            match c {
                '<' => in_tag = true,
                '>' => in_tag = false,
                c if !in_tag => text.push(c),
                _ => {}
            }
        }
        let text = text.replace("&amp;", "&").replace("&nbsp;", " ").split_whitespace().collect::<Vec<_>>().join(" ");
        if let Ok(mut u) = base.join(&rest[1..1 + end].replace("&amp;", "&")) {
            u.set_fragment(None);
            out.push((u, text));
        }
    }
    out
}

/// magnet: links written in a page or text, as (link, name).
fn magnets_in(text: &str) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = Vec::new();
    let mut from = 0;
    while let Some(i) = text[from..].find("magnet:?").filter(|_| out.len() < MAX_GRAB) {
        let start = from + i;
        let rest = &text[start..];
        let end = rest.find(|c: char| c.is_whitespace() || "\"'<>".contains(c)).unwrap_or(rest.len());
        from = start + end;
        let link = rest[..end].replace("&amp;", "&");
        let name = link.split('&').find_map(|p| p.strip_prefix("dn=").or_else(|| p.strip_prefix("magnet:?dn="))).map(|n| n.replace('+', " ")).unwrap_or_else(|| "magnet".into());
        if !out.iter().any(|(l, _)| *l == link) {
            out.push((link, name));
        }
    }
    out
}

/// Links to download from a page (only files: videos, sound, pictures, archives, documents, programs) or from pasted text (every address).
#[tauri::command]
pub async fn downloads_grab(input: String) -> Result<Vec<Value>, String> {
    blocking(move || {
        let input = input.trim().to_string();
        let single = !input.contains(char::is_whitespace) && is_address(&input);
        let (text, base) = if single {
            let client = reqwest::blocking::Client::builder().timeout(Duration::from_secs(15)).user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36").build().map_err(|e| e.to_string())?;
            let res = client.get(&input).send().map_err(|e| format!("Sayfa açılamadı: {e}"))?;
            let base = res.url().clone();
            if !res.status().is_success() {
                return Err(format!("Sayfa açılamadı ({})", res.status()));
            }
            let mut body = Vec::new();
            std::io::Read::read_to_end(&mut std::io::Read::take(res, 5_000_000), &mut body).map_err(|e| e.to_string())?;
            (String::from_utf8_lossy(&body).into_owned(), Some(base))
        } else {
            (input, None)
        };
        let links = links_in(&text, base.as_ref());
        let mut extra: Vec<Value> = magnets_in(&text).into_iter().map(|(l, n)| json!({ "url": l, "name": n, "kind": "torrent" })).collect();
        // Links to other sites with their words (a "Click Here" that leads to a short link): to open, not to download.
        if let Some(b) = &base {
            for (u, label) in anchors(&text, b) {
                if extra.len() >= MAX_GRAB {
                    break;
                }
                if label.is_empty() || kind_of(u.path()).is_some() || u.host_str() == b.host_str() || !matches!(u.scheme(), "http" | "https") || extra.iter().any(|e| e["url"] == u.as_str()) {
                    continue;
                }
                extra.push(json!({ "url": u.as_str(), "name": label, "kind": "dış bağlantı" }));
            }
        }
        let out: Vec<Value> = links
            .iter()
            .filter_map(|u| {
                let kind = kind_of(u.path()).or_else(|| (!single).then_some("bağlantı"))?;
                let name = u.path().rsplit('/').next().filter(|n| !n.is_empty()).map(|n| reqwest::Url::parse(&format!("http://x/{n}")).ok().map(|x| x.path().trim_start_matches('/').replace("%20", " ")).unwrap_or_else(|| n.to_string())).unwrap_or_else(|| u.host_str().unwrap_or("").to_string());
                Some(json!({ "url": u.as_str(), "name": name, "kind": kind }))
            })
            .chain(extra)
            .take(MAX_GRAB)
            .collect();
        if out.is_empty() {
            return Err(if single { "Bu sayfada indirilebilecek dosya bulunamadı" } else { "Metinde bağlantı bulunamadı" }.into());
        }
        Ok(out)
    })
    .await
}

/// What the engine keeps beside a download it has not finished: the half file and its notes.
fn partial_files(path: &str) -> Vec<PathBuf> {
    if !std::path::Path::new(path).is_absolute() {
        return Vec::new(); // no name yet
    }
    vec![PathBuf::from(format!("{path}.mdm.part")), PathBuf::from(format!("{path}.mdm.json"))]
}

/// Where a download is being written, if it has not finished.
fn unfinished_paths(status: &Value) -> Vec<String> {
    if status["status"].as_str().is_none_or(|s| s == "complete") {
        return Vec::new();
    }
    status["files"].as_array().into_iter().flatten().filter_map(|f| f["path"].as_str()).map(String::from).collect()
}

/// Deletes the half files of a download just taken off the list, unless another one on it writes to the same place.
/// The engine can hold them a moment longer, hence the tries.
fn delete_partials(secret: &str, mut paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    let keys = json!(["files"]);
    for (method, params) in [
        ("aria2.tellActive", vec![keys.clone()]),
        ("aria2.tellWaiting", vec![json!(0), json!(1000), keys.clone()]),
        ("aria2.tellStopped", vec![json!(0), json!(1000), keys]),
    ] {
        let Ok(list) = call(secret, method, params) else { return };
        for f in list.as_array().into_iter().flatten().flat_map(|d| d["files"].as_array().into_iter().flatten()) {
            paths.retain(|p| f["path"].as_str() != Some(p));
        }
    }
    let mut left: Vec<PathBuf> = paths.iter().flat_map(|p| partial_files(p)).collect();
    for _ in 0..10 {
        left.retain(|p| p.exists() && std::fs::remove_file(p).is_err());
        if left.is_empty() {
            return;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    crate::diagnostics::log(&format!("downloads: could not delete {} half file(s)", left.len()));
}

/// "pause", "resume" or "remove" (a finished file stays on disk, a half one goes).
#[tauri::command]
pub async fn downloads_action(app: AppHandle, gid: String, action: String) -> Result<(), String> {
    blocking(move || {
        if let Some(id) = gid.strip_prefix("ask-").and_then(|i| i.parse::<u32>().ok()) {
            if let Ok(mut a) = ASKING.lock() {
                a.retain(|(i, _)| *i != id);
            }
            return Ok(());
        }
        if let Some(id) = gid.strip_prefix("video-").and_then(|i| i.parse().ok()) {
            return match action.as_str() {
                "remove" => { video_stop(&app, id); Ok(()) }
                "pause" => video_pause(&app, id, true),
                "resume" => video_pause(&app, id, false),
                _ => Err("bilinmeyen işlem".into()),
            };
        }
        let secret = ensure(&app)?;
        if action != "pause" {
            held_edit(&app, |h| h.retain(|g| *g != gid));
        }
        if action == "resume" {
            known(&gid);
        }
        if action != "pause" {
            timed_edit(&app, |t| t.retain(|(g, _)| *g != gid));
        }
        let id = vec![json!(gid)];
        match action.as_str() {
            "pause" => call(&secret, "aria2.pause", id)?,
            "resume" => call(&secret, "aria2.unpause", id)?,
            "remove" => {
                let _ = call(&secret, "aria2.remove", id.clone()); // fails for one already finished, which is fine
                std::thread::sleep(Duration::from_millis(200));
                // Asked only now, so one that finished in the meantime counts as finished.
                let half = call(&secret, "aria2.tellStatus", vec![id[0].clone(), json!(["status", "files"])]).map(|s| unfinished_paths(&s)).unwrap_or_default();
                let gone = call(&secret, "aria2.removeDownloadResult", id)?;
                delete_partials(&secret, half);
                gone
            }
            _ => return Err("bilinmeyen işlem".into()),
        };
        Ok(())
    })
    .await
}

#[derive(serde::Serialize)]
pub struct Pairing {
    address: String,
    code: String,
}

/// Is browser mode on?
/// The address a phone should open, while phone access is on.
#[tauri::command]
pub async fn downloads_phone_on(app: AppHandle) -> Result<Option<String>, String> {
    blocking(move || sync_bridge(&app)).await
}

#[tauri::command]
pub async fn downloads_phone_set(app: AppHandle, on: bool) -> Result<Option<String>, String> {
    blocking(move || {
        let flag = data_dir(&app)?.join("phone-on");
        if on { std::fs::write(&flag, b"").map_err(|e| e.to_string())? } else { let _ = std::fs::remove_file(&flag); }
        let address = sync_bridge(&app).inspect_err(|_| {
            let _ = std::fs::remove_file(&flag);
        })?;
        stop(&app);
        ensure(&app)?;
        Ok(address)
    })
    .await
}

#[tauri::command]
pub fn downloads_browser_on(app: AppHandle) -> bool {
    browser_mode(&app)
}

/// Turns browser mode on or off; the engine starts again in the new mode.
#[tauri::command]
pub async fn downloads_browser_set(app: AppHandle, on: bool) -> Result<(), String> {
    blocking(move || {
        let flag = data_dir(&app)?.join("browser-on");
        if on { std::fs::write(&flag, b"").map_err(|e| e.to_string())? } else { let _ = std::fs::remove_file(&flag); }
        stop(&app);
        ensure(&app).map(|_| ())
    })
    .await
}

/// The address to give the extension and a fresh one-time code (good for ten minutes).
#[tauri::command]
pub async fn downloads_pair(app: AppHandle) -> Result<Pairing, String> {
    blocking(move || {
        if !serving(&app) {
            return Err("Bağlantı kapalı".into());
        }
        ensure(&app)?;
        let out = cli(&app).ok_or(NO_ENGINE)?.arg("pair").output().map_err(|e| e.to_string())?;
        let text = String::from_utf8_lossy(&out.stdout);
        pairing_from(&text).ok_or_else(|| "Kod alınamadı".to_string())
    })
    .await
}

/// "Open https://127.0.0.1:8463/ on the phone ... enter the code 1234 5678 ..." -> address and code.
fn pairing_from(text: &str) -> Option<Pairing> {
    let words: Vec<&str> = text.split_whitespace().collect();
    let address = words.iter().find(|w| w.starts_with("https://"))?.to_string();
    let code = words.windows(2).find(|w| w.iter().all(|d| d.len() == 4 && d.bytes().all(|b| b.is_ascii_digit())))?;
    Some(Pairing { address, code: format!("{} {}", code[0], code[1]) })
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_half_files_go_with_a_removed_download() {
        let files = serde_json::json!([{ "path": r"C:\d\film.mkv" }, { "path": "" }]);
        let paths = |status: &str| super::unfinished_paths(&serde_json::json!({ "status": status, "files": files }));
        assert!(paths("complete").is_empty());
        assert!(super::unfinished_paths(&serde_json::json!({})).is_empty());
        let half: Vec<_> = paths("removed").iter().flat_map(|p| super::partial_files(p)).collect();
        assert_eq!(half, [std::path::PathBuf::from(r"C:\d\film.mkv.mdm.part"), std::path::PathBuf::from(r"C:\d\film.mkv.mdm.json")]);
    }

    #[test]
    fn sorts_rules_and_totals() {
        assert_eq!(super::category_of("a.MKV"), Some("Video"));
        assert_eq!(super::category_of("x.torrent"), None);
        let rules = [super::SiteRule { host: "example.com".into(), split: 2, limit: 0 }];
        assert!(super::rule_for(&rules, "https://dl.example.com/a").is_some());
        assert!(super::rule_for(&rules, "https://notexample.com/a").is_none());
        assert_eq!(super::magnet_name("magnet:?xt=urn:btih:A&dn=My+Game"), "My Game");
        let day = 86_400;
        assert_eq!(super::totals(&format!("{} 5 a\n{} 7 b\nbroken\n", 100 * day, 80 * day), 100 * day), [(1, 5), (1, 5), (2, 12), (2, 12)]);
    }

    #[test]
    fn bridge_passes_bytes_both_ways() {
        use std::io::{Read, Write};
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let target = server.local_addr().unwrap();
        std::thread::spawn(move || {
            let (mut c, _) = server.accept().unwrap();
            let mut b = [0; 4];
            c.read_exact(&mut b).unwrap();
            c.write_all(&b).unwrap();
        });
        let front = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = front.local_addr().unwrap();
        super::bridge(front, target, |_| true);
        let mut c = std::net::TcpStream::connect(addr).unwrap();
        c.write_all(b"ping").unwrap();
        let mut got = Vec::new();
        c.read_to_end(&mut got).unwrap();
        assert_eq!(got, b"ping");
    }

    #[test]
    fn a_frozen_tool_waits_then_finishes() {
        let mut child = std::process::Command::new("cmd").args(["/c", "ping -n 3 127.0.0.1 >nul"]).spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(500));
        super::suspend_tree(child.id(), true);
        std::thread::sleep(std::time::Duration::from_secs(4));
        assert!(child.try_wait().unwrap().is_none(), "it kept running while frozen");
        super::suspend_tree(child.id(), false);
        assert!(child.wait().unwrap().success());
    }

    #[test]
    fn folder_names_proxies_and_copied_links() {
        assert_eq!(super::folder_name(" ..\\a:b? "), Some("ab".into()));
        assert_eq!(super::folder_name(".."), None);
        assert_eq!(super::proxy_address("http://10.0.0.2:8080/"), Some("10.0.0.2:8080".into()));
        assert_eq!(super::proxy_address("socks5://x:1"), None);
        assert_eq!(super::proxy_address("u:p@host:1"), None);
        assert!(super::downloadable("https://a.com/x.zip").is_some());
        assert!(super::downloadable("https://a.com/page").is_none());
        assert!(super::downloadable("see https://a.com/x.zip").is_none());
    }

    #[test]
    fn the_relay_keeps_to_the_speed() {
        use std::io::{Read, Write};
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = server.local_addr().unwrap().to_string();
        std::thread::spawn(move || {
            let (mut c, _) = server.accept().unwrap();
            let mut b = [0; 4];
            c.read_exact(&mut b).unwrap();
            c.write_all(&vec![7; 400_000]).unwrap();
        });
        let relay = super::relay(200_000, None).unwrap();
        let mut c = std::net::TcpStream::connect(("127.0.0.1", relay.port)).unwrap();
        c.write_all(format!("CONNECT {address} HTTP/1.1\r\n\r\n").as_bytes()).unwrap();
        let mut head = vec![0; "HTTP/1.1 200 Connection established\r\n\r\n".len()];
        c.read_exact(&mut head).unwrap();
        let start = std::time::Instant::now();
        c.write_all(b"send").unwrap();
        let mut got = Vec::new();
        c.read_to_end(&mut got).unwrap();
        assert_eq!(got.len(), 400_000);
        assert!(start.elapsed().as_secs_f64() > 1.5, "too fast: {:?}", start.elapsed());
    }

    #[test]
    fn start_times_and_virus_verdicts() {
        assert_eq!(super::seconds_until(601, 600, 30), 30);
        assert_eq!(super::seconds_until(600, 600, 0), 86_400);
        assert_eq!(super::seconds_until(0, 1439, 0), 60);
        let v = serde_json::json!({ "data": { "attributes": { "last_analysis_stats": { "malicious": 2, "undetected": 60 } } } });
        assert!(super::vt_verdict(&v).contains("62 motordan 2"));
        assert!(super::free_space(std::path::Path::new("C:\\olmayan\\klasor")).is_some_and(|f| f > 0));
    }

    #[test]
    fn finds_countries() {
        let mut table = std::io::Cursor::new([&[0, 0, 0, 0][..], b"ZZ", &[1, 0, 0, 0], b"AU", &[5, 0, 0, 0], b"DE"].concat());
        let mut at = |a, b| super::country_in(&mut table, std::net::Ipv4Addr::new(a, b, 0, 1));
        assert_eq!(at(0, 0), None);
        assert_eq!(at(1, 9).as_deref(), Some("AU"));
        assert_eq!(at(200, 0).as_deref(), Some("DE"));
    }

    #[test]
    fn a_torrent_name_stays_inside_downloads() {
        let base = std::path::Path::new(r"C:\nowhere-portik");
        for name in [r"\\host\share\x", r"..\..\Windows", r"C:\Windows"] {
            assert!(super::free_dir(base, name).starts_with(base), "{name}");
        }
    }

    #[test]
    fn reads_torrent_files() {
        let t = b"d8:announce3:x:y4:infod5:filesld6:lengthi5e4:pathl1:aeed6:lengthi7e4:pathl3:sub1:beee4:name4:Test12:piece lengthi16384e6:pieces0:ee";
        let (name, files) = super::torrent_files(t).unwrap();
        assert_eq!(name, "Test");
        assert_eq!(files, [("a".to_string(), 5), ("sub/b".to_string(), 7)]);
        assert!(super::torrent_files(b"not a torrent").is_none());
        assert!(super::torrent_files(&vec![b'l'; 1_000_000]).is_none());
    }

    #[test]
    fn finds_links() {
        let base = reqwest::Url::parse("https://example.com/dir/page.html").unwrap();
        let html = r#"<a href="a.zip">x</a> <img src='/p/b.PNG'> <a href="https://other.org/c.mp4?x=1&amp;y=2#t">v</a> see https://example.com/d.pdf, ok <a href="page2.html">n</a>"#;
        let urls: Vec<String> = super::links_in(html, Some(&base)).iter().filter(|u| super::kind_of(u.path()).is_some()).map(|u| u.to_string()).collect();
        assert_eq!(urls, ["https://example.com/dir/a.zip", "https://other.org/c.mp4?x=1&y=2", "https://example.com/p/b.PNG", "https://example.com/d.pdf"]);
        let page = r#"<p>Torrent - <a href="https://zovo.to/abc" target="_blank">Click <b>Here</b></a> <a href="/local">x</a></p> magnet:?xt=urn:btih:AAAA&amp;dn=Some+Game&amp;tr=udp"#;
        let a = super::anchors(page, &base);
        assert_eq!((a[0].0.as_str(), a[0].1.as_str()), ("https://zovo.to/abc", "Click Here"));
        assert_eq!(super::magnets_in(page)[0], ("magnet:?xt=urn:btih:AAAA&dn=Some+Game&tr=udp".to_string(), "Some Game".to_string()));
        assert_eq!(super::kind_of("/x/y.MKV"), Some("video"));
        assert_eq!(super::kind_of("/x/y"), None);
    }

    #[test]
    fn a_hostile_page_is_read_quickly() {
        let base = reqwest::Url::parse("https://example.com/").unwrap();
        let start = std::time::Instant::now();
        for piece in ["<a ", "<a href='x'>", "http://", "http://[", "magnet:?", "href='", "src=\"a\" "] {
            let page = piece.repeat(2_000_000 / piece.len());
            assert!(super::links_in(&page, Some(&base)).len() <= super::MAX_LINKS);
            assert!(super::anchors(&page, &base).len() <= super::MAX_LINKS);
            assert!(super::magnets_in(&page).len() <= super::MAX_GRAB);
        }
        assert!(start.elapsed().as_secs() < 30, "{:?}", start.elapsed());
    }

    #[test]
    fn a_silent_connection_is_closed() {
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let _quiet = std::net::TcpStream::connect(server.local_addr().unwrap()).unwrap();
        let (mut from, _) = server.accept().unwrap();
        let mut to = from.try_clone().unwrap();
        let idle = std::time::Duration::from_millis(200);
        from.set_read_timeout(Some(idle)).unwrap();
        let start = std::time::Instant::now();
        super::copy_until_idle(&mut from, &mut to, &std::sync::Mutex::new(start), idle);
        assert!(start.elapsed().as_secs() < 5);
    }

    #[test]
    fn scheduler_windows() {
        let m = |s| super::minutes(s).unwrap();
        assert_eq!(m("03:30"), 210);
        assert!(super::minutes("24:00").is_none() && super::minutes("x").is_none());
        assert!(super::in_window(m("03:00"), Some(m("07:00")), m("05:00")));
        assert!(!super::in_window(m("03:00"), Some(m("07:00")), m("08:00")));
        // across midnight
        assert!(super::in_window(m("23:00"), Some(m("06:00")), m("01:00")));
        assert!(super::in_window(m("23:00"), Some(m("06:00")), m("23:30")));
        assert!(!super::in_window(m("23:00"), Some(m("06:00")), m("12:00")));
        // no stop time: 8 hours
        assert!(super::in_window(m("03:00"), None, m("10:00")));
        assert!(!super::in_window(m("03:00"), None, m("12:00")));
    }

    #[test]
    fn tells_video_pages_from_files() {
        for u in ["https://www.youtube.com/watch?v=abc", "https://youtu.be/abc", "https://m.youtube.com/shorts/x", "https://vimeo.com/1"] {
            assert!(super::is_video_page(u), "{u}");
        }
        for u in ["https://example.com/a.zip", "https://youtube.com/", "https://notyoutube.com/watch"] {
            assert!(!super::is_video_page(u), "{u}");
        }
    }

    #[test]
    fn reads_the_address_and_code_from_the_pair_text() {
        let p = super::pairing_from("Open https://127.0.0.1:8463/ on the phone (or scan the code above),\nthen enter the code 1037 1606 (it works once, for 10 minutes).").unwrap();
        assert_eq!((p.address.as_str(), p.code.as_str()), ("https://127.0.0.1:8463/", "1037 1606"));
        assert!(super::pairing_from("nothing here").is_none());
    }

    #[test]
    fn only_download_addresses_are_handed_to_the_engine() {
        assert!(super::is_address("HTTPS://example.com/a.zip"));
        assert!(super::is_address("magnet:?xt=urn:btih:abc"));
        assert!(!super::is_address("C:\\a.exe"));
        assert!(!super::is_address("file:///c:/a"));
    }
}
