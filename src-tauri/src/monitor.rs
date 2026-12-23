//! Light background monitor: every 5 s it keeps CPU, RAM, GPU, disk, network, CPU clock and temperature for the last
//! six hours, and writes an *event with its cause* when something stands out (a RAM jump and who grew, a hot CPU
//! throttling, a nearly full disk, an FPS drop and what was busy at that moment). In a full-screen game it does only
//! cheap work (the graphics card is read through NVML, the process list only when something went wrong), so the
//! monitor itself cannot be what makes the game stutter. Events are kept on disk, so a restart does not lose them.
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::sync::atomic::Ordering;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const SAMPLE_SECS: u64 = 5;
const PROCESS_SECS: u64 = 15;
const KEEP_SAMPLES: usize = 4320; // six hours
const KEEP_EVENTS: usize = 300;

#[derive(Serialize, Clone)]
pub struct Sample {
    t: i64,
    cpu: u32,
    ram: u32,
    ram_mb: u32,
    gpu: Option<u32>,
    disk_gb: u64,
    down: u64,
    up: u64,
    ghz: Option<f32>,
    temp: Option<f32>,
    fps: Option<u32>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Event {
    t: i64,
    kind: String,
    title: String,
    detail: String,
}

#[derive(Serialize, Clone, Default)]
pub struct ProcRow {
    name: String,
    cpu: f32,
    ram_mb: u64,
}

#[derive(Serialize, Clone, Default)]
pub struct Top {
    cpu: Vec<ProcRow>,
    ram: Vec<ProcRow>,
}

/// One game session: what the "Oyun özeti" widget shows. Only sessions of two minutes or more are kept.
#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Game {
    name: String,
    start: i64,
    end: i64,
    secs: u32,
    fps_sum: u64,
    stutters: u32,
    worst: Option<u32>,
    cpu_temp: Option<f32>,
    gpu_temp: Option<u32>,
    held: Vec<String>,
    #[serde(skip_deserializing)]
    live: bool,
}

const MIN_GAME_SECS: u32 = 120;
// Full-screen video in a browser also presents frames, but is not a game.
const NOT_GAMES: [&str; 7] = ["chrome", "msedge", "brave", "firefox", "zen", "opera", "vlc"];

impl Game {
    /// One second of play. A different program, or a two minute pause, starts a new session.
    fn tick(current: &mut Option<Game>, name: &str, fps: u32, now: i64) {
        if current.as_ref().map_or(true, |g| g.name != name || now - g.end > 120_000) {
            *current = Some(Game { name: name.to_string(), start: now, ..Game::default() });
        }
        if let Some(g) = current {
            g.end = now;
            g.secs += 1;
            g.fps_sum += fps as u64;
        }
    }
}

#[derive(Default)]
struct St {
    game: Option<Game>,
    last_game: Option<Game>,
    samples: VecDeque<Sample>,
    events: VecDeque<Event>,
    snaps: VecDeque<(i64, HashMap<String, u64>)>, // when, working set MB by exe name
    top: Top,
    cooldown: HashMap<String, i64>,
    file: Option<std::path::PathBuf>,
}

static ST: Mutex<Option<St>> = Mutex::new(None);

fn with<R>(f: impl FnOnce(&mut St) -> R) -> R {
    let mut g = ST.lock().unwrap_or_else(|e| e.into_inner());
    f(g.get_or_insert_with(St::default))
}

fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

// ── Detection rules (pure, so they can be tested) ───────────────────────────────

/// MB the RAM grew by within the last minute, when that is a jump worth explaining.
fn ram_jump(used_now_mb: u32, used_before_mb: u32) -> Option<u32> {
    (used_now_mb >= used_before_mb + 1500).then(|| used_now_mb - used_before_mb)
}

/// The app whose memory grew the most between two snapshots (MB), if it grew meaningfully.
fn biggest_growth(before: &HashMap<String, u64>, now: &HashMap<String, u64>) -> Option<(String, u64)> {
    now.iter()
        .filter_map(|(n, v)| v.checked_sub(*before.get(n).unwrap_or(&0)).map(|g| (n.clone(), g)))
        .filter(|(_, g)| *g >= 200)
        .max_by_key(|(_, g)| *g)
}

