use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    MapVirtualKeyW, RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS, MAPVK_VSC_TO_VK, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN, VK_LCONTROL,
    VK_LMENU, VK_LSHIFT, VK_LWIN, VK_SNAPSHOT, VK_SPACE,
};
use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, PeekMessageW, PostThreadMessageW, MSG, PM_NOREMOVE, WM_APP, WM_HOTKEY, WM_USER};
use windows::Win32::Foundation::{LPARAM, WPARAM};

const HOTKEYS: [(i32, &str, &str); 2] = [
    (1, "portik-notch-hotkey", "notch-hotkey-toggle"),
    (2, "portik-notch-cycle-hotkey", "notch-hotkey-cycle"),
];
const RELOAD: u32 = WM_APP + 1;
/// The settings page started (wParam 1) or stopped (0) listening for a new shortcut.
const LISTEN: u32 = WM_APP + 2;

static THREAD_ID: AtomicU32 = AtomicU32::new(0);

/// Opens the clipboard history: Alt and the key left of "1" (" on a Turkish keyboard, ` on a US one), unless
/// `portik-clipboard-hotkey` in the settings file names another shortcut.
const CLIPBOARD: (i32, &str) = (3, "portik-clipboard-hotkey");

fn register_clipboard(app: &AppHandle) {
    if crate::utils::get_setting_str(app, CLIPBOARD.1).is_some_and(|s| !s.trim().is_empty()) {
        return register(app, CLIPBOARD.0, CLIPBOARD.1);
    }
    // By position (scan code 0x29), so the same physical key works whatever the layout calls it.
    let key = unsafe { MapVirtualKeyW(0x29, MAPVK_VSC_TO_VK) };
    if let Err(e) = unsafe { RegisterHotKey(None, CLIPBOARD.0, MOD_ALT | MOD_NOREPEAT, key) } {
        crate::diagnostics::log(&format!("hotkey: could not register the clipboard shortcut: {e}"));
    }
}

/// Quick search: `portik-search-hotkey` in the settings file, else Alt+Space, else (another launcher has it)
/// Shift+Alt+Space.
const SEARCH: (i32, &str) = (4, "portik-search-hotkey");
/// Screenshot: Print Screen and Alt+Shift+S. Both, because the Snipping Tool or Lightshot can swallow Print Screen
/// even after it registers here (and Lightshot's Ctrl+Print Screen uploads the screen, so that one is left alone).
const SHOT: i32 = 5;
const SHOT_ALT: i32 = 6;
/// Colour picker (Alt+Shift+C) and screen translation (Alt+Shift+T): the same overlay, opened for one job.
const COLOR: i32 = 7;
const TRANSLATE: i32 = 8;
/// Translates the text selected in the program in front (Alt+Shift+D).
const TRANSLATE_SELECTION: i32 = 9;
/// Alt+Shift+V: choose a part of the screen to record; pressed again, stops.
const RECORD: i32 = 10;
/// Alt+Shift+I: the downloads window.
const DOWNLOADS: i32 = 11;
/// Alt+Shift+Y: translate what is typed. Alt+Shift+A: ask a question.
const TYPED: i32 = 12;
const ASK: i32 = 13;
/// Alt+Shift+M: every microphone off, or on again.
const MIC: i32 = 14;
/// Alt+Shift+E: the emoji and symbol picker.
const EMOJI: i32 = 15;
/// Alt+Shift+P: keeps the window in front above the others, or lets it go. (17 to 19 are free; 20 up are the Space combinations.)
const ON_TOP: i32 = 16;
/// Work modes with a shortcut of their own, one id each.
const MODES: std::ops::Range<i32> = 40..52;

/// The mode shortcuts last registered, and whether each was free.
static MODE_KEYS: Mutex<Vec<(String, String, bool)>> = Mutex::new(Vec::new());

fn mode_keys() -> std::sync::MutexGuard<'static, Vec<(String, String, bool)>> {
    MODE_KEYS.lock().unwrap_or_else(|e| e.into_inner())
}

