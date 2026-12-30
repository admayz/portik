//! The further pages of the kept desk panel: the computer's state, sound for each app, switches, the day, AI agents,
//! notifications, and the trackpad with its keyboard. `phone.rs` serves them; a phone on a visit never gets here.
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::async_runtime::block_on;
use tauri::{AppHandle, Emitter, Listener};

const NEWS_MAX: usize = 30;
const AGENTS_MAX: usize = 12;

/// Newest first, as the notch's cards had them, without their pictures.
static NEWS: Mutex<VecDeque<Value>> = Mutex::new(VecDeque::new());
static NEWS_ID: AtomicU64 = AtomicU64::new(0);
/// The last thing each AI agent said, newest first.
static AGENTS: Mutex<Vec<Value>> = Mutex::new(Vec::new());
/// Whether the panel may move the pointer and type. Off until someone turns it on at the computer.
pub static INPUT: AtomicBool = AtomicBool::new(false);

fn now() -> u64 {
    crate::utils::get_now_ms() as u64
}

/// Listens to what the notch is told, so the panel can show the same.
pub fn start(app: &AppHandle) {
    app.listen_any("notification-toast", |e| {
        let Ok(card) = serde_json::from_str::<Value>(e.payload()) else { return };
        let text = |k: &str, max: usize| card[k].as_str().unwrap_or("").chars().take(max).collect::<String>();
        let id = NEWS_ID.fetch_add(1, Ordering::Relaxed) + 1;
        if let Ok(mut news) = NEWS.lock() {
            news.push_front(json!({ "id": id, "at": now(), "app": text("app", 60), "title": text("title", 160), "body": text("body", 400) }));
            news.truncate(NEWS_MAX);
        }
    });
    app.listen_any("agent-activity", |e| {
        let Ok(what) = serde_json::from_str::<Value>(e.payload()) else { return };
        let Ok(mut agents) = AGENTS.lock() else { return };
        heard(&mut agents, what, now());
    });
}

/// Files what an agent said: one row for each agent and project. An empty message clears those that wait for nobody.
fn heard(agents: &mut Vec<Value>, mut what: Value, at: u64) {
    if !what.is_object() {
        agents.retain(|a| a["ask"].is_object());
        return;
    }
    let same = |a: &Value| a["name"] == what["name"] && a["project"] == what["project"];
    let old = agents.iter().position(same).map(|i| agents.remove(i));
    // A question stays until it is answered, also when another run of the same agent goes on meanwhile.
    if let Some(old) = old.filter(|o| o["ask"].is_object() && !what["ask"].is_object() && what["cancelled"] != o["ask"]["id"] && matches!(what["state"].as_str(), Some("working" | "tool"))) {
        agents.insert(0, old);
        return;
    }
    what["at"] = at.into();
    agents.insert(0, what);
    agents.truncate(AGENTS_MAX);
}

fn agents() -> Vec<Value> {
    let Ok(mut agents) = AGENTS.lock() else { return Vec::new() };
    // Answered at the computer, or nobody answered in time.
    agents.retain(|a| a["ask"]["id"].as_u64().is_none_or(crate::agent_api::waits) && now().saturating_sub(a["at"].as_u64().unwrap_or(0)) < 6 * 3600_000);
    agents.clone()
}

/// What every page of the panel points out: an agent that waits for an answer, and the newest notification.
pub fn calls(app: &AppHandle) -> Value {
    let ask = agents().into_iter().find(|a| a["ask"].is_object()).map(|a| json!({ "name": a["name"], "id": a["ask"]["id"] }));
    let news = NEWS.lock().ok().and_then(|n| n.front().cloned());
    // Pages that only show once they are set up at the computer.
    let own: Vec<&str> = crate::phone_deck::ready(app).then_some("deck").into_iter().chain(crate::phone_chat::ready()).collect();
    json!({ "ask": ask, "news": news, "chats": own })
}