fn cpu_sustained(recent: &[u32]) -> bool {
    recent.len() >= 4 && recent[recent.len() - 4..].iter().all(|c| *c >= 85)
}

/// Clock well under the base speed while busy and hot: the CPU is slowing itself down.
fn throttled(ghz: f32, base_mhz: u32, cpu: u32, temp: f32) -> bool {
    ghz * 1000.0 < base_mhz as f32 * 0.7 && cpu >= 60 && temp >= 80.0
}

/// Menus and loading screens run uncapped at several hundred frames; that is not the rate the game is played at, so
/// nothing above this counts as "normal": after a 500 fps menu, playing at 100 is not a drop.
const SMOOTH_FPS: f32 = 120.0;

fn fps_dip(ema: f32, fps: u32) -> bool {
    ema >= 40.0 && (fps as f32) < ema.min(SMOOTH_FPS) * 0.45
}

/// Seconds the rate has to stay down before it counts: single slow seconds (a cut, a menu) are not a stutter.
const DIP_SECS: u32 = 3;

#[derive(Default)]
struct Dip {
    ema: Option<f32>,
    secs: u32,
    low: u32,
}

enum DipStep {
    Calm,
    Started,
    Confirmed,
    Ended { from: f32, low: u32, secs: u32 },
}

impl Dip {
    /// One FPS reading per second. The average is frozen during a dip so the dip cannot become the new normal; after
    /// two minutes it is accepted as the new rate (a frame cap was turned on, say).
    fn step(&mut self, fps: u32) -> DipStep {
        let ema = *self.ema.get_or_insert(fps as f32);
        if fps_dip(ema, fps) && self.secs < 120 {
            self.secs += 1;
            self.low = if self.secs == 1 { fps } else { self.low.min(fps) };
            return match self.secs {
                1 => DipStep::Started,
                DIP_SECS => DipStep::Confirmed,
                _ => DipStep::Calm,
            };
        }
        let (secs, low) = (std::mem::take(&mut self.secs), self.low);
        self.ema = Some(if secs >= 120 { fps as f32 } else { ema * 0.92 + fps as f32 * 0.08 });
        if secs >= DIP_SECS { DipStep::Ended { from: ema, low, secs } } else { DipStep::Calm }
    }
}

// NVML clock reasons that mean the card is being held back for a bad reason (the ordinary power limit is not one).
const BAD_REASONS: [(u64, &str); 4] = [(0x80, "güç freni"), (0x40, "donanım ısı kısması"), (0x20, "ısı kısması"), (0x08, "donanım yavaşlatması")];

fn throttle_names(reasons: u64) -> Vec<&'static str> {
    BAD_REASONS.iter().filter(|(bit, _)| reasons & bit != 0).map(|(_, n)| *n).collect()
}

fn save_game(s: &St) {
    if let (Some(path), Some(g)) = (&s.file, &s.last_game) {
        if let Ok(json) = serde_json::to_vec(g) {
            let _ = crate::utils::write_atomic(&path.with_file_name("monitor-game.json"), &String::from_utf8_lossy(&json));
        }
    }
}

fn save(s: &St) {
    if let Some(path) = &s.file {
        let list: Vec<&Event> = s.events.iter().collect();
        if let Ok(json) = serde_json::to_vec(&list) {
            let _ = crate::utils::write_atomic(path, &String::from_utf8_lossy(&json));
        }
    }
}

fn push_event(kind: &str, title: String, detail: String, cooldown_s: i64) {
    let t = now_ms();
    with(|s| {
        if s.cooldown.get(kind).is_some_and(|last| t - last < cooldown_s * 1000) {
            return;
        }
        s.cooldown.insert(kind.to_string(), t);
        s.events.push_front(Event { t, kind: kind.to_string(), title, detail });
        s.events.truncate(KEEP_EVENTS);
        save(s);
    });
}

// ── Readings ────────────────────────────────────────────────────────────────────