/// Modes whose shortcut another program (or Portik itself) holds.
#[tauri::command]
pub fn mode_keys_taken() -> Vec<String> {
    mode_keys().iter().filter(|k| !k.2).map(|k| k.0.clone()).collect()
}

/// Whether a saved change to the modes touches their shortcuts.
pub fn modes_changed(app: &AppHandle) -> bool {
    !crate::modes::shortcuts(app).iter().map(|(id, keys)| (id, keys)).eq(mode_keys().iter().map(|k| (&k.0, &k.1)))
}

fn unregister_modes() {
    for id in MODES {
        let _ = unsafe { UnregisterHotKey(None, id) };
    }
}

fn register_modes(app: &AppHandle) {
    let wanted = crate::modes::shortcuts(app);
    *mode_keys() = MODES.zip(wanted).map(|(n, (id, keys))| {
        let free = register_spec(n, &keys);
        (id, keys, free)
    }).collect();
}

/// The built-in quick search shortcut that was free, for the shortcuts page. Empty when both were taken.
static SEARCH_KEYS: Mutex<&str> = Mutex::new(SEARCH_CHOICES[0]);
const SEARCH_CHOICES: [&str; 2] = ["Alt+Space", "Shift+Alt+Space"];

#[tauri::command]
pub fn search_shortcut() -> &'static str {
    *SEARCH_KEYS.lock().unwrap_or_else(|e| e.into_inner())
}

/// Registers the first of these that no other program holds, and says which.
fn register_first(id: i32, what: &str, choices: &[(HOT_KEY_MODIFIERS, u32)]) -> Option<usize> {
    let free = choices.iter().position(|&(mods, key)| unsafe { RegisterHotKey(None, id, mods | MOD_NOREPEAT, key) }.is_ok());
    if free.is_none() {
        crate::diagnostics::log(&format!("hotkey: every shortcut for {what} is taken"));
    }
    free
}

fn register_search(app: &AppHandle) {
    if crate::utils::get_setting_str(app, SEARCH.1).is_some_and(|s| !s.trim().is_empty()) {
        return register(app, SEARCH.0, SEARCH.1);
    }
    let space = VK_SPACE.0 as u32;
    let free = register_first(SEARCH.0, "quick search", &[(MOD_ALT, space), (MOD_ALT | MOD_SHIFT, space)]);
    *SEARCH_KEYS.lock().unwrap_or_else(|e| e.into_inner()) = free.map_or("", |i| SEARCH_CHOICES[i]);
}

/// The shortcut named in the settings file, else the built-in one.
fn register_or(app: &AppHandle, id: i32, setting: &str, what: &str, default: (HOT_KEY_MODIFIERS, u32)) {
    if crate::utils::get_setting_str(app, setting).is_some_and(|s| !s.trim().is_empty()) {
        return register(app, id, setting);
    }
    register_first(id, what, &[default]);
}

fn register_shot(app: &AppHandle) {
    register_first(SHOT, "screenshot (Print Screen)", &[(HOT_KEY_MODIFIERS(0), VK_SNAPSHOT.0 as u32)]);
    let alt_shift = |c: char| (MOD_ALT | MOD_SHIFT, c as u32);
    register_or(app, SHOT_ALT, "portik-shot-hotkey", "screenshot (Alt+Shift+S)", alt_shift('S'));
    register_or(app, COLOR, "portik-color-hotkey", "colour picker (Alt+Shift+C)", alt_shift('C'));
    register_or(app, TRANSLATE, "portik-translate-hotkey", "screen translation (Alt+Shift+T)", alt_shift('T'));
    register_or(app, TRANSLATE_SELECTION, "portik-selection-hotkey", "selection translation (Alt+Shift+D)", alt_shift('D'));
    register_or(app, RECORD, "portik-record-hotkey", "screen recording (Alt+Shift+V)", alt_shift('V'));
    register_or(app, DOWNLOADS, "portik-downloads-hotkey", "downloads (Alt+Shift+I)", alt_shift('I'));
    register_or(app, TYPED, "portik-typed-hotkey", "typed translation (Alt+Shift+Y)", alt_shift('Y'));
    register_or(app, ASK, "portik-ask-hotkey", "asking a question (Alt+Shift+A)", alt_shift('A'));
    register_or(app, MIC, "portik-mic-hotkey", "microphone mute (Alt+Shift+M)", alt_shift('M'));
    register_or(app, EMOJI, "portik-emoji-hotkey", "emoji picker (Alt+Shift+E)", alt_shift('E'));
    register_or(app, ON_TOP, "portik-ontop-hotkey", "keep on top (Alt+Shift+P)", alt_shift('P'));
}