/// Measured in the background: an answer that never comes must not hold the page up.
fn ping(app: &AppHandle) -> Option<u32> {
    static LAST: Mutex<(Option<Instant>, Option<u32>)> = Mutex::new((None, None));
    let mut last = LAST.lock().ok()?;
    if last.0.is_none_or(|t| t.elapsed() > Duration::from_secs(5)) {
        last.0 = Some(Instant::now());
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let ms = crate::commands::get_ping_ms(app).await;
            if let Ok(mut last) = LAST.lock() {
                last.1 = ms;
            }
        });
    }
    last.1
}

fn drives() -> Vec<Value> {
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let all = serde_json::to_value(crate::commands::get_drives()).unwrap_or_default();
    let size = |letter: &str| {
        let root: Vec<u16> = format!("{letter}:\\").encode_utf16().chain([0]).collect();
        let (mut free, mut total) = (0u64, 0u64);
        unsafe { GetDiskFreeSpaceExW(windows::core::PCWSTR(root.as_ptr()), Some(&mut free), Some(&mut total), None) }.ok().filter(|_| total > 0).map(|_| (free, total))
    };
    let one = |d: &Value| {
        let (free, total) = size(d["letter"].as_str()?)?;
        Some(json!({ "letter": d["letter"], "label": d["label"], "free": free, "total": total }))
    };
    all.as_array().map(|a| a.iter().filter_map(one).collect()).unwrap_or_default()
}

fn battery() -> Option<Value> {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut p = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut p) }.ok()?;
    // 128: there is no battery. 255: Windows doesn't know.
    (p.BatteryFlag & 128 == 0 && p.BatteryLifePercent <= 100).then(|| json!({ "percent": p.BatteryLifePercent, "plugged": p.ACLineStatus == 1 }))
}

fn computer(app: &AppHandle) -> Value {
    static LAST: Mutex<Option<(Instant, Value)>> = Mutex::new(None);
    let Ok(mut last) = LAST.lock() else { return Value::Null };
    if let Some((at, value)) = last.as_ref() {
        if at.elapsed() < Duration::from_millis(1500) {
            return value.clone();
        }
    }
    let history = serde_json::to_value(crate::monitor::monitor_history(30)).unwrap_or_default();
    let latest = history.as_array().and_then(|h| h.last()).cloned().unwrap_or_default();
    let line = |k: &str| history.as_array().map(|h| h.iter().map(|s| s[k].clone()).collect::<Vec<_>>()).unwrap_or_default();
    let gpu = crate::nvml::stats();
    let value = json!({
        "cpu": line("cpu"), "gpu": line("gpu"), "ram": line("ram"),
        "ghz": latest["ghz"], "temp": latest["temp"], "ramMb": latest["ram_mb"], "down": latest["down"], "up": latest["up"],
        "gpuTemp": gpu.as_ref().map(|g| g.temp_c), "vram": gpu.as_ref().map(|g| g.vram_used_mb),
        "ping": ping(app), "battery": battery(), "drives": drives(), "top": crate::monitor::monitor_top(),
    });
    *last = Some((Instant::now(), value.clone()));
    value
}

/// The microphones Windows uses for programs and for calls: is any of them on? `mute` changes all of them.
pub fn microphone(mute: Option<bool>) -> Option<bool> {
    use windows::Win32::Media::Audio::{eCapture, eCommunications, eConsole, Endpoints::IAudioEndpointVolume, IMMDeviceEnumerator, MMDeviceEnumerator};
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
    // On a thread of the pool, whose COM state stays as the other audio commands leave it.
    let read = move || unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let ends: Vec<IAudioEndpointVolume> = [eConsole, eCommunications].into_iter().filter_map(|role| all.GetDefaultAudioEndpoint(eCapture, role).ok()?.Activate(CLSCTX_ALL, None).ok()).collect();
        if let Some(mute) = mute {
            for end in &ends {
                end.SetMute(mute, std::ptr::null()).ok()?;
            }
        }
        (!ends.is_empty()).then(|| ends.iter().any(|e| e.GetMute().is_ok_and(|m| !m.as_bool())))
    };
    block_on(tauri::async_runtime::spawn_blocking(read)).ok()?
}