fn system_cpu(prev: &mut Option<(u64, u64, u64)>) -> u32 {
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::System::Threading::GetSystemTimes;
    let (mut i, mut k, mut u) = (FILETIME::default(), FILETIME::default(), FILETIME::default());
    if unsafe { GetSystemTimes(Some(&mut i), Some(&mut k), Some(&mut u)) }.is_err() {
        return 0;
    }
    let f = |x: FILETIME| ((x.dwHighDateTime as u64) << 32) | x.dwLowDateTime as u64;
    let now = (f(i), f(k), f(u));
    let pct = prev
        .map(|p| {
            let (di, dk, du) = (now.0 - p.0, now.1 - p.1, now.2 - p.2);
            let total = dk + du;
            if total == 0 { 0 } else { (((total - di.min(total)) as f64 / total as f64) * 100.0).round() as u32 }
        })
        .unwrap_or(0);
    *prev = Some(now);
    pct
}

fn memory() -> (u32, u32) {
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut m = MEMORYSTATUSEX { dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    if unsafe { GlobalMemoryStatusEx(&mut m) }.is_err() {
        return (0, 0);
    }
    (m.dwMemoryLoad, ((m.ullTotalPhys - m.ullAvailPhys) / 1048576) as u32)
}

struct ProcPrev {
    at: Instant,
    ticks: HashMap<u32, u64>,
}

/// CPU % and working set per exe name (browsers and Electron apps run many processes).
fn processes(prev: &mut Option<ProcPrev>) -> (Top, HashMap<String, u64>) {
    use windows::Win32::Foundation::{CloseHandle, FILETIME};
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use windows::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
    use windows::Win32::System::Threading::{GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    let ncpu = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1) as f64;
    let now = Instant::now();
    let mut ticks: HashMap<u32, u64> = HashMap::new();
    let mut by: HashMap<String, (f64, u64)> = HashMap::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return (Top::default(), HashMap::new()) };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut ok = Process32FirstW(snap, &mut e).is_ok();
        while ok {
            let pid = e.th32ProcessID;
            let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
            let name = String::from_utf16_lossy(&e.szExeFile[..len]);
            let name = name.trim_end_matches(".exe").to_string();
            if pid != 0 && !name.eq_ignore_ascii_case("system idle process") {
                if let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                    let (mut c, mut x, mut k, mut u) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
                    let mut cpu = 0.0;
                    if GetProcessTimes(h, &mut c, &mut x, &mut k, &mut u).is_ok() {
                        let t = |f: FILETIME| ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64;
                        let total = t(k) + t(u);
                        ticks.insert(pid, total);
                        if let Some(p) = prev.as_ref() {
                            let secs = now.duration_since(p.at).as_secs_f64().max(0.001);
                            cpu = p.ticks.get(&pid).map(|o| (total.saturating_sub(*o) as f64 / 1e7) / secs / ncpu * 100.0).unwrap_or(0.0);
                        }
                    }
                    let mut mc = PROCESS_MEMORY_COUNTERS { cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32, ..Default::default() };
                    let ws = if GetProcessMemoryInfo(h, &mut mc, mc.cb).is_ok() { mc.WorkingSetSize as u64 } else { 0 };
                    let entry = by.entry(name).or_insert((0.0, 0));
                    entry.0 += cpu;
                    entry.1 += ws;
                    let _ = CloseHandle(h);
                }
            }
            ok = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    *prev = Some(ProcPrev { at: now, ticks });
    let rows: Vec<ProcRow> = by.iter().map(|(n, (c, w))| ProcRow { name: n.clone(), cpu: *c as f32, ram_mb: w / 1048576 }).collect();
    let mut cpu_sorted = rows.clone();
    cpu_sorted.sort_by(|a, b| b.cpu.partial_cmp(&a.cpu).unwrap_or(std::cmp::Ordering::Equal));
    cpu_sorted.truncate(6);
    let mut ram_sorted = rows;
    ram_sorted.sort_by_key(|r| std::cmp::Reverse(r.ram_mb));
    ram_sorted.truncate(8);
    (Top { cpu: cpu_sorted, ram: ram_sorted }, by.into_iter().map(|(n, (_, w))| (n, w / 1048576)).collect())
}

fn names(rows: &[ProcRow], n: usize, with_cpu: bool) -> String {
    rows.iter().take(n).map(|r| if with_cpu { format!("{} %{:.0}", r.name, r.cpu) } else { format!("{} {:.1} GB", r.name, r.ram_mb as f64 / 1024.0) }).collect::<Vec<_>>().join(", ")
}