fn register(app: &AppHandle, id: i32, setting: &str) {
    if let Some(spec) = crate::utils::get_setting_str(app, setting).filter(|s| !s.trim().is_empty()) {
        register_spec(id, &spec);
    }
}

/// Says whether it worked.
fn register_spec(id: i32, spec: &str) -> bool {
    let Some((modifiers, key)) = crate::launchers::parse_shortcut(spec) else {
        crate::diagnostics::log(&format!("hotkey: could not read \"{spec}\""));
        return false;
    };
    let mut mods = MOD_NOREPEAT;
    for m in modifiers {
        mods |= match m {
            VK_LCONTROL => MOD_CONTROL,
            VK_LMENU => MOD_ALT,
            VK_LSHIFT => MOD_SHIFT,
            VK_LWIN => MOD_WIN,
            _ => HOT_KEY_MODIFIERS(0),
        };
    }
    let done = unsafe { RegisterHotKey(None, id, mods, key.0 as u32) };
    if let Err(e) = &done {
        crate::diagnostics::log(&format!("hotkey: could not register \"{spec}\": {e}"));
    }
    done.is_ok()
}

/// Windows opens the window menu on Alt+Space, so the settings page never sees these: caught here while it listens.
const SPACE_COMBOS: [(i32, HOT_KEY_MODIFIERS, &str); 4] = [
    (20, MOD_ALT, "Alt+Space"),
    (21, HOT_KEY_MODIFIERS(MOD_ALT.0 | MOD_SHIFT.0), "Alt+Shift+Space"),
    (22, HOT_KEY_MODIFIERS(MOD_CONTROL.0 | MOD_ALT.0), "Ctrl+Alt+Space"),
    (23, HOT_KEY_MODIFIERS(MOD_CONTROL.0 | MOD_ALT.0 | MOD_SHIFT.0), "Ctrl+Alt+Shift+Space"),
];

fn listen_for_space(app: &AppHandle, on: bool) {
    for (id, _, _) in SPACE_COMBOS {
        let _ = unsafe { UnregisterHotKey(None, id) };
    }
    if !on {
        return apply(app);
    }
    // Quick search and the notch shortcuts may hold one of them.
    for id in [SEARCH.0, HOTKEYS[0].0, HOTKEYS[1].0] {
        let _ = unsafe { UnregisterHotKey(None, id) };
    }
    unregister_modes();
    for (id, mods, _) in SPACE_COMBOS {
        let _ = unsafe { RegisterHotKey(None, id, mods | MOD_NOREPEAT, VK_SPACE.0 as u32) };
    }
}

#[tauri::command]
pub fn listen_for_shortcut(on: bool) {
    post(LISTEN, on as usize);
}

