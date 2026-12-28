//! While a full-screen game is in front it gets the processor before other programs and Windows shows no banners.
//! Everything goes back when the game leaves the screen. The game's files and memory are never touched.
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND};
use windows::Win32::System::Threading::*;

/// A window has to stay in front this long, so alt-tab and loading screens don't switch anything on and off.
const SETTLE: Duration = Duration::from_millis(1500);
const LEAVE: Duration = Duration::from_secs(3);

/// Programs that fill the screen without being games.
const NOT_GAMES: [&str; 46] = [
    "portik", "explorer", "chrome", "msedge", "msedgewebview2", "firefox", "brave", "opera", "opera_gx", "vivaldi", "zen", "arc", "tor", "librewolf",
    "vlc", "mpv", "mpc-hc64", "mpc-be64", "potplayermini64", "wmplayer", "microsoft.media.player", "spotify", "netflix", "stremio", "kodi", "plex",
    "powerpnt", "winword", "excel", "acrobat", "acrord32", "photos", "zoom", "teams", "ms-teams", "discord", "slack",
    "obs64", "code", "cursor", "devenv", "mstsc", "vmconnect", "vmware", "virtualboxvm", "steamwebhelper",
];

/// These guard their games against other programs; opening such a game to change its priority could look like an attack.
const GUARDS: [&str; 9] = [
    "easyanticheat.exe", "easyanticheat_eos.exe", "beservice.exe", "beservice_x64.exe", "vgc.exe", "faceitservice.exe", "gamemon.des", "gamemon64.des", "xhunter1.exe",
];
const GUARD_FOLDERS: [&str; 3] = ["EasyAntiCheat", "BattlEye", "GameGuard"];

fn is_game(exe: &Path, windows: &str) -> bool {
    let path = exe.to_string_lossy().to_lowercase();
    let name = path.rsplit(['\\', '/']).next().unwrap_or("").trim_end_matches(".exe").to_string();
    !name.is_empty() && !path.starts_with(&windows.to_lowercase()) && !NOT_GAMES.contains(&name.as_str())
}

fn is_guarded(exe: &Path) -> bool {
    let beside = exe.ancestors().skip(1).take(4).any(|dir| GUARD_FOLDERS.iter().any(|g| dir.join(g).is_dir()));
    beside || crate::dock_extras::process_names().iter().any(|p| GUARDS.contains(&p.as_str()))
}

#[derive(Debug, PartialEq)]
enum Step {
    Start(u32),
    Stop,
}

/// Decides when a game has really come or gone.
#[derive(Default)]
struct Watch {
    running: Option<u32>,
    /// What is in front instead of the running game, and since when.
    other: Option<(Option<u32>, Instant)>,
}

impl Watch {
    fn step(&mut self, front: Option<u32>, now: Instant) -> Option<Step> {
        if front == self.running {
            self.other = None;
            return None;
        }
        let since = match self.other {
            Some((what, since)) if what == front => since,
            _ => {
                self.other = Some((front, now));
                now
            }
        };
        let wait = if self.running.is_some() { LEAVE } else { SETTLE };
        if now.duration_since(since) < wait {
            return None;
        }
        self.other = None;
        if self.running.take().is_some() {
            return Some(Step::Stop); // the next one, if any, settles on its own
        }
        self.running = front;
        front.map(Step::Start)
    }
}

struct Handle(HANDLE);

impl Drop for Handle {
    fn drop(&mut self) {
        let _ = unsafe { CloseHandle(self.0) };
    }
}

fn open(pid: u32, rights: PROCESS_ACCESS_RIGHTS) -> Option<Handle> {
    unsafe { OpenProcess(rights, false, pid) }.ok().map(Handle)
}

fn exe_of(pid: u32) -> Option<PathBuf> {
    let process = open(pid, PROCESS_QUERY_LIMITED_INFORMATION)?;
    let (mut buf, mut len) = ([0u16; 1024], 1024u32);
    unsafe { QueryFullProcessImageNameW(process.0, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len) }.ok()?;
    Some(String::from_utf16_lossy(&buf[..len as usize]).into())
}

/// The game's process as it was. Held open, so its number can't pass to another program meanwhile.
struct Raised {
    process: Handle,
    priority: u32,
    throttling: Option<PROCESS_POWER_THROTTLING_STATE>,
}

// A process handle may be used from any thread.
unsafe impl Send for Raised {}

const THROTTLING_SIZE: u32 = std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32;

fn raise(pid: u32) -> Option<Raised> {
    let process = open(pid, PROCESS_SET_INFORMATION | PROCESS_QUERY_INFORMATION)?;
    unsafe {
        let priority = GetPriorityClass(process.0);
        // A game that chose its own place keeps it. One step up is enough: higher would starve sound and the pointer.
        if priority == NORMAL_PRIORITY_CLASS.0 {
            let _ = SetPriorityClass(process.0, ABOVE_NORMAL_PRIORITY_CLASS);
        }
        // Keeps Windows from moving the game to the slow, power-saving cores.
        let mut before = PROCESS_POWER_THROTTLING_STATE { Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION, ..Default::default() };
        let known = GetProcessInformation(process.0, ProcessPowerThrottling, &mut before as *mut _ as *mut _, THROTTLING_SIZE).is_ok();
        if known {
            let full = PROCESS_POWER_THROTTLING_STATE { ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED, StateMask: 0, ..before };
            let _ = SetProcessInformation(process.0, ProcessPowerThrottling, &full as *const _ as *const _, THROTTLING_SIZE);
        }
        Some(Raised { process, priority, throttling: known.then_some(before) })
    }
}