// ── The loop ────────────────────────────────────────────────────────────────────

pub fn start(data_dir: Option<std::path::PathBuf>) {
    if let Some(file) = data_dir.map(|d| d.join("monitor-events.json")) {
        let old: VecDeque<Event> = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let game = std::fs::read(file.with_file_name("monitor-game.json")).ok().and_then(|b| serde_json::from_slice(&b).ok());
        with(|s| {
            s.events = old;
            s.last_game = game;
            s.file = Some(file);
        });
    }
    std::thread::Builder::new()
        .name("portik-monitor".into())
        .spawn(|| {
            let base_mhz = crate::cpu_info::base_mhz_value();
            let (mut cpu_prev, mut proc_prev) = (None, None);
            let mut net_prev: Option<(u64, u64, Instant)> = None;
            let (mut last_sample, mut last_procs) = (None::<Instant>, None::<Instant>);
            let mut dip = Dip::default();
            let mut fps_now: Option<u32> = None;
            let mut card: Option<crate::nvml::NvidiaLive> = None;
            let mut seen_reasons = 0u64; // every reason seen since the last calm second
            loop {
                std::thread::sleep(Duration::from_secs(1));
                crate::usage::tick();
                crate::input_stats::tick();
                let in_game = crate::state::CURRENT_FOREGROUND_FULLSCREEN.load(Ordering::Relaxed);

                // FPS each second while a full-screen app is in front; the trace itself is started by get_fps.
                if in_game {
                    let f = crate::fps::get_fps();
                    fps_now = f.fps;
                    card = crate::nvml::live();
                    let reasons = card.map_or(0, |c| c.reasons);
                    if dip.secs == 0 {
                        seen_reasons = 0;
                    }
                    seen_reasons |= reasons;
                    let held = throttle_names(reasons);
                    if let (false, Some(c)) = (held.is_empty(), card) {
                        push_event("gpu", format!("Ekran kartı kısıldı: {}", held.join(", ")), format!("GPU {}°C · {} MHz · {} W · yük %{} · FPS {}", c.temp_c, c.mhz, c.watts, c.util, f.fps.map_or("?".into(), |x| x.to_string())), 60);
                    }
                    let game = f.name.as_deref().filter(|n| !NOT_GAMES.iter().any(|b| n.eq_ignore_ascii_case(b)));
                    if let (Some(x), Some(name)) = (f.fps, game) {
                        with(|s| {
                            Game::tick(&mut s.game, name, x, now_ms());
                            if let Some(g) = &mut s.game {
                                g.gpu_temp = g.gpu_temp.max(card.map(|c| c.temp_c));
                                for r in &held {
                                    if !g.held.iter().any(|h| h == r) {
                                        g.held.push(r.to_string());
                                    }
                                }
                            }
                        });
                    }
                    if let Some(x) = f.fps {
                        match dip.step(x) {
                            // Start the clock for per-app CPU, so the list below covers just the seconds of the drop.
                            DipStep::Started => {
                                processes(&mut proc_prev);
                            }
                            DipStep::Confirmed => {
                                with(|s| if let Some(g) = &mut s.game { g.stutters += 1 });
                                fps_dip_event(dip.ema.unwrap_or(0.0), x, card, seen_reasons, &mut proc_prev)
                            }
                            DipStep::Ended { from, low, secs } => with(|s| {
                                if let Some(g) = &mut s.game {
                                    g.worst = Some(g.worst.map_or(low, |w| w.min(low)));
                                }
                                if let Some(e) = s.events.iter_mut().find(|e| e.kind == "fps") {
                                    e.title = format!("FPS {from:.0} → {low} ({secs} sn sürdü)");
                                }
                                save(s);
                            }),
                            DipStep::Calm => {}
                        }
                    }
                } else {
                    dip = Dip::default();
                    fps_now = None;
                    card = None;
                }

                // The heavy part (process list) never runs in a game, only the cheap readings do.
                if !in_game && last_procs.is_none_or(|t| t.elapsed() >= Duration::from_secs(PROCESS_SECS)) {
                    last_procs = Some(Instant::now());
                    let (top, ws) = processes(&mut proc_prev);
                    with(|s| {
                        s.top = top;
                        s.snaps.push_back((now_ms(), ws));
                        while s.snaps.len() > 12 {
                            s.snaps.pop_front();
                        }
                    });
                }

                if last_sample.is_some_and(|t| t.elapsed() < Duration::from_secs(SAMPLE_SECS)) {
                    continue;
                }
                last_sample = Some(Instant::now());
                let cpu = system_cpu(&mut cpu_prev);
                let (ram, ram_mb) = memory();
                let info = crate::cpu_info::snapshot();
                let disk_gb = crate::commands::get_disk_space().unwrap_or(0);
                let (rx, tx) = crate::dock_extras::get_network_totals();
                let (down, up) = match net_prev {
                    Some((prx, ptx, at)) => {
                        let s = at.elapsed().as_secs_f64().max(0.001);
                        (((rx.saturating_sub(prx)) as f64 / s) as u64, ((tx.saturating_sub(ptx)) as f64 / s) as u64)
                    }
                    None => (0, 0),
                };
                net_prev = Some((rx, tx, Instant::now()));
                let sample = Sample { t: now_ms(), cpu, ram, ram_mb, gpu: if in_game { card.map(|c| c.util) } else { crate::gpu::usage() }, disk_gb, down, up, ghz: info.ghz, temp: info.temp_c, fps: fps_now };
                let history: Vec<(u32, u32)> = with(|s| {
                    s.samples.push_back(sample.clone());
                    while s.samples.len() > KEEP_SAMPLES {
                        s.samples.pop_front();
                    }
                    if in_game {
                        if let Some(g) = &mut s.game {
                            if sample.temp.is_some_and(|t| g.cpu_temp.map_or(true, |m| t > m)) {
                                g.cpu_temp = sample.temp;
                            }
                        }
                    }
                    if let Some(g) = s.game.as_ref().filter(|g| g.secs >= MIN_GAME_SECS && sample.t - g.end < 30_000) {
                        s.last_game = Some(g.clone());
                        save_game(s);
                    }
                    s.samples.iter().map(|x| (x.cpu, x.ram_mb)).collect()
                });
                detect(&sample, &history, base_mhz);
            }
        })
        .ok();
}

