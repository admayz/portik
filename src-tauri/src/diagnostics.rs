use std::fs::{self, OpenOptions};
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Manager};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const MAX_LOG_BYTES: u64 = 1_000_000;
const LOG_FILE: &str = "portik.log";
const REPORT_FILE: &str = "diagnostics.txt";
const HITBOX_INTERVAL_MS: i64 = 250;
const SESSION_FILE: &str = "session.flag";

static LOG_DIR: OnceLock<PathBuf> = OnceLock::new();
static LOG_LOCK: Mutex<()> = Mutex::new(());
static HITBOX_LOGGING: AtomicBool = AtomicBool::new(false);
static LAST_HITBOX_MS: [AtomicI64; 2] = [AtomicI64::new(0), AtomicI64::new(0)];

pub static HOOK_EVENTS: AtomicI64 = AtomicI64::new(0);
pub static HOOK_LAST_EVENT_MS: AtomicI64 = AtomicI64::new(0);

pub fn init() {
    let Ok(appdata) = std::env::var("APPDATA") else { return };
    let dir = PathBuf::from(appdata).join("com.admayz.portik").join("logs");
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    let _ = LOG_DIR.set(dir);
    install_panic_hook();
    log(&format!(
        "---- Portik {} starting (pid {}) ----",
        env!("CARGO_PKG_VERSION"),
        std::process::id()
    ));
    check_previous_session();
}

/// "pid started last_alive" as written by `heartbeat`, split into its parts.
fn parse_session(text: &str) -> (String, Option<i64>, Option<i64>) {
    let mut it = text.split_whitespace();
    let pid = it.next().unwrap_or("?").to_string();
    let started = it.next().and_then(|s| s.parse().ok());
    let alive = it.next().and_then(|s| s.parse().ok());
    (pid, started, alive)
}

fn clock(ts: Option<i64>) -> String {
    use chrono::TimeZone;
    ts.and_then(|t| chrono::Local.timestamp_opt(t, 0).single()).map(|d| d.format("%Y-%m-%d %H:%M:%S").to_string()).unwrap_or_else(|| "?".into())
}

