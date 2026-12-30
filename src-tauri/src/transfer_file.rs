//! The file that carries Portik to another computer: its format, and how its content joins what is already there.
//! Nothing here touches the disk or Windows; transfer.rs does.
use base64::{engine::general_purpose::STANDARD, Engine};
use ring::{aead, pbkdf2, rand::{SecureRandom, SystemRandom}};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::num::NonZeroU32;

const FORMAT: u64 = 1;
const ROUNDS: u32 = 600_000;
pub const MIN_PASSWORD: usize = 8;
const SNIPPETS: &str = "portik-snippets";
const WIDGETS: &str = "portik-widgets";
const QUICK_NOTE: &str = "portik-quick-note";
const FOLDERS: &str = "portik-dock-folders";
const PINS_SYNCED: &str = "taskbar_pins_synced";
const CALENDAR: &str = "local_calendar.json";
const LAYOUTS: &str = "layouts.json";
const ICON_LIST: &str = "custom_icons/custom_icons.json";
const SOUNDS: [&str; 3] = ["needs_input", "done", "error"];

pub type Settings = HashMap<String, Value>;
/// localStorage, which every Portik window shares.
pub type Store = BTreeMap<String, String>;
/// Name inside Portik's data folder, and the content in base64.
pub type Files = BTreeMap<String, String>;

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
pub struct Bundle {
    pub made: i64,
    pub version: String,
    pub computer: String,
    /// The user's folder on the old computer, so paths under it can follow.
    pub home: String,
    pub settings: Settings,
    pub store: Store,
    pub files: Files,
    pub secrets: Option<Secrets>,
}

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default)]
pub struct Secrets {
    pub ai: BTreeMap<String, String>,
    pub virustotal: Option<String>,
    pub accounts: Vec<(crate::caldav::Account, String)>,
    pub links: Vec<(crate::ics::LinkMeta, String)>,
    pub share: Option<(String, String)>,
}

#[derive(Deserialize)]
pub struct Locked {
    salt: String,
    nonce: String,
    rounds: u32,
    data: String,
}

pub enum Opened {
    Ready(Bundle),
    Locked(Locked),
}

fn key(password: &str, salt: &[u8], rounds: NonZeroU32) -> Result<aead::LessSafeKey, String> {
    let mut bytes = [0u8; 32];
    pbkdf2::derive(pbkdf2::PBKDF2_HMAC_SHA256, rounds, salt, password.as_bytes(), &mut bytes);
    aead::UnboundKey::new(&aead::AES_256_GCM, &bytes).map(aead::LessSafeKey::new).map_err(|_| "crypto".into())
}

/// The file's text. Without a password it can be read by anyone, so secrets never go into such a file.
pub fn seal(bundle: &Bundle, password: &str) -> Result<String, String> {
    if password.is_empty() {
        if bundle.secrets.is_some() {
            return Err("password-short".into());
        }
        return Ok(json!({ "portik": FORMAT, "content": bundle }).to_string());
    }
    if password.chars().count() < MIN_PASSWORD {
        return Err("password-short".into());
    }
    let (mut salt, mut nonce) = ([0u8; 16], [0u8; aead::NONCE_LEN]);
    let random = SystemRandom::new();
    random.fill(&mut salt).and_then(|_| random.fill(&mut nonce)).map_err(|_| "crypto".to_string())?;
    let mut data = serde_json::to_vec(bundle).map_err(|e| e.to_string())?;
    key(password, &salt, NonZeroU32::new(ROUNDS).ok_or("crypto")?)?
        .seal_in_place_append_tag(aead::Nonce::assume_unique_for_key(nonce), aead::Aad::empty(), &mut data)
        .map_err(|_| "crypto".to_string())?;
    Ok(json!({ "portik": FORMAT, "salt": STANDARD.encode(salt), "nonce": STANDARD.encode(nonce), "rounds": ROUNDS, "data": STANDARD.encode(data) }).to_string())
}