fn detect(s: &Sample, history: &[(u32, u32)], base_mhz: Option<u32>) {
    // RAM jump within about a minute, with the app that grew.
    if history.len() > 12 {
        let before = history[history.len() - 13].1;
        if let Some(jump) = ram_jump(s.ram_mb, before) {
            let culprit = with(|st| match (st.snaps.front(), st.snaps.back()) {
                (Some(old), Some(new)) if old.0 != new.0 => biggest_growth(&old.1, &new.1),
                _ => None,
            });
            let detail = match culprit {
                Some((n, g)) => format!("En çok büyüyen: {} (+{:.1} GB). RAM şimdi %{}.", n, g as f64 / 1024.0, s.ram),
                None => format!("RAM şimdi %{}; tek bir uygulama öne çıkmadı.", s.ram),
            };
            push_event("ram-jump", format!("RAM bir dakikada {:.1} GB arttı", jump as f64 / 1024.0), detail, 600);
        }
    }
    if s.ram >= 92 {
        let top = with(|st| names(&st.top.ram, 3, false));
        push_event("ram-high", format!("RAM %{} doldu", s.ram), format!("En çok kullananlar: {top}. Bellek dolunca Windows diske yazmaya başlar ve her şey yavaşlar."), 900);
    }
    let cpus: Vec<u32> = history.iter().map(|h| h.0).collect();
    if cpu_sustained(&cpus) {
        let top = with(|st| names(&st.top.cpu, 3, true));
        push_event("cpu-high", format!("İşlemci 20 saniyedir %{} üstünde", 85), format!("En yoğun: {top}."), 600);
    }
    if let (Some(g), Some(t), Some(b)) = (s.ghz, s.temp, base_mhz) {
        if throttled(g, b, s.cpu, t) {
            push_event("thermal", "İşlemci ısındığı için yavaşlıyor olabilir".into(), format!("Hız {:.2} GHz (temel {:.2} GHz), sıcaklık {:.0}°C, yük %{}. Fan temizliği ya da daha serin bir yer yardımcı olur.", g, b as f32 / 1000.0, t, s.cpu), 600);
        }
    }
    if s.disk_gb > 0 && s.disk_gb < 10 {
        push_event("disk", format!("C: sürücüsünde {} GB kaldı", s.disk_gb), "Temizlik sekmesinden güvenle silinebilecekleri görebilirsin.".into(), 6 * 3600);
    }
}

