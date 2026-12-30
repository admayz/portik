//! The page of own buttons on the kept desk panel. What each button does is set up in Settings › Phone panel and stays on this
//! computer; the phone only says which one was pressed.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Manager};

const PAGES_MAX: usize = 8;
const KEYS_MAX: usize = 48;
const STEPS_MAX: usize = 8;
const PICTURE_MAX: usize = 300_000;

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
pub struct Deck {
    pages: Vec<Page>,
}

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
struct Page {
    id: String,
    name: String,
    /// Buttons beside each other; 0 leaves it to the phone.
    columns: u8,
    keys: Vec<Key>,
}

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
struct Key {
    id: String,
    title: String,
    /// The user's own: a picture as a data URL, or an emoji.
    icon: String,
    /// The icon of the program it opens, as a data URL.
    auto: String,
    color: String,
    steps: Vec<Step>,
}

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
struct Step {
    /// app, path, site, keys, type, do, volume or wait.
    kind: String,
    value: String,
    args: Option<String>,
    /// The program's name, for the editor.
    name: String,
}

static DECK: Mutex<Option<Arc<Deck>>> = Mutex::new(None);
/// The buttons at work now; a second press meanwhile does nothing.
static BUSY: Mutex<Vec<String>> = Mutex::new(Vec::new());

fn path(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_config_dir().ok()?.join("phone_deck.json"))
}

fn deck(app: &AppHandle) -> Arc<Deck> {
    let Ok(mut known) = DECK.lock() else { return Arc::default() };
    known.get_or_insert_with(|| {
        let read = || serde_json::from_slice::<Deck>(&std::fs::read(path(app)?).ok()?).ok();
        Arc::new(read().filter(|d| check(d).is_ok()).unwrap_or_default())
    }).clone()
}

fn is_picture(text: &str) -> bool {
    ["png", "jpeg", "webp"].iter().any(|kind| text.starts_with(&format!("data:image/{kind};base64,"))) && text.len() <= PICTURE_MAX
}

fn site(text: &str) -> Option<String> {
    let url = reqwest::Url::parse(text).ok()?;
    matches!(url.scheme(), "http" | "https").then(|| url.to_string())
}

fn check(deck: &Deck) -> Result<(), &'static str> {
    let short = |t: &str, max: usize| t.chars().count() <= max;
    let mut ids: Vec<&str> = Vec::new();
    if deck.pages.len() > PAGES_MAX {
        return Err("too-many");
    }
    for page in &deck.pages {
        if page.keys.len() > KEYS_MAX {
            return Err("too-many");
        }
        if !short(&page.name, 40) || page.columns > 12 {
            return Err("invalid");
        }
        ids.push(&page.id);
        for key in &page.keys {
            ids.push(&key.id);
            let color = key.color.is_empty() || (key.color.len() == 7 && key.color.starts_with('#') && key.color[1..].chars().all(|c| c.is_ascii_hexdigit()));
            let icon = short(&key.icon, 12) || is_picture(&key.icon);
            let auto = key.auto.is_empty() || is_picture(&key.auto);
            let steps = key.steps.len() <= STEPS_MAX && key.steps.iter().all(|s| s.kind.len() <= 20 && short(&s.value, 2000) && short(&s.name, 300) && s.args.as_ref().is_none_or(|a| short(a, 2000)));
            if !(color && icon && auto && steps && short(&key.title, 60)) {
                return Err("invalid");
            }
        }
    }
    let fine = |id: &str| !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    let count = ids.len();
    ids.sort_unstable();
    ids.dedup();
    if ids.len() != count || !ids.into_iter().all(fine) {
        return Err("invalid");
    }
    Ok(())
}

/// Whether there is anything to show on the phone.
pub fn ready(app: &AppHandle) -> bool {
    deck(app).pages.iter().any(|p| !p.keys.is_empty())
}

/// `deck` is the page; `deck-icon/<id>` a button's picture, which the phone asks for once.
pub fn part(app: &AppHandle, name: &str) -> Option<Value> {
    let deck = deck(app);
    if let Some(id) = name.strip_prefix("deck-icon/") {
        let key = deck.pages.iter().flat_map(|p| &p.keys).find(|k| k.id == id)?;
        return Some(json!(picture(key)?));
    }
    if name != "deck" {
        return None;
    }
    let has = |what: &str| deck.pages.iter().flat_map(|p| &p.keys).any(|k| k.steps.len() == 1 && k.steps[0].kind == "do" && k.steps[0].value == what);
    // Only what a button on the page shows is asked for.
    let mut on = serde_json::Map::new();
    if has("mute") {
        on.insert("mute".into(), json!(tauri::async_runtime::block_on(crate::commands::get_volume_state()).is_ok_and(|v| v.is_muted)));
    }
    if has("mic") {
        on.insert("mic".into(), json!(crate::mic::muted() == Some(true)));
    }
    if has("night") {
        on.insert("night".into(), json!(crate::night_light::get_night_light()));
    }
    if has("awake") {
        on.insert("awake".into(), json!(crate::toolbox::keep_awake(None)));
    }
    let key = |k: &Key| json!({
        "id": k.id, "title": k.title, "color": k.color,
        "emoji": if is_picture(&k.icon) { "" } else { &k.icon },
        "picture": picture(k).map(mark),
        "first": k.steps.first().map(|s| json!({ "kind": s.kind, "value": if matches!(s.kind.as_str(), "do" | "volume" | "keys") { &s.value } else { &s.name } })),
        "single": k.steps.len() == 1,
    });
    let pages: Vec<Value> = deck.pages.iter().filter(|p| !p.keys.is_empty()).map(|p| json!({ "id": p.id, "name": p.name, "columns": p.columns, "keys": p.keys.iter().map(key).collect::<Vec<_>>() })).collect();
    Some(json!({ "pages": pages, "on": on }))
}