/// Reads a transfer file, or the plain settings file that Portik exported until 1.0.4.
pub fn read(text: &str) -> Result<Opened, String> {
    let damaged = || "damaged".to_string();
    let mut json: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|_| damaged())?;
    let map = json.as_object_mut().ok_or_else(damaged)?;
    match map.get("portik").and_then(Value::as_u64) {
        Some(format) if format > FORMAT => Err("newer".into()),
        Some(_) => match map.remove("content") {
            // Portik never writes keys without a password, so a file like that was made by someone else.
            Some(content) => match serde_json::from_value::<Bundle>(content) {
                Ok(bundle) if bundle.secrets.is_none() => Ok(Opened::Ready(bundle)),
                _ => Err(damaged()),
            },
            None => serde_json::from_value(json).map(Opened::Locked).map_err(|_| damaged()),
        },
        None if map.keys().any(|k| k.starts_with("portik-")) => {
            let settings = std::mem::take(map).into_iter().collect();
            Ok(Opened::Ready(Bundle { settings, ..Default::default() }))
        }
        None => Err(damaged()),
    }
}

pub fn unlock(file: &Locked, password: &str) -> Result<Bundle, String> {
    let damaged = |_| "damaged".to_string();
    let salt = STANDARD.decode(&file.salt).map_err(damaged)?;
    let nonce: [u8; aead::NONCE_LEN] = STANDARD.decode(&file.nonce).map_err(damaged)?.try_into().map_err(|_| "damaged".to_string())?;
    let mut data = STANDARD.decode(&file.data).map_err(damaged)?;
    // A made-up file must not keep the processor busy for hours.
    let rounds = NonZeroU32::new(file.rounds).filter(|r| r.get() <= ROUNDS * 10).ok_or("damaged")?;
    let plain = key(password, &salt, rounds)?
        .open_in_place(aead::Nonce::assume_unique_for_key(nonce), aead::Aad::empty(), &mut data)
        .map_err(|_| "password-wrong".to_string())?;
    serde_json::from_slice(plain).map_err(|_| "damaged".into())
}

fn is_pins(name: &str) -> bool {
    (name.starts_with("pinned_apps.") || name.starts_with("portik_pins.")) && name.ends_with(".json")
        && !name.contains("broken") && name.chars().all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c))
}

fn sound_state(name: &str) -> Option<&str> {
    let (state, kind) = name.strip_prefix("sounds/")?.split_once('.')?;
    (SOUNDS.contains(&state) && ["mp3", "wav", "ogg", "m4a"].contains(&kind)).then_some(state)
}