fn apply(app: &AppHandle) {
    // Let go first: a mode may hold what Portik's own shortcut was just changed to.
    unregister_modes();
    for (id, setting, _) in HOTKEYS {
        let _ = unsafe { UnregisterHotKey(None, id) };
        register(app, id, setting);
    }
    let _ = unsafe { UnregisterHotKey(None, CLIPBOARD.0) };
    register_clipboard(app);
    let _ = unsafe { UnregisterHotKey(None, SEARCH.0) };
    register_search(app);
    let _ = unsafe { UnregisterHotKey(None, SHOT) };
    let _ = unsafe { UnregisterHotKey(None, SHOT_ALT) };
    let _ = unsafe { UnregisterHotKey(None, COLOR) };
    let _ = unsafe { UnregisterHotKey(None, TRANSLATE) };
    let _ = unsafe { UnregisterHotKey(None, TRANSLATE_SELECTION) };
    let _ = unsafe { UnregisterHotKey(None, RECORD) };
    let _ = unsafe { UnregisterHotKey(None, DOWNLOADS) };
    let _ = unsafe { UnregisterHotKey(None, TYPED) };
    let _ = unsafe { UnregisterHotKey(None, ASK) };
    let _ = unsafe { UnregisterHotKey(None, MIC) };
    let _ = unsafe { UnregisterHotKey(None, EMOJI) };
    let _ = unsafe { UnregisterHotKey(None, ON_TOP) };
    register_shot(app);
    // Last, so Portik's own shortcuts win.
    register_modes(app);
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || unsafe {
        let mut msg = MSG::default();
        let _ = PeekMessageW(&mut msg, None, WM_USER, WM_USER, PM_NOREMOVE);
        THREAD_ID.store(GetCurrentThreadId(), Ordering::SeqCst);
        apply(&app);
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            match msg.message {
                WM_HOTKEY => {
                    if msg.wParam.0 == SHOT as usize || msg.wParam.0 == SHOT_ALT as usize {
                        crate::shot::start(&app, crate::shot::SHOT);
                    }
                    if msg.wParam.0 == COLOR as usize {
                        crate::shot::start(&app, crate::shot::COLOR);
                    }
                    if msg.wParam.0 == TRANSLATE_SELECTION as usize {
                        crate::translate::selection(&app);
                    }
                    if msg.wParam.0 == TRANSLATE as usize {
                        crate::shot::start(&app, crate::shot::TRANSLATE);
                    }
                    if msg.wParam.0 == RECORD as usize {
                        if crate::record::active() {
                            crate::record::stop();
                        } else {
                            crate::shot::start(&app, crate::shot::RECORD);
                        }
                    }
                    if msg.wParam.0 == TYPED as usize {
                        crate::translate::open_notch(&app, "translate");
                    }
                    if msg.wParam.0 == ASK as usize {
                        crate::translate::open_notch(&app, "ask");
                    }
                    if msg.wParam.0 == MIC as usize {
                        crate::mic::toggle(&app);
                    }
                    if msg.wParam.0 == ON_TOP as usize {
                        crate::on_top::toggle(&app);
                    }
                    if msg.wParam.0 == EMOJI as usize {
                        crate::clipboard::show_emoji(&app);
                    }
                    if msg.wParam.0 == DOWNLOADS as usize {
                        crate::downloads::show(&app);
                    }
                    if msg.wParam.0 == SEARCH.0 as usize {
                        crate::clipboard::remember_target();
                        crate::on_demand_windows::open(&app, crate::on_demand_windows::SEARCH);
                    }
                    if msg.wParam.0 == CLIPBOARD.0 as usize {
                        crate::clipboard::show(&app);
                    }
                    if MODES.contains(&(msg.wParam.0 as i32)) {
                        let id = mode_keys().get(msg.wParam.0 - MODES.start as usize).map(|k| k.0.clone());
                        if let Some(Err(e)) = id.map(|id| crate::modes::apply(&app, &id)) {
                            crate::diagnostics::log(&format!("hotkey: work mode: {e}"));
                        }
                    }
                    if let Some((_, _, spec)) = SPACE_COMBOS.iter().find(|(id, _, _)| *id as usize == msg.wParam.0) {
                        let _ = app.emit("shortcut-recorded", *spec);
                    }
                    if let Some((_, _, event)) = HOTKEYS.iter().find(|(id, _, _)| *id as usize == msg.wParam.0) {
                        let _ = app.emit(event, ());
                    }
                }
                RELOAD => apply(&app),
                LISTEN => listen_for_space(&app, msg.wParam.0 != 0),
                _ => {}
            }
        }
    });
}

pub fn reload() {
    post(RELOAD, 0);
}

fn post(message: u32, value: usize) {
    let id = THREAD_ID.load(Ordering::SeqCst);
    if id != 0 {
        unsafe {
            let _ = PostThreadMessageW(id, message, WPARAM(value), LPARAM(0));
        }
    }
}