fn picture(key: &Key) -> Option<&str> {
    [&key.icon, &key.auto].into_iter().find(|p| !p.is_empty()).filter(|p| is_picture(p)).map(|p| p.as_str())
}

/// Changes when the picture does.
fn mark(picture: &str) -> String {
    use std::hash::{DefaultHasher, Hash, Hasher};
    let mut h = DefaultHasher::new();
    picture.hash(&mut h);
    format!("{:x}", h.finish())
}

/// Does what the button is set to. One with a pause in it goes on by itself; the others say whether it worked.
pub fn press(app: &AppHandle, id: &str) -> bool {
    let deck = deck(app);
    let Some(key) = deck.pages.iter().flat_map(|p| &p.keys).find(|k| k.id == id && !k.steps.is_empty()) else { return false };
    match BUSY.lock() {
        Ok(busy) if busy.iter().any(|b| b == id) => return true,
        Ok(mut busy) => busy.push(id.to_string()),
        Err(_) => return false,
    }
    let (app, id, steps) = (app.clone(), id.to_string(), key.steps.clone());
    let waits = steps.iter().any(|s| s.kind == "wait");
    let work = move || {
        let mut fine = true;
        for (n, one) in steps.iter().enumerate() {
            if n > 0 {
                std::thread::sleep(Duration::from_millis(120));
            }
            if !step(&app, one) {
                crate::diagnostics::log(&format!("phone deck: a step of kind {} did not work", one.kind));
                fine = false;
                break;
            }
        }
        if let Ok(mut busy) = BUSY.lock() {
            busy.retain(|b| *b != id);
        }
        fine
    };
    if waits {
        std::thread::spawn(work);
        return true;
    }
    work()
}

fn step(app: &AppHandle, step: &Step) -> bool {
    match step.kind.as_str() {
        "app" => {
            let Some(main) = app.get_webview_window("main").filter(|_| !step.value.is_empty()) else { return false };
            let window = AsRef::<tauri::Webview>::as_ref(&main).window();
            tauri::async_runtime::spawn(crate::commands::open_app(app.clone(), window, step.value.clone(), step.args.clone()));
            true
        }
        "path" => std::path::Path::new(&step.value).exists() && tauri_plugin_opener::open_path(&step.value, None::<&str>).is_ok(),
        "site" => site(&step.value).is_some_and(|url| tauri_plugin_opener::open_url(url, None::<&str>).is_ok()),
        "keys" => {
            let Some(keys) = combo(&step.value) else { return false };
            crate::dock_extras::send_combo(&keys);
            true
        }
        "type" => {
            crate::phone_desk::write(&step.value);
            true
        }
        "volume" => {
            let Some(percent) = step.value.parse::<u8>().ok().filter(|p| *p <= 100) else { return false };
            crate::commands::set_volume(percent as f32 / 100.0);
            true
        }
        "wait" => {
            std::thread::sleep(Duration::from_millis(step.value.parse::<u64>().unwrap_or(0).min(10_000)));
            true
        }
        "do" => act(app, &step.value),
        _ => false,
    }
}

fn act(app: &AppHandle, what: &str) -> bool {
    let run = |what: Value| crate::phone_desk::run(app, &what);
    let louder = |by: f32| crate::commands::set_volume((crate::commands::get_volume() + by).clamp(0.0, 1.0));
    match what {
        "play" => crate::commands::media_play_pause(),
        "next" => crate::commands::media_next(),
        "previous" => crate::commands::media_previous(),
        "mute" => crate::commands::toggle_mute(),
        "louder" => louder(0.06),
        "quieter" => louder(-0.06),
        "mic" => {
            return crate::mic::muted().is_some_and(|muted| run(json!({ "do": "mic", "on": muted })));
        }
        "night" => return run(json!({ "do": "night", "on": !crate::night_light::get_night_light() })),
        "awake" => return run(json!({ "do": "awake", "on": !crate::toolbox::keep_awake(None) })),
        "screenshot" => crate::shot::shot_start(app.clone(), None),
        "lock" | "sleep" => return run(json!({ "do": "power", "id": what })),
        "focus" | "show-desktop" | "windows" => return run(json!({ "do": what })),
        _ => return false,
    }
    true
}