fn fps_dip_event(ema: f32, fps: u32, card: Option<crate::nvml::NvidiaLive>, seen: u64, prev: &mut Option<ProcPrev>) {
    // One process list during the drop (a few ms) to see what was busy; the monitor skips it while gaming otherwise.
    let (top, _) = processes(prev);
    let info = crate::cpu_info::snapshot();
    let load = with(|s| s.samples.back().map(|x| (x.cpu, x.ram)));
    let mut ctx = format!(
        "CPU {} · {} · {} · RAM {}",
        load.map_or("?".into(), |l| format!("%{}", l.0)),
        info.ghz.map_or("? GHz".into(), |g| format!("{g:.2} GHz")),
        info.temp_c.map_or("?°C".into(), |t| format!("{t:.0}°C")),
        load.map_or("?".into(), |l| format!("%{}", l.1)),
    );
    if let Some(c) = card {
        ctx += &format!(" · GPU %{} {}°C {} MHz {} W", c.util, c.temp_c, c.mhz, c.watts);
    }
    let held = throttle_names(seen);
    if !held.is_empty() {
        ctx += &format!(" · Ekran kartı kısıtı: {}", held.join(", "));
    }
    let portik = top.cpu.iter().filter(|r| r.name.eq_ignore_ascii_case("portik") || r.name.eq_ignore_ascii_case("msedgewebview2")).map(|r| r.cpu).sum::<f32>() + 0.0; // an empty sum is -0.0, which prints as "%-0"
    push_event("fps", format!("FPS {:.0} → {}", ema, fps), format!("{ctx}. En yoğun: {}. Portik ve WebView: %{:.0} CPU.", names(&top.cpu, 3, true), portik), 0);
}

// ── Commands ────────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn monitor_history(minutes: u32) -> Vec<Sample> {
    let from = now_ms() - minutes.clamp(1, 360) as i64 * 60_000;
    with(|s| {
        let v: Vec<Sample> = s.samples.iter().filter(|x| x.t >= from).cloned().collect();
        let stride = v.len().div_ceil(240).max(1);
        v.into_iter().step_by(stride).collect()
    })
}

#[tauri::command]
pub fn monitor_events() -> Vec<Event> {
    with(|s| s.events.iter().cloned().collect())
}

/// The running game session once it counts, otherwise the last one.
#[tauri::command]
pub fn monitor_game() -> Option<Game> {
    with(|s| {
        let mut g = s.last_game.clone()?;
        g.live = now_ms() - g.end < 15_000;
        Some(g)
    })
}

#[tauri::command]
pub fn open_assistant_window(app: tauri::AppHandle) {
    crate::on_demand_windows::open(&app, crate::on_demand_windows::ASSISTANT);
}

#[tauri::command]
pub fn monitor_top() -> Top {
    with(|s| s.top.clone())
}

/// Asks Windows to page out the idle part of an app's memory (all its processes), or of every app. The memory comes
/// back when the app needs it, so this frees RAM now but is not a permanent cut.
#[tauri::command]
pub async fn trim_memory(name: Option<String>) -> i64 {
    tauri::async_runtime::spawn_blocking(move || trim(name.as_deref())).await.unwrap_or(0)
}