fn put_back(game: &Raised) {
    unsafe {
        if game.priority != 0 && GetPriorityClass(game.process.0) == ABOVE_NORMAL_PRIORITY_CLASS.0 {
            let _ = SetPriorityClass(game.process.0, PROCESS_CREATION_FLAGS(game.priority));
        }
        if let Some(before) = &game.throttling {
            let _ = SetProcessInformation(game.process.0, ProcessPowerThrottling, before as *const _ as *const _, THROTTLING_SIZE);
        }
    }
}

#[derive(Default)]
struct State {
    watch: Watch,
    game: Option<Raised>,
    /// The last window looked at and whether it was a game, so this is asked once per program.
    judged: Option<(u32, bool)>,
}

static STATE: Mutex<Option<State>> = Mutex::new(None);

/// Exists while the banners are off because of a game, so a crash can't leave them off.
/// The game's own priority needs no such mark: it ends with the game.
fn muted_mark(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_config_dir().ok()?.join("game-boost-muted"))
}

fn mute(app: &AppHandle) {
    // Already off: the user or focus mode did it, and it stays theirs.
    if !crate::dock_extras::toasts_enabled() {
        return;
    }
    if muted_mark(app).is_some_and(|mark| std::fs::write(mark, "").is_ok()) {
        crate::dock_extras::set_toasts(false);
    }
}

fn unmute(app: &AppHandle) {
    if let Some(mark) = muted_mark(app).filter(|m| m.exists()) {
        crate::dock_extras::set_toasts(true);
        let _ = std::fs::remove_file(mark);
    }
}

/// The user switched the banners themselves: a game that ends later must not change that.
pub fn banners_chosen(app: &AppHandle) {
    if let Some(mark) = muted_mark(app) {
        let _ = std::fs::remove_file(mark);
    }
}

fn enabled(app: &AppHandle) -> bool {
    crate::utils::get_setting_str(app, "portik-game-boost").as_deref() == Some("true")
}

/// Called by the window watcher on every look, with the window in front.
pub fn update(app: &AppHandle, fullscreen: bool, hwnd: HWND) {
    let mut lock = STATE.lock().unwrap_or_else(|e| e.into_inner());
    let state = lock.get_or_insert_with(State::default);
    if !(fullscreen && enabled(app)) && state.watch.running.is_none() {
        state.watch.other = None;
        state.judged = None; // its number may belong to another program next time
        return;
    }
    let front = (fullscreen && enabled(app) && !hwnd.is_invalid())
        .then(|| {
            let mut pid = 0u32;
            unsafe { windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
            pid
        })
        .filter(|pid| match state.judged {
            Some((last, game)) if last == *pid => game,
            _ => {
                let game = exe_of(*pid).is_some_and(|exe| is_game(&exe, &std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".into())));
                state.judged = Some((*pid, game));
                game
            }
        });
    match state.watch.step(front, Instant::now()) {
        Some(Step::Start(pid)) => {
            let guarded = exe_of(pid).is_none_or(|exe| is_guarded(&exe));
            state.game = if guarded { None } else { raise(pid) };
            mute(app);
            crate::diagnostics::log(&format!("game boost: on, priority {}", if state.game.is_some() { "raised" } else { "left alone" }));
        }
        Some(Step::Stop) => {
            if let Some(game) = state.game.take() {
                put_back(&game);
            }
            unmute(app);
            crate::diagnostics::log("game boost: off");
        }
        None => {}
    }
}

/// At start, after a crash, and at exit.
pub fn restore(app: &AppHandle) {
    if let Some(state) = STATE.lock().unwrap_or_else(|e| e.into_inner()).take() {
        if let Some(game) = state.game {
            put_back(&game);
        }
    }
    unmute(app);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn browsers_players_and_windows_are_not_games() {
        let game = |p: &str| is_game(Path::new(p), "C:\\WINDOWS");
        assert!(game("D:\\Steam\\steamapps\\common\\Portal 2\\portal2.exe"));
        assert!(!game("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"));
        assert!(!game("C:\\Program Files\\VideoLAN\\VLC\\VLC.exe"));
        assert!(!game("C:\\Windows\\SystemApps\\LockApp\\LockApp.exe"));
        assert!(!game(""));
    }

    #[test]
    fn a_short_look_away_changes_nothing() {
        let start = Instant::now();
        let at = |ms: u64| start + Duration::from_millis(ms);
        let mut w = Watch::default();
        assert_eq!(w.step(Some(1), at(0)), None);
        assert_eq!(w.step(None, at(1000)), None);
        assert_eq!(w.step(Some(1), at(1200)), None);
        assert_eq!(w.step(Some(1), at(2000)), None); // it came back at 1200
        assert_eq!(w.step(Some(1), at(2800)), Some(Step::Start(1)));
        assert_eq!(w.step(None, at(3000)), None);
        assert_eq!(w.step(Some(1), at(4000)), None);
        assert_eq!(w.step(None, at(5000)), None);
        assert_eq!(w.step(None, at(7900)), None);
        assert_eq!(w.step(None, at(8100)), Some(Step::Stop));
        // Another game takes over: the first is put back before the second starts.
        w.step(Some(1), at(10_000));
        assert_eq!(w.step(Some(1), at(12_000)), Some(Step::Start(1)));
        w.step(Some(2), at(13_000));
        assert_eq!(w.step(Some(2), at(16_100)), Some(Step::Stop));
        w.step(Some(2), at(16_200));
        assert_eq!(w.step(Some(2), at(17_800)), Some(Step::Start(2)));
    }
}