fn sound() -> Value {
    let apps = block_on(crate::commands::get_audio_sessions()).unwrap_or_default();
    let apps: Vec<_> = apps.iter().map(|a| json!({ "pid": a.pid, "name": a.name, "volume": (a.volume * 100.0).round(), "muted": a.is_muted })).collect();
    json!({
        "muted": block_on(crate::commands::get_volume_state()).map(|v| v.is_muted).unwrap_or(false),
        "mic": microphone(None),
        "outputs": block_on(crate::audio_devices::get_audio_devices()).unwrap_or_default(),
        "apps": apps,
    })
}

fn controls(app: &AppHandle) -> Value {
    json!({
        "night": crate::night_light::get_night_light(),
        "awake": crate::toolbox::keep_awake(None),
        "desktops": crate::dock_extras::get_virtual_desktops(),
        "layouts": crate::toolbox::layout_list(app.clone()).unwrap_or_default().into_iter().map(|(name, _)| name).collect::<Vec<_>>(),
    })
}

/// Asked once a minute in the background, so a slow answer doesn't hold the page up. `false` until the first one is there.
fn limits() -> Value {
    static LAST: Mutex<(Option<Instant>, Value)> = Mutex::new((None, Value::Bool(false)));
    let Ok(mut last) = LAST.lock() else { return Value::Null };
    if last.0.is_none_or(|t| t.elapsed() > Duration::from_secs(60)) {
        last.0 = Some(Instant::now());
        tauri::async_runtime::spawn(async {
            let now = serde_json::to_value(crate::claude_usage::claude_limits().await).unwrap_or_default();
            if let Ok(mut last) = LAST.lock() {
                last.1 = now;
            }
        });
    }
    last.1.clone()
}

/// `day` is what the app's window knows: the week's events and the forecast.
pub fn part(app: &AppHandle, name: &str, day: impl FnOnce() -> Value) -> Option<Value> {
    Some(match name {
        "computer" => computer(app),
        "sound" => sound(),
        "controls" => controls(app),
        "day" => json!({ "day": day(), "todos": crate::local_calendar::todo_list(app.clone()), "timers": crate::timers::timer_list() }),
        "ai" => json!({ "agents": agents(), "limits": limits() }),
        "alerts" => json!({ "news": NEWS.lock().map(|n| n.iter().cloned().collect::<Vec<_>>()).unwrap_or_default() }),
        "pad" => json!({ "on": INPUT.load(Ordering::Relaxed) }),
        _ => return crate::phone_deck::part(app, name).or_else(|| crate::phone_chat::part(name)),
    })
}