fn trim(only: Option<&str>) -> i64 {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use windows::Win32::System::ProcessStatus::{EmptyWorkingSet, GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_SET_QUOTA};
    const SKIP: [&str; 8] = ["system", "registry", "smss", "csrss", "wininit", "services", "lsass", "memory compression"];
    let mut freed: i64 = 0;
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return 0 };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut ok = Process32FirstW(snap, &mut e).is_ok();
        while ok {
            let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
            let name = String::from_utf16_lossy(&e.szExeFile[..len]);
            let stem = name.trim_end_matches(".exe").to_lowercase();
            let wanted = match only {
                Some(n) => stem == n.to_lowercase(),
                None => !SKIP.contains(&stem.as_str()),
            };
            if wanted && e.th32ProcessID != std::process::id() {
                if let Ok(h) = OpenProcess(PROCESS_SET_QUOTA | PROCESS_QUERY_INFORMATION, false, e.th32ProcessID) {
                    let ws = |h| {
                        let mut mc = PROCESS_MEMORY_COUNTERS { cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32, ..Default::default() };
                        if GetProcessMemoryInfo(h, &mut mc, mc.cb).is_ok() { mc.WorkingSetSize as i64 } else { 0 }
                    };
                    let before = ws(h);
                    if EmptyWorkingSet(h).is_ok() {
                        freed += before - ws(h);
                    }
                    let _ = CloseHandle(h);
                }
            }
            ok = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    (freed / 1048576).max(0)
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    #[test]
    fn ram_jump_needs_a_real_jump() {
        assert_eq!(super::ram_jump(9000, 7000), Some(2000));
        assert_eq!(super::ram_jump(8000, 7000), None);
    }

    #[test]
    fn finds_the_app_that_grew() {
        let before: HashMap<String, u64> = [("zen".into(), 1000), ("claude".into(), 900)].into_iter().collect();
        let now: HashMap<String, u64> = [("zen".into(), 3200), ("claude".into(), 950), ("new".into(), 100)].into_iter().collect();
        assert_eq!(super::biggest_growth(&before, &now), Some(("zen".to_string(), 2200)));
        let calm: HashMap<String, u64> = [("zen".into(), 1010)].into_iter().collect();
        assert_eq!(super::biggest_growth(&before, &calm), None);
    }

    #[test]
    fn cpu_needs_four_busy_samples() {
        assert!(!super::cpu_sustained(&[90, 90, 90]));
        assert!(super::cpu_sustained(&[10, 90, 91, 95, 99]));
        assert!(!super::cpu_sustained(&[90, 90, 40, 90]));
    }

    #[test]
    fn throttling_needs_slow_busy_and_hot() {
        assert!(super::throttled(1.6, 2688, 80, 90.0));
        assert!(!super::throttled(3.5, 2688, 80, 90.0)); // turbo, not throttled
        assert!(!super::throttled(1.6, 2688, 10, 90.0)); // idle clocks down on purpose
        assert!(!super::throttled(1.6, 2688, 80, 60.0)); // cool
    }

    #[test]
    fn a_dip_counts_after_three_seconds_and_reports_how_long_it_lasted() {
        use super::{Dip, DipStep};
        let mut d = Dip::default();
        d.step(200);
        assert!(matches!(d.step(30), DipStep::Started));
        assert!(matches!(d.step(200), DipStep::Calm)); // one slow second is nothing
        assert!(matches!(d.step(30), DipStep::Started));
        assert!(matches!(d.step(12), DipStep::Calm));
        assert!(matches!(d.step(40), DipStep::Confirmed));
        assert!(matches!(d.step(190), DipStep::Ended { low: 12, secs: 3, .. }));
    }

    #[test]
    fn a_session_adds_up_and_a_long_pause_starts_over() {
        let mut g = None;
        super::Game::tick(&mut g, "a", 100, 1_000);
        super::Game::tick(&mut g, "a", 140, 2_000);
        assert_eq!(g.as_ref().map(|g| (g.secs, g.fps_sum)), Some((2, 240)));
        super::Game::tick(&mut g, "a", 60, 200_000);
        assert_eq!(g.as_ref().map(|g| (g.secs, g.start)), Some((1, 200_000)));
    }

    #[test]
    fn normal_power_limit_is_not_a_throttle() {
        assert!(super::throttle_names(0x04).is_empty());
        assert_eq!(super::throttle_names(0x84), vec!["güç freni"]);
    }

    #[test]
    fn fps_dip_is_a_sudden_big_drop_from_a_steady_rate() {
        assert!(super::fps_dip(144.0, 12));
        assert!(!super::fps_dip(144.0, 120));
        assert!(!super::fps_dip(20.0, 5)); // never was smooth
        assert!(!super::fps_dip(500.0, 100)); // a menu, then the game
        assert!(!super::fps_dip(500.0, 60)); // a menu, then a capped cutscene
        assert!(super::fps_dip(500.0, 30));
    }
}