/// A leftover session file means the last run never reached a clean exit: it was killed, lost with the system or crashed
/// without a panic. The last heartbeat says roughly when. Then this run takes the file over.
fn check_previous_session() {
    let Some(dir) = LOG_DIR.get() else { return };
    let path = dir.join(SESSION_FILE);
    if let Ok(text) = fs::read_to_string(&path) {
        let (pid, started, alive) = parse_session(&text);
        log(&format!(
            "previous run (pid {pid}, started {}) did not exit cleanly; last seen alive at {}. No clean-exit line and no panic were logged, so it was killed from outside, crashed natively or was lost with the system",
            clock(started),
            clock(alive)
        ));
        crate::fps::stop_session(); // a killed run may have left its trace on
    }
    let now = chrono::Local::now().timestamp();
    let _ = fs::write(&path, format!("{} {now} {now}
", std::process::id()));
}

/// Rewrites the session file with the current time, so an abrupt end can be dated to within half a minute.
pub fn heartbeat() {
    static LAST: AtomicI64 = AtomicI64::new(0);
    let now = chrono::Local::now().timestamp();
    if now - LAST.load(Ordering::Relaxed) < 30 {
        return;
    }
    LAST.store(now, Ordering::Relaxed);
    let Some(dir) = LOG_DIR.get() else { return };
    let path = dir.join(SESSION_FILE);
    if let Ok(text) = fs::read_to_string(&path) {
        let (pid, started, _) = parse_session(&text);
        if pid == std::process::id().to_string() {
            let _ = fs::write(&path, format!("{pid} {} {now}
", started.unwrap_or(now)));
        }
    }
}

/// Every deliberate way out of the app calls this, so a missing line in the log means the run did not end by choice.
pub fn clean_exit(reason: &str) {
    log(&format!("exit: {reason}"));
    crate::fps::shutdown();
    if let Some(dir) = LOG_DIR.get() {
        let _ = fs::remove_file(dir.join(SESSION_FILE));
    }
}

#[cfg(test)]
mod session_tests {
    #[test]
    fn parses_the_session_file() {
        assert_eq!(super::parse_session("123 1000 1500
"), ("123".to_string(), Some(1000), Some(1500)));
        assert_eq!(super::parse_session("").0, "?");
        assert_eq!(super::parse_session("7 x").1, None);
    }
}

#[cfg(test)]
mod report_tests {
    use super::{hide_home, reported_value};
    use serde_json::json;

    #[test]
    fn what_a_person_typed_is_not_in_the_report() {
        for (key, value) in [
            ("portik-snippets", json!(r#"[{"name":"adres","text":"Gizli Sokak 5"}]"#)),
            ("portik-snippets", json!("Gizli")),
            ("portik-dual-clock-label", json!("Gizli")),
            ("portik-ping-host", json!("Gizli.example.com")),
            ("portik-something-new", json!("Gizli bir yazı")),
            ("portik-something-new", json!(["Gizli"])),
        ] {
            let shown = reported_value(key, &value);
            assert!(!shown.contains("Gizli") && shown.starts_with("(not shown"), "{key}: {shown}");
        }
    }

    #[test]
    fn options_stay_readable() {
        for (key, value) in [
            ("portik-dock-mode", json!("smart")),
            ("portik-dock-enabled", json!(true)),
            ("portik-scale", json!("1.25")),
            ("portik-clipboard-hotkey", json!("Alt+\"")),
            ("portik-dock-mode-by-monitor", json!(r#"{"\\.\DISPLAY1":"fixed"}"#)),
        ] {
            assert_eq!(reported_value(key, &value), value.to_string());
        }
    }

    #[test]
    fn the_user_folder_is_hidden() {
        let home = r"C:\Users\Ali";
        assert_eq!(hide_home(r"exe: c:\users\ali\AppData\portik.exe", home), r"exe: %USERPROFILE%\AppData\portik.exe");
        assert_eq!(hide_home(r#""C:\\Users\\Ali\\x" C:/Users/Ali/y"#, home), r#""%USERPROFILE%\\x" %USERPROFILE%/y"#);
        assert_eq!(hide_home(r"C:\Users\Alice şğ", home), r"C:\Users\Alice şğ");
        assert_eq!(hide_home("same", ""), "same");
    }
}

pub fn log_dir() -> Option<PathBuf> {
    LOG_DIR.get().cloned()
}

pub fn log(msg: &str) {
    let Some(dir) = LOG_DIR.get() else { return };
    let _guard = LOG_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let path = dir.join(LOG_FILE);
    if fs::metadata(&path).map(|m| m.len() > MAX_LOG_BYTES).unwrap_or(false) {
        let _ = fs::rename(&path, dir.join("portik.old.log"));
    }
    if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(&path) {
        let stamp = chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f");
        let _ = writeln!(f, "[{stamp}] {msg}");
    }
}

pub fn watch_main_thread(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(10));
        heartbeat();
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        if app.run_on_main_thread(move || { let _ = tx.send(()); }).is_err() {
            return;
        }
        if let Err(std::sync::mpsc::RecvTimeoutError::Timeout) = rx.recv_timeout(std::time::Duration::from_secs(10)) {
            log("main thread has not responded for 10 s");
            let started = std::time::Instant::now();
            if rx.recv().is_ok() {
                log(&format!("main thread responded again after {} s", 10 + started.elapsed().as_secs()));
            }
        }
    });
}

fn install_panic_hook() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let thread = std::thread::current();
        let name = thread.name().unwrap_or("<unnamed>");
        let backtrace = std::backtrace::Backtrace::force_capture();
        log(&format!("PANIC on thread '{name}': {info}\n{backtrace}"));
        default_hook(info);
    }));
}

pub fn set_hitbox_logging(enabled: bool) {
    HITBOX_LOGGING.store(enabled, Ordering::Relaxed);
    log(&format!("hit-test logging {}", if enabled { "enabled" } else { "disabled" }));
}

pub fn hitbox_logging() -> bool {
    HITBOX_LOGGING.load(Ordering::Relaxed)
}

pub fn hitbox_log(slot: usize, now_ms: i64, line: impl FnOnce() -> String) {
    if !hitbox_logging() {
        return;
    }
    if now_ms - LAST_HITBOX_MS[slot].load(Ordering::Relaxed) < HITBOX_INTERVAL_MS {
        return;
    }
    LAST_HITBOX_MS[slot].store(now_ms, Ordering::Relaxed);
    log(&line());
}

fn run_hidden(program: &str, args: &[&str]) -> Option<String> {
    std::process::Command::new(program)
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
}

fn reg_value(key: &str, name: &str) -> Option<String> {
    let out = run_hidden("reg", &["query", key, "/v", name])?;
    out.lines()
        .find(|l| l.trim_start().starts_with(name))
        .and_then(|l| l.split_whitespace().last())
        .map(str::to_string)
}

fn windows_version() -> String {
    const KEY: &str = r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion";
    let name = reg_value(KEY, "ProductName").unwrap_or_default();
    let display = reg_value(KEY, "DisplayVersion").unwrap_or_default();
    let build = reg_value(KEY, "CurrentBuildNumber").unwrap_or_default();
    let ubr = reg_value(KEY, "UBR")
        .and_then(|v| u32::from_str_radix(v.trim_start_matches("0x"), 16).ok())
        .map(|v| v.to_string())
        .unwrap_or_default();
    format!("{name} {display} (build {build}.{ubr})")
}

fn gpu_names() -> String {
    run_hidden("powershell", &["-NoProfile", "-Command", "(Get-CimInstance Win32_VideoController).Name -join ', '"])
        .map(|s| s.trim().to_string())
        .unwrap_or_default()
}

fn running_conflicts() -> String {
    const WATCH: [&str; 9] = [
        "razer", "rzsynapse", "synapse", "logi", "lghub", "autohotkey", "powertoys", "displayfusion", "actualtools",
    ];
    let Some(out) = run_hidden("tasklist", &["/FO", "CSV", "/NH"]) else { return String::new() };
    let mut found: Vec<String> = out
        .lines()
        .filter_map(|l| l.split(',').next())
        .map(|n| n.trim_matches('"').to_string())
        .filter(|n| {
            let low = n.to_lowercase();
            WATCH.iter().any(|w| low.contains(w))
        })
        .collect();
    found.sort();
    found.dedup();
    found.join(", ")
}

fn sensitive_key(key: &str) -> bool {
    let k = key.to_lowercase();
    ["caldav", "ics", "token", "password", "email", "account", "url", "location", "weather", "streams"]
        .iter()
        .any(|s| k.contains(s))
}

/// Lists that hold only Portik's own names and positions. Every other list or text is reported by its length alone.
const PLAIN_LISTS: [&str; 8] = [
    "portik-panel-order",
    "portik-panels-hidden",
    "portik-dock-layout",
    "portik-cc-layout",
    "portik-dock-menu-items",
    "portik-dock-mode-by-monitor",
    "portik-notch-mode-by-monitor",
    "portik-widgets",
];

/// A setting as the report shows it. People paste the report into public issues, so a value is shown only when it
/// looks like a switch, a number or a short option; what a person typed (saved snippets, names) never is.
fn reported_value(key: &str, value: &serde_json::Value) -> String {
    use serde_json::Value;
    let text = match value {
        Value::Null | Value::Bool(_) | Value::Number(_) => return value.to_string(),
        Value::String(s) => s.clone(),
        other => other.to_string(),
    };
    let k = key.to_lowercase();
    let personal = ["snippet", "note", "label", "host", "name", "folder", "hidden", "search-shortcut"].iter().any(|s| k.contains(s));
    let option = text.len() <= 40 && text.chars().all(|c| c.is_ascii_alphanumeric() || "-_.+#%:/".contains(c));
    let own = PLAIN_LISTS.contains(&key) || k.ends_with("-hotkey") || k.ends_with("-monitor-id");
    if own || (option && !personal) {
        value.to_string()
    } else {
        format!("(not shown, {} characters)", text.chars().count())
    }
}

/// The user's folder carries their name: written as %USERPROFILE%, also with doubled or forward slashes.
fn hide_home(text: &str, home: &str) -> String {
    if home.len() < 4 {
        return text.to_string();
    }
    let same = |c: char| if c == '/' { '\\' } else { c.to_ascii_lowercase() };
    let home: Vec<char> = home.trim_end_matches(['\\', '/']).chars().map(same).collect();
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut i = 0;
    while i < chars.len() {
        let (mut at, mut matched) = (i, 0);
        while matched < home.len() && at < chars.len() && same(chars[at]) == home[matched] {
            at += 1;
            if home[matched] == '\\' && chars.get(at) == Some(&'\\') {
                at += 1;
            }
            matched += 1;
        }
        // "C:\Users\Ali" must not match the start of "C:\Users\Alice".
        if matched == home.len() && !chars.get(at).is_some_and(|c| c.is_alphanumeric()) {
            out.push_str("%USERPROFILE%");
            i = at;
        } else {
            out.push(chars[i]);
            i += 1;
        }
    }
    out
}

fn settings_snapshot() -> String {
    let Some(cache) = crate::state::SETTINGS_CACHE.get() else { return "(settings not loaded)".into() };
    let Ok(guard) = cache.lock() else { return "(settings locked)".into() };
    let mut keys: Vec<&String> = guard.keys().filter(|k| !sensitive_key(k)).collect();
    keys.sort();
    keys.iter().map(|k| format!("  {k} = {}", reported_value(k, &guard[*k]))).collect::<Vec<_>>().join("\n")
}

fn tail(max_bytes: usize) -> String {
    let Some(dir) = LOG_DIR.get() else { return String::new() };
    let Ok(text) = fs::read_to_string(dir.join(LOG_FILE)) else { return String::new() };
    if text.len() <= max_bytes {
        return text;
    }
    let mut start = text.len() - max_bytes;
    while !text.is_char_boundary(start) {
        start += 1;
    }
    text[start..].to_string()
}

fn window_report(app: &AppHandle) -> String {
    let mut out = String::new();
    for (label, win) in app.webview_windows() {
        if !matches!(label.as_str(), "main" | "dock" | "overlay") && !label.starts_with("main-") && !label.starts_with("dock-") {
            continue;
        }
        let pos = win.outer_position().map(|p| format!("{},{}", p.x, p.y)).unwrap_or_else(|_| "?".into());
        let size = win.outer_size().map(|s| format!("{}x{}", s.width, s.height)).unwrap_or_else(|_| "?".into());
        let scale = win.scale_factor().unwrap_or(0.0);
        let visible = win.is_visible().unwrap_or(false);
        out.push_str(&format!("  {label}: pos={pos} size={size} scale={scale} visible={visible}\n"));
    }
    if let Ok(m) = crate::state::dock_rects().lock() {
        for (label, r) in m.iter() {
            out.push_str(&format!("  reported dock rect [{label}]: x={} y={} w={} h={}\n", r.x, r.y, r.width, r.height));
        }
    }
    if let Ok(m) = crate::state::notch_rects().lock() {
        for (label, r) in m.iter() {
            out.push_str(&format!("  reported notch rect [{label}]: x={} y={} w={} h={}\n", r.x, r.y, r.width, r.height));
        }
    }
    out
}

fn monitor_report(app: &AppHandle) -> String {
    let Ok(monitors) = app.available_monitors() else { return "  (unavailable)\n".into() };
    monitors
        .iter()
        .map(|m| {
            let p = m.position();
            let s = m.size();
            format!("  {} {}x{} at {},{} scale={}\n", m.name().cloned().unwrap_or_default(), s.width, s.height, p.x, p.y, m.scale_factor())
        })
        .collect()
}

pub fn build_report(app: &AppHandle) -> String {
    let exe = std::env::current_exe().map(|p| p.display().to_string()).unwrap_or_default();
    let now = crate::services::now_ms();
    let last = HOOK_LAST_EVENT_MS.load(Ordering::Relaxed);
    let hook_age = if last == 0 { "never".to_string() } else { format!("{}ms ago", now - last) };

    let report = format!(
        "Portik diagnostics\n\
         ==================\n\
         Portik: {version}\n\
         Windows: {windows}\n\
         WebView2: {webview}\n\
         GPU: {gpu}\n\
         Executable: {exe}\n\
         Elevated: {elevated}\n\
         Possibly conflicting apps running: {conflicts}\n\n\
         Monitors:\n{monitors}\n\
         Mouse hook: {events} events, last {hook_age}\n\
         {worker}\n\n\
         Windows:\n{windows_info}\n\
         Settings:\n{settings}\n\n\
         Recent log:\n{log}\n",
        version = env!("CARGO_PKG_VERSION"),
        windows = windows_version(),
        webview = tauri::webview_version().unwrap_or_else(|_| "unknown".into()),
        gpu = gpu_names(),
        exe = exe,
        elevated = crate::native_uninstall::is_elevated(),
        conflicts = { let c = running_conflicts(); if c.is_empty() { "none detected".into() } else { c } },
        monitors = monitor_report(app),
        events = HOOK_EVENTS.load(Ordering::Relaxed),
        hook_age = hook_age,
        worker = crate::services::mouse_worker_report(),
        windows_info = window_report(app),
        settings = settings_snapshot(),
        log = tail(24_000),
    );
    let report = hide_home(&report, &std::env::var("USERPROFILE").unwrap_or_default());

    if let Some(dir) = LOG_DIR.get() {
        let _ = fs::write(dir.join(REPORT_FILE), &report);
    }
    report
}