pub fn run(app: &AppHandle, what: &Value) -> bool {
    let (on, n, id) = (what["on"].as_bool(), what["n"].as_u64(), what["id"].as_str().unwrap_or("").to_string());
    let text = || what["text"].as_str().unwrap_or("").to_string();
    match what["do"].as_str().unwrap_or("") {
        "power" => crate::dock_extras::power_action(id),
        "night" => on.is_some_and(|on| crate::night_light::set_night_light(on).is_ok()),
        "awake" => on.is_some_and(|on| crate::toolbox::keep_awake(Some(on)) == on),
        // The notch and the dock keep this switch, so they flip it.
        "focus" => app.emit("phone-focus", ()).is_ok(),
        "desktop" => n.map(|n| crate::dock_extras::switch_virtual_desktop(n as usize)).is_some(),
        "new-desktop" => {
            crate::dock_extras::new_virtual_desktop();
            true
        }
        "show-desktop" => {
            crate::commands::show_desktop();
            true
        }
        "windows" => {
            use windows::Win32::UI::Input::KeyboardAndMouse::{VK_LWIN, VK_TAB};
            crate::dock_extras::send_combo(&[VK_LWIN, VK_TAB]);
            true
        }
        "layout" => crate::toolbox::layout_apply(app.clone(), id).is_ok(),
        "mic" => on.is_some_and(|on| microphone(Some(!on)) == Some(on)),
        "output" => block_on(crate::audio_devices::set_default_audio_device(id)).is_ok(),
        "app-volume" => n.is_some_and(|pid| block_on(crate::commands::set_app_volume(pid as u32, what["value"].as_f64().unwrap_or(100.0) as f32 / 100.0)).is_ok()),
        "app-mute" => n.zip(on).is_some_and(|(pid, on)| block_on(crate::commands::set_app_mute(pid as u32, on)).is_ok()),
        "todo-add" => crate::local_calendar::todo_add(app.clone(), text().chars().take(300).collect(), None, None, None).is_ok(),
        "todo-done" => on.is_some_and(|on| crate::local_calendar::todo_set_done(app.clone(), id, on).is_ok()),
        "todo-delete" => crate::local_calendar::todo_delete(app.clone(), id).is_ok(),
        "timer" => n.filter(|m| (1..=1440).contains(m)).map(|m| crate::timers::timer_add(app.clone(), now() + m * 60_000, text())).is_some(),
        "timer-cancel" => n.map(|n| crate::timers::timer_cancel(app.clone(), n)).is_some(),
        "answer" => n.zip(on).is_some_and(|(id, allow)| answer(app, id, allow, &what["choices"])),
        "clear-news" => NEWS.lock().map(|mut n| n.clear()).is_ok(),
        "deck" => crate::phone_deck::press(app, &id),
        chat if chat.starts_with("discord-") || chat.starts_with("slack-") => crate::phone_chat::run(what),
        _ => INPUT.load(Ordering::Relaxed) && input(what),
    }
}

fn answer(app: &AppHandle, id: u64, allow: bool, choices: &Value) -> bool {
    if !crate::agent_api::waits(id) {
        return false;
    }
    let asked = agents().into_iter().find(|a| a["ask"]["id"].as_u64() == Some(id));
    crate::agent_api::answer(id, allow, choices.as_array().map(|c| c.iter().filter_map(|i| i.as_u64().map(|i| i as usize)).collect()).unwrap_or_default());
    // The notch shows the same question and takes it away.
    if let Some(a) = asked {
        let _ = app.emit("agent-activity", json!({ "state": "working", "name": a["name"], "project": a["project"], "window": a["window"], "cancelled": id }));
    }
    true
}

/// When the pointer last did something, for letting go of a drag whose phone has left.
static TOUCHED: AtomicU64 = AtomicU64::new(0);
static HELD: AtomicBool = AtomicBool::new(false);

fn mouse(dx: i32, dy: i32, data: i32, flags: windows::Win32::UI::Input::KeyboardAndMouse::MOUSE_EVENT_FLAGS) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT as EVENT, INPUT_0, INPUT_MOUSE, MOUSEINPUT};
    let event = EVENT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx, dy, mouseData: data as u32, dwFlags: flags, time: 0, dwExtraInfo: 0 } } };
    unsafe { SendInput(&[event], std::mem::size_of::<EVENT>() as i32) };
}

fn hold(down: bool) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP};
    if HELD.swap(down, Ordering::SeqCst) == down {
        return;
    }
    mouse(0, 0, 0, if down { MOUSEEVENTF_LEFTDOWN } else { MOUSEEVENTF_LEFTUP });
    if down {
        std::thread::spawn(|| {
            while HELD.load(Ordering::SeqCst) {
                if now().saturating_sub(TOUCHED.load(Ordering::Relaxed)) > 8000 {
                    hold(false);
                }
                std::thread::sleep(Duration::from_millis(300));
            }
        });
    }
}