/// The only files that travel. A name from a file someone else made can't reach outside Portik's folder.
pub fn travels(name: &str) -> bool {
    let icon = name.strip_prefix("custom_icons/").and_then(|n| n.strip_suffix(".png"))
        .is_some_and(|n| !n.is_empty() && n != "." && n != ".." && !n.chars().any(|c| c.is_control() || r#":\/*?"<>|"#.contains(c)));
    icon || is_pins(name) || sound_state(name).is_some()
        || [CALENDAR, LAYOUTS, ICON_LIST, PINS_SYNCED, "mdm/prefs.json", "mdm/limits.json", "mdm/queue.json"].contains(&name)
}

/// Leaves out what may not travel and JSON that can't be read.
pub fn sound_files(files: Files) -> Files {
    files.into_iter().filter(|(name, _)| travels(name)).filter(|(name, data)| {
        STANDARD.decode(data).is_ok_and(|bytes| !name.ends_with(".json") || serde_json::from_slice::<Value>(&bytes).is_ok())
    }).collect()
}

fn json_in(files: &Files, name: &str) -> Option<Value> {
    serde_json::from_slice(&STANDARD.decode(files.get(name)?).ok()?).ok()
}

fn put_json(files: &mut Files, name: &str, value: &Value) {
    files.insert(name.into(), STANDARD.encode(value.to_string()));
}

/// The text with every path under the old user folder moved to the new one.
fn rehome(text: &str, old: &str, new: &str) -> String {
    let mut text = text.to_string();
    // As it is, inside JSON text, and with slashes the other way.
    for (from, to) in [("\\", "\\\\"), ("\\", "\\"), ("\\", "/")] {
        let (old, new) = (old.replace(from, to), new.replace(from, to));
        text = replace_path(&text, &old.to_lowercase(), &new.to_lowercase(), false);
        text = replace_path(&text, &old, &new, true);
    }
    text
}

fn replace_path(text: &str, old: &str, new: &str, any_case: bool) -> String {
    let (hay, needle) = if any_case { (text.to_ascii_lowercase(), old.to_ascii_lowercase()) } else { (text.to_string(), old.to_string()) };
    let mut out = String::with_capacity(text.len());
    let mut at = 0;
    while let Some(found) = hay[at..].find(&needle) {
        let (start, end) = (at + found, at + found + needle.len());
        out.push_str(&text[at..start]);
        // C:\Users\ali is not the start of C:\Users\alican.
        let whole = hay[end..].chars().next().is_none_or(|c| "\\/\"|".contains(c));
        out.push_str(if whole { new } else { &text[start..end] });
        at = end;
    }
    out.push_str(&text[at..]);
    out
}

fn rehome_value(value: &mut Value, old: &str, new: &str) {
    match value {
        Value::String(s) => *s = rehome(s, old, new),
        Value::Array(list) => list.iter_mut().for_each(|v| rehome_value(v, old, new)),
        Value::Object(map) => {
            *map = std::mem::take(map).into_iter().map(|(k, mut v)| {
                rehome_value(&mut v, old, new);
                (rehome(&k, old, new), v)
            }).collect();
        }
        _ => {}
    }
}

/// What the user wrote, as opposed to a setting. An import never throws these away.
fn is_content(key: &str) -> bool {
    key.starts_with("portik-widget-note-") || key.starts_with("portik-widget-todo-")
        || [QUICK_NOTE, FOLDERS, "portik-song-history", SNIPPETS].contains(&key)
}

/// Points the paths in a file from another computer at this one's user folder.
pub fn move_home(bundle: &mut Bundle, home: &str) {
    let old = bundle.home.trim_end_matches('\\').to_string();
    let home = home.trim_end_matches('\\');
    if old.len() < 4 || home.is_empty() || old == home {
        return;
    }
    // Text the user wrote stays as written; folders hold programs.
    for (_, value) in bundle.settings.iter_mut().filter(|(k, _)| !is_content(k)) {
        rehome_value(value, &old, home);
    }
    for (_, value) in bundle.store.iter_mut().filter(|(k, _)| !is_content(k) || *k == FOLDERS) {
        *value = rehome(value, &old, home);
    }
    let names: Vec<String> = bundle.files.keys().filter(|n| is_pins(n) || *n == LAYOUTS).cloned().collect();
    for name in names {
        if let Some(mut json) = json_in(&bundle.files, &name) {
            rehome_value(&mut json, &old, home);
            put_json(&mut bundle.files, &name, &json);
        }
    }
    // An icon's file is named after its program's path.
    if let Some(Value::Object(list)) = json_in(&bundle.files, ICON_LIST) {
        let mut moved = serde_json::Map::new();
        for (file, program) in list {
            let program = rehome(program.as_str().unwrap_or(&file), &old, home);
            let name = icon_name(&program);
            if name != file {
                if let Some(picture) = bundle.files.remove(&format!("custom_icons/{file}.png")) {
                    bundle.files.insert(format!("custom_icons/{name}.png"), picture);
                }
            }
            moved.insert(name, program.into());
        }
        put_json(&mut bundle.files, ICON_LIST, &Value::Object(moved));
    }
}

/// The file name of a program's own icon, without the extension.
pub fn icon_name(key: &str) -> String {
    key.replace([':', '\\', '/', '*', '?', '"', '<', '>', '|'], "_")
}

/// Takes out the programs that are not on this computer and answers with their names.
pub fn drop_missing(bundle: &mut Bundle, exists: impl Fn(&str) -> bool) -> Vec<String> {
    let mut missing: Vec<String> = Vec::new();
    let mut keep = |app: &Value| {
        let path = app["path"].as_str().unwrap_or_default();
        // Store apps, web addresses and names that Windows finds by itself have no path to look at.
        let on_disk = path.as_bytes().get(1..3) == Some(b":\\");
        if !on_disk || exists(path) {
            return true;
        }
        let name = app["name"].as_str().unwrap_or(path).to_string();
        if !missing.contains(&name) {
            missing.push(name);
        }
        false
    };
    let names: Vec<String> = bundle.files.keys().filter(|n| is_pins(n)).cloned().collect();
    for name in names {
        if let Some(Value::Array(mut apps)) = json_in(&bundle.files, &name) {
            apps.retain(&mut keep);
            put_json(&mut bundle.files, &name, &Value::Array(apps));
        }
    }
    if let Some(Value::Array(mut folders)) = bundle.store.get(FOLDERS).and_then(|s| serde_json::from_str(s).ok()) {
        for folder in &mut folders {
            if let Some(apps) = folder["apps"].as_array_mut() {
                apps.retain(&mut keep);
            }
        }
        folders.retain(|f| f["apps"].as_array().is_some_and(|a| !a.is_empty()));
        bundle.store.insert(FOLDERS.into(), Value::Array(folders).to_string());
    }
    missing
}

/// A list kept as JSON text or as JSON.
fn list_of(value: Option<&Value>) -> Vec<Value> {
    match value {
        Some(Value::String(s)) => serde_json::from_str(s).unwrap_or_default(),
        Some(Value::Array(list)) => list.clone(),
        _ => Vec::new(),
    }
}

pub fn widgets(settings: &Settings) -> Vec<Value> {
    list_of(settings.get(WIDGETS))
}

/// Brings widgets that would open outside every screen back to the first one. `screens`: x, y, width, height.
pub fn place_widgets(settings: &mut Settings, screens: &[(i64, i64, i64, i64)]) -> usize {
    const ROOM: i64 = 340;
    let Some(&(sx, sy, sw, sh)) = screens.first() else { return 0 };
    let mut list = widgets(settings);
    let mut taken: HashSet<(i64, i64)> = HashSet::new();
    let mut moved = 0;
    for w in &mut list {
        let (mut x, mut y) = (w["x"].as_i64().unwrap_or(0), w["y"].as_i64().unwrap_or(0));
        let seen = screens.iter().any(|&(mx, my, mw, mh)| x + 60 >= mx && x + 60 < mx + mw && y + 40 >= my && y + 40 < my + mh);
        if !seen && w.is_object() {
            x = x.min(sx + sw - ROOM).max(sx + 20);
            y = y.min(sy + sh - ROOM).max(sy + 20);
            while taken.contains(&(x, y)) && y > sy + 60 {
                y -= 40;
            }
            w["x"] = x.into();
            w["y"] = y.into();
            moved += 1;
        }
        taken.insert((x, y));
    }
    if moved > 0 {
        settings.insert(WIDGETS.into(), Value::Array(list).to_string().into());
    }
    moved
}

/// The imported entries, then those only this computer has.
fn union(imported: Vec<Value>, here: Vec<Value>, id: &str) -> Vec<Value> {
    let known: Vec<Value> = imported.iter().map(|v| v[id].clone()).collect();
    imported.into_iter().chain(here.into_iter().filter(|v| !known.contains(&v[id]))).collect()
}

fn written(store: &Store, id: &str) -> bool {
    let text = |kind: &str| store.get(&format!("portik-widget-{kind}-{id}")).map(|s| s.trim().to_string()).unwrap_or_default();
    !text("note").is_empty() || !["", "[]"].contains(&text("todo").as_str())
}

/// Both texts, or the longer one when it already holds the other.
fn join_notes(imported: &str, here: &str) -> String {
    if imported.contains(here.trim()) {
        imported.into()
    } else if here.contains(imported.trim()) {
        here.into()
    } else {
        format!("{}\n\n{}", imported.trim_end(), here)
    }
}

/// Joins an imported file with what this computer has: the file's settings and dock win, nothing the user wrote here is lost.
pub fn merge(mut new: Bundle, here: &Bundle) -> Bundle {
    let snippets = |b: &Bundle| list_of(b.store.get(SNIPPETS).map(|s| Value::String(s.clone())).as_ref().or(b.settings.get(SNIPPETS)));
    let all = union(snippets(&new), snippets(here), "name");

    let note_widgets: Vec<Value> = widgets(&here.settings).into_iter().filter(|w| w["id"].as_str().is_some_and(|id| written(&here.store, id))).collect();
    let all_widgets = union(widgets(&new.settings), note_widgets, "id");
    if !all_widgets.is_empty() {
        new.settings.insert(WIDGETS.into(), Value::Array(all_widgets).to_string().into());
    }

    if new.store.is_empty() {
        // A settings file of an older version: whatever it could not hold stays.
        new.store = here.store.iter().filter(|(k, _)| is_content(k) || !here.settings.contains_key(*k)).map(|(k, v)| (k.clone(), v.clone())).collect();
    }
    for (key, value) in here.store.iter().filter(|(k, _)| is_content(k)) {
        let imported = new.store.entry(key.clone()).or_insert_with(|| value.clone());
        if key == QUICK_NOTE || key.starts_with("portik-widget-note-") {
            *imported = join_notes(imported, value);
        } else if key.starts_with("portik-widget-todo-") {
            let items = |text: &str| list_of(Some(&Value::String(text.into())));
            *imported = Value::Array(union(items(imported), items(value), "t")).to_string();
        }
    }
    if !all.is_empty() {
        let text = Value::Array(all).to_string();
        new.store.insert(SNIPPETS.into(), text.clone());
        new.settings.insert(SNIPPETS.into(), text.into());
    }

    let imported = std::mem::replace(&mut new.files, here.files.clone());
    if imported.keys().any(|n| is_pins(n)) {
        new.files.retain(|n, _| !is_pins(n));
        // Without the mark the dock would fill itself from the taskbar once more.
        new.files.insert(PINS_SYNCED.into(), STANDARD.encode("1"));
    }
    for (name, data) in &imported {
        match name.as_str() {
            CALENDAR => {
                let (a, b) = (json_in(&imported, name).unwrap_or_default(), json_in(&here.files, name).unwrap_or_default());
                let joined = |part: &str| Value::Array(union(list_of(a.get(part)), list_of(b.get(part)), "id"));
                put_json(&mut new.files, name, &json!({ "events": joined("events"), "todos": joined("todos") }));
            }
            LAYOUTS => {
                let joined = union(list_of(json_in(&imported, name).as_ref()), list_of(json_in(&here.files, name).as_ref()), "name");
                put_json(&mut new.files, name, &Value::Array(joined));
            }
            ICON_LIST => {
                let mut list = json_in(&here.files, name).and_then(|v| v.as_object().cloned()).unwrap_or_default();
                list.extend(json_in(&imported, name).and_then(|v| v.as_object().cloned()).unwrap_or_default());
                put_json(&mut new.files, name, &Value::Object(list));
            }
            _ => {
                if let Some(state) = sound_state(name) {
                    new.files.retain(|n, _| sound_state(n) != Some(state));
                }
                new.files.insert(name.clone(), data.clone());
            }
        }
    }
    new
}

/// What a file holds, to show before anything changes.
#[derive(Serialize, Default)]
pub struct Contents {
    pub made: i64,
    pub computer: String,
    pub apps: usize,
    pub icons: usize,
    pub widgets: usize,
    pub calendar: usize,
    pub snippets: usize,
    pub ai: usize,
    pub accounts: usize,
    pub share: bool,
    pub missing: Vec<String>,
    pub moved: usize,
}

pub fn contents(b: &Bundle) -> Contents {
    let count = |name: &str| json_in(&b.files, name).and_then(|v| v.as_array().map(Vec::len)).unwrap_or(0);
    let calendar = json_in(&b.files, CALENDAR).unwrap_or_default();
    let secrets = b.secrets.clone().unwrap_or_default();
    Contents {
        made: b.made,
        computer: b.computer.clone(),
        apps: b.files.keys().filter(|n| is_pins(n)).map(|n| count(n)).max().unwrap_or(0),
        icons: b.files.keys().filter(|n| n.starts_with("custom_icons/") && n.ends_with(".png")).count(),
        widgets: widgets(&b.settings).len(),
        calendar: list_of(calendar.get("events")).len() + list_of(calendar.get("todos")).len(),
        snippets: list_of(b.settings.get(SNIPPETS)).len().max(list_of(b.store.get(SNIPPETS).map(|s| Value::String(s.clone())).as_ref()).len()),
        ai: secrets.ai.len() + secrets.virustotal.is_some() as usize,
        accounts: secrets.accounts.len() + secrets.links.len(),
        share: secrets.share.is_some(),
        ..Default::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(value: Value) -> String {
        STANDARD.encode(value.to_string())
    }

    fn sample() -> Bundle {
        Bundle {
            home: r"C:\Users\meade".into(),
            settings: [("portik-scale".to_string(), json!("1.1"))].into(),
            files: [("pinned_apps.json".to_string(), file(json!([{ "name": "A", "path": r"C:\Users\meade\a.exe" }])))].into(),
            ..Default::default()
        }
    }

    #[test]
    fn opens_only_with_its_password() {
        let mut bundle = sample();
        bundle.secrets = Some(Secrets { ai: [("openai".to_string(), "sk-secret".to_string())].into(), ..Default::default() });
        assert!(seal(&bundle, "").is_err(), "secrets need a password");
        assert!(seal(&bundle, "short").is_err());
        let text = seal(&bundle, "doğru parola").unwrap();
        assert!(!text.contains("sk-secret") && !text.contains("meade"));
        let Ok(Opened::Locked(locked)) = read(&text) else { panic!("locked") };
        assert_eq!(unlock(&locked, "yanlış parola").err().as_deref(), Some("password-wrong"));
        assert_eq!(unlock(&locked, "doğru parola").unwrap().secrets.unwrap().ai["openai"], "sk-secret");
        // One changed byte is noticed.
        let Locked { salt, nonce, rounds, data } = locked;
        let mut bytes = STANDARD.decode(data).unwrap();
        bytes[3] ^= 1;
        let changed = Locked { salt, nonce, rounds, data: STANDARD.encode(bytes) };
        assert!(unlock(&changed, "doğru parola").is_err());
    }

    #[test]
    fn reads_plain_old_and_foreign_files() {
        let text = seal(&sample(), "").unwrap();
        assert!(matches!(read(&text), Ok(Opened::Ready(b)) if b.settings["portik-scale"] == "1.1"));
        assert!(matches!(read("\u{feff}{\"portik-scale\":\"2\"}"), Ok(Opened::Ready(b)) if b.settings["portik-scale"] == "2"));
        assert_eq!(read("{\"portik\":2,\"content\":{}}").err().as_deref(), Some("newer"));
        for bad in ["", "[]", "{}", "{\"a\":1}", "{\"portik\":1}", "{\"portik\":1,\"content\":{\"secrets\":{\"share\":[\"https://x\",\"k\"]}}}"] {
            assert_eq!(read(bad).err().as_deref(), Some("damaged"), "{bad}");
        }
    }

    #[test]
    fn only_known_files_travel() {
        for ok in ["pinned_apps.json", "pinned_apps.__._DISPLAY1.json", "portik_pins.json", "local_calendar.json", "custom_icons/C__a b.exe.png", "sounds/done.mp3", "mdm/prefs.json", "mdm/queue.json"] {
            assert!(travels(ok), "{ok}");
        }
        for bad in ["settings.json", "agent.json", "../pinned_apps.json", "pinned_apps./../x.json", "custom_icons/../../a.png", r"custom_icons/..\a.png", "custom_icons/a:b.png", "custom_icons/...png", "sounds/evil.mp3", "sounds/done.exe", "mdm/portik-secret", "share.json"] {
            assert!(!travels(bad), "{bad}");
        }
    }

    #[test]
    fn paths_follow_the_user_folder() {
        let (old, new) = (r"C:\Users\meade", r"C:\Users\Adem İş");
        assert_eq!(rehome(r"C:\Users\meade\x.exe", old, new), r"C:\Users\Adem İş\x.exe");
        assert_eq!(rehome(r"c:\users\MEADE\x.exe", old, new), r"C:\Users\Adem İş\x.exe");
        assert_eq!(rehome(r#"{"p":"C:\\Users\\meade\\x"}"#, old, new), r#"{"p":"C:\\Users\\Adem İş\\x"}"#);
        assert_eq!(rehome(r"c:\users\meade\x", old, new), format!("{}\\x", new.to_lowercase()));
        assert_eq!(rehome(r"C:\Users\meade2\x", old, new), r"C:\Users\meade2\x");
        assert_eq!(rehome("C:/Users/meade", old, new), "C:/Users/Adem İş");

        let mut b = sample();
        b.files.insert(ICON_LIST.into(), file(json!({ "C__Users_meade_a.exe": r"C:\Users\meade\a.exe" })));
        b.files.insert("custom_icons/C__Users_meade_a.exe.png".into(), "cGlj".into());
        b.store.insert(QUICK_NOTE.into(), r"C:\Users\meade\not".into());
        move_home(&mut b, r"C:\Users\is");
        assert_eq!(json_in(&b.files, "pinned_apps.json").unwrap()[0]["path"], r"C:\Users\is\a.exe");
        assert!(b.files.contains_key("custom_icons/C__Users_is_a.exe.png"));
        assert_eq!(json_in(&b.files, ICON_LIST).unwrap()["C__Users_is_a.exe"], r"C:\Users\is\a.exe");
        assert_eq!(b.store[QUICK_NOTE], r"C:\Users\meade\not", "a note stays as written");
    }

    #[test]
    fn programs_that_are_not_here_are_named_and_left_out() {
        let mut b = sample();
        b.files.insert("pinned_apps.json".into(), file(json!([
            { "name": "Var", "path": r"C:\var.exe" }, { "name": "Yok", "path": r"C:\yok.exe" }, { "name": "Edge", "path": "msedge" },
            { "name": "Mağaza", "path": r"shell:AppsFolder\x!App" }
        ])));
        b.store.insert(FOLDERS.into(), json!([{ "id": "1", "apps": [{ "name": "Yok", "path": r"C:\yok.exe" }] }, { "id": "2", "apps": [{ "name": "Var", "path": r"C:\var.exe" }] }]).to_string());
        assert_eq!(drop_missing(&mut b, |p| p == r"C:\var.exe"), ["Yok"]);
        assert_eq!(contents(&b).apps, 3);
        assert_eq!(list_of(Some(&Value::String(b.store[FOLDERS].clone()))).len(), 1);
    }

    #[test]
    fn widgets_come_back_to_a_screen() {
        let mut s: Settings = [(WIDGETS.to_string(), json!("[{\"id\":\"1\",\"x\":100,\"y\":100},{\"id\":\"2\",\"x\":3000,\"y\":100},{\"id\":\"3\",\"x\":3200,\"y\":100}]"))].into();
        assert_eq!(place_widgets(&mut s, &[(0, 0, 1920, 1080)]), 2);
        let list = widgets(&s);
        assert_eq!(list[0]["x"], 100);
        assert_eq!(list[1]["x"], 1580);
        assert_ne!((&list[1]["x"], &list[1]["y"]), (&list[2]["x"], &list[2]["y"]));
        assert_eq!(place_widgets(&mut s, &[(0, 0, 1920, 1080)]), 0);
    }

    #[test]
    fn a_merge_keeps_what_was_written_here() {
        let mut new = sample();
        new.settings.insert(WIDGETS.into(), json!("[{\"id\":\"1\",\"kind\":\"clock\"}]"));
        new.store = [(QUICK_NOTE, "ev"), (SNIPPETS, r#"[{"name":"a","text":"ev"}]"#), ("portik-clock-tab", "x")].map(|(k, v)| (k.to_string(), v.to_string())).into();
        new.files.insert(CALENDAR.into(), file(json!({ "events": [{ "id": "e1", "title": "ev" }] })));
        new.files.insert("sounds/done.wav".into(), "AAAA".into());

        let mut here = Bundle::default();
        here.settings.insert(WIDGETS.into(), json!("[{\"id\":\"7\",\"kind\":\"note\"},{\"id\":\"8\",\"kind\":\"clock\"},{\"id\":\"9\",\"kind\":\"todo\"}]"));
        here.store = [(QUICK_NOTE, "iş"), ("portik-widget-note-7", "iş notu"), ("portik-widget-todo-9", "[]"), (SNIPPETS, r#"[{"name":"a","text":"iş"},{"name":"b","text":"iş"}]"#), ("portik-old", "1")].map(|(k, v)| (k.to_string(), v.to_string())).into();
        here.files.insert("pinned_apps.DISPLAY1.json".into(), file(json!([])));
        here.files.insert("sounds/done.mp3".into(), "BBBB".into());
        here.files.insert(CALENDAR.into(), file(json!({ "events": [{ "id": "e1", "title": "iş" }, { "id": "e2" }], "todos": [{ "id": "t" }] })));

        let all = merge(new, &here);
        assert_eq!(widgets(&all.settings).iter().map(|w| w["id"].as_str().unwrap()).collect::<Vec<_>>(), ["1", "7"]);
        assert_eq!(all.store[QUICK_NOTE], "ev\n\niş");
        assert_eq!(all.store["portik-widget-note-7"], "iş notu");
        assert!(!all.store.contains_key("portik-old"));
        let snippets = list_of(all.settings.get(SNIPPETS));
        assert_eq!((snippets.len(), snippets[0]["text"].as_str()), (2, Some("ev")));
        assert!(all.files.contains_key(PINS_SYNCED) && !all.files.contains_key("pinned_apps.DISPLAY1.json"));
        assert!(all.files.contains_key("sounds/done.wav") && !all.files.contains_key("sounds/done.mp3"));
        let calendar = json_in(&all.files, CALENDAR).unwrap();
        assert_eq!((calendar["events"].as_array().unwrap().len(), calendar["events"][0]["title"].as_str()), (2, Some("ev")));
        assert_eq!(calendar["todos"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn a_widget_on_both_computers_keeps_both_texts() {
        let bundle = |note: &str, todo: &str| Bundle {
            store: [("portik-widget-note-1", note), ("portik-widget-todo-2", todo)].map(|(k, v)| (k.to_string(), v.to_string())).into(),
            ..Default::default()
        };
        let all = merge(bundle("ev", r#"[{"t":"a","done":true}]"#), &bundle("iş", r#"[{"t":"a","done":false},{"t":"b","done":false}]"#));
        assert_eq!(all.store["portik-widget-note-1"], "ev\n\niş");
        assert_eq!(all.store["portik-widget-todo-2"], r#"[{"t":"a","done":true},{"t":"b","done":false}]"#);
        assert_eq!(join_notes("süt", "süt, ekmek"), "süt, ekmek");
        assert_eq!(join_notes("süt, ekmek", "süt"), "süt, ekmek");
    }

    #[test]
    fn an_old_settings_file_leaves_the_dock_and_the_rest_alone() {
        let Ok(Opened::Ready(old)) = read("{\"portik-scale\":\"2\"}") else { panic!() };
        let mut here = sample();
        here.store = [("portik-scale", "1.1"), ("portik-clock-tab", "x"), (FOLDERS, "[]")].map(|(k, v)| (k.to_string(), v.to_string())).into();
        let all = merge(old, &here);
        assert_eq!(all.files, here.files);
        assert_eq!(all.store.keys().map(String::as_str).collect::<Vec<_>>(), ["portik-clock-tab", FOLDERS]);
    }
}