/// A combination as the editor writes it ("Ctrl+Shift+M"). Letters and signs go by their place on the keyboard, as they were recorded.
fn combo(text: &str) -> Option<Vec<windows::Win32::UI::Input::KeyboardAndMouse::VIRTUAL_KEY>> {
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    // The last key can be "+" only as "=", so "+" always separates.
    text.split('+').map(|name| {
        Some(match name {
            "Ctrl" => VK_CONTROL,
            "Alt" => VK_MENU,
            "Shift" => VK_SHIFT,
            "Win" => VK_LWIN,
            "Space" => VK_SPACE,
            "Enter" => VK_RETURN,
            "Tab" => VK_TAB,
            "Backspace" => VK_BACK,
            "Delete" => VK_DELETE,
            "Insert" => VK_INSERT,
            "Home" => VK_HOME,
            "End" => VK_END,
            "PageUp" => VK_PRIOR,
            "PageDown" => VK_NEXT,
            "Up" => VK_UP,
            "Down" => VK_DOWN,
            "Left" => VK_LEFT,
            "Right" => VK_RIGHT,
            "Escape" => VK_ESCAPE,
            _ => match name.strip_prefix('F').and_then(|n| n.parse::<u16>().ok()) {
                Some(n @ 1..=24) => VIRTUAL_KEY(VK_F1.0 + n - 1),
                _ => {
                    let key = unsafe { MapVirtualKeyW(place(name)?, MAPVK_VSC_TO_VK) };
                    VIRTUAL_KEY(u16::try_from(key).ok().filter(|k| *k > 0)?)
                }
            },
        })
    }).collect()
}

/// The scan code of a key that is named by what a US keyboard has there.
fn place(name: &str) -> Option<u32> {
    let mut signs = name.chars();
    let (sign, None) = (signs.next()?, signs.next()) else { return None };
    [("1234567890-=", 0x02), ("QWERTYUIOP[]", 0x10), ("ASDFGHJKL;'`", 0x1E), ("\\ZXCVBNM,./", 0x2B)].iter().find_map(|(row, first)| row.find(sign).map(|n| first + n as u32))
}

#[tauri::command]
pub fn deck_load(app: AppHandle) -> Deck {
    deck(&app).as_ref().clone()
}

#[tauri::command]
pub fn deck_save(app: AppHandle, deck: Deck) -> Result<(), String> {
    check(&deck)?;
    let file = path(&app).ok_or("no-folder")?;
    let data = serde_json::to_vec(&deck).map_err(|e| e.to_string())?;
    let mut known = DECK.lock().map_err(|e| e.to_string())?;
    if let Some(folder) = file.parent() {
        let _ = std::fs::create_dir_all(folder);
    }
    // Written beside it first, so a power cut can't leave half a file.
    let part = file.with_extension("part");
    std::fs::write(&part, data).and_then(|_| std::fs::rename(&part, &file)).map_err(|e| e.to_string())?;
    *known = Some(Arc::new(deck));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn one(key: Key) -> Deck {
        Deck { pages: vec![Page { id: "p".into(), keys: vec![Key { id: "k".into(), ..key }], ..Default::default() }] }
    }

    #[test]
    fn combinations_are_read_by_place() {
        use windows::Win32::UI::Input::KeyboardAndMouse::{VK_CONTROL, VK_F13, VK_SHIFT, VK_UP};
        assert_eq!(combo("Ctrl+Shift+Up").unwrap(), [VK_CONTROL, VK_SHIFT, VK_UP]);
        assert_eq!(combo("F13").unwrap(), [VK_F13]);
        assert!(combo("Ctrl+").is_none() && combo("Hyper+A").is_none() && combo("").is_none() && combo("F25").is_none());
        assert_eq!([place("1"), place("="), place("Q"), place("A"), place("`"), place("\\"), place("Z"), place("/")], [2, 0x0D, 0x10, 0x1E, 0x29, 0x2B, 0x2C, 0x35].map(Some));
        assert_eq!(combo("Ctrl+M").unwrap().len(), 2);
    }

    #[test]
    fn only_a_sound_deck_is_kept() {
        assert!(check(&one(Key { title: "Kod".into(), icon: "🎧".into(), color: "#1f6f86".into(), ..Default::default() })).is_ok());
        assert!(check(&one(Key { color: "red;}".into(), ..Default::default() })).is_err());
        assert!(check(&one(Key { icon: "data:text/html;base64,AAAAAAAA".into(), ..Default::default() })).is_err());
        assert!(check(&one(Key { steps: vec![Step::default(); STEPS_MAX + 1], ..Default::default() })).is_err());
        let mut twice = one(Key::default());
        let again = twice.pages[0].keys[0].clone();
        twice.pages[0].keys.push(again);
        assert!(check(&twice).is_err());
    }

    #[test]
    fn a_site_is_only_the_web() {
        assert!(site("https://github.com").is_some() && site("http://nas:5000/a").is_some());
        assert!(site("file:///C:/Windows").is_none() && site("javascript:1").is_none() && site("github.com").is_none());
    }
}