/// The trackpad and the keyboard.
fn input(what: &Value) -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    TOUCHED.store(now(), Ordering::Relaxed);
    let number = |k: &str| what[k].as_f64().unwrap_or(0.0).clamp(-4000.0, 4000.0).round() as i32;
    match what["do"].as_str().unwrap_or("") {
        "move" => mouse(number("x"), number("y"), 0, MOUSEEVENTF_MOVE),
        "scroll" => {
            if number("y") != 0 {
                mouse(0, 0, number("y"), MOUSEEVENTF_WHEEL);
            }
            if number("x") != 0 {
                mouse(0, 0, number("x"), MOUSEEVENTF_HWHEEL);
            }
        }
        "click" => {
            hold(false);
            mouse(0, 0, 0, MOUSEEVENTF_LEFTDOWN);
            mouse(0, 0, 0, MOUSEEVENTF_LEFTUP);
        }
        "right" => {
            mouse(0, 0, 0, MOUSEEVENTF_RIGHTDOWN);
            mouse(0, 0, 0, MOUSEEVENTF_RIGHTUP);
        }
        "hold" => hold(what["on"] == true),
        "type" => write(what["text"].as_str().unwrap_or("")),
        "key" => match keys(what["id"].as_str().unwrap_or("")) {
            Some(keys) => crate::dock_extras::send_combo(keys),
            None => return false,
        },
        _ => return false,
    }
    true
}

fn keys(name: &str) -> Option<&'static [windows::Win32::UI::Input::KeyboardAndMouse::VIRTUAL_KEY]> {
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    Some(match name {
        "enter" => &[VK_RETURN],
        "back" => &[VK_BACK],
        "delete" => &[VK_DELETE],
        "tab" => &[VK_TAB],
        "escape" => &[VK_ESCAPE],
        "left" => &[VK_LEFT],
        "right" => &[VK_RIGHT],
        "up" => &[VK_UP],
        "down" => &[VK_DOWN],
        "win" => &[VK_LWIN],
        "copy" => &[VK_CONTROL, VK_C],
        "paste" => &[VK_CONTROL, VK_V],
        "undo" => &[VK_CONTROL, VK_Z],
        "all" => &[VK_CONTROL, VK_A],
        "switch" => &[VK_MENU, VK_TAB],
        "close" => &[VK_MENU, VK_F4],
        _ => return None,
    })
}

/// Types text letter by letter, whatever keyboard language is on.
pub fn write(text: &str) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT as EVENT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, VIRTUAL_KEY, VK_RETURN};
    let text: String = text.chars().filter(|c| *c == '\n' || !c.is_control()).take(4000).collect();
    let mut events = Vec::new();
    for unit in text.encode_utf16() {
        for up in [windows::Win32::UI::Input::KeyboardAndMouse::KEYBD_EVENT_FLAGS(0), KEYEVENTF_KEYUP] {
            let ki = if unit == 10 { KEYBDINPUT { wVk: VK_RETURN, dwFlags: up, ..Default::default() } } else { KEYBDINPUT { wVk: VIRTUAL_KEY(0), wScan: unit, dwFlags: KEYEVENTF_UNICODE | up, ..Default::default() } };
            events.push(EVENT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki } });
        }
    }
    unsafe { SendInput(&events, std::mem::size_of::<EVENT>() as i32) };
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_question_stays_until_it_is_answered() {
        let mut all = Vec::new();
        let say = |state: &str, project: &str, ask: Value, cancelled: Value| json!({ "state": state, "name": "Claude Code", "project": project, "ask": ask, "cancelled": cancelled });
        heard(&mut all, say("needs_input", "a", json!({ "id": 7 }), Value::Null), 1);
        heard(&mut all, say("tool", "a", Value::Null, Value::Null), 2);
        assert_eq!(all[0]["ask"]["id"], 7);
        heard(&mut all, say("working", "b", Value::Null, Value::Null), 3);
        assert_eq!(all.len(), 2);
        heard(&mut all, Value::Null, 4);
        assert_eq!((all.len(), &all[0]["project"]), (1, &"a".into()));
        heard(&mut all, say("working", "a", Value::Null, 7.into()), 5);
        assert!(all.len() == 1 && all[0]["ask"].is_null());
    }

    #[test]
    fn only_known_keys_are_pressed() {
        assert!(keys("paste").is_some_and(|k| k.len() == 2));
        assert!(keys("format").is_none());
    }
}
