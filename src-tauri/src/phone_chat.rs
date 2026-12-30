//! Discord and Slack on the kept desk panel. Both are set up in Settings › Desk panel, with an app of the user's own, and are only
//! asked while the phone shows their page.
use crate::{discord, slack};
use serde_json::{json, Value};
use std::collections::{BTreeMap, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const IDS: [&str; 2] = ["discord", "slack"];
/// The page asks every two seconds while it is in view.
const SEEN: Duration = Duration::from_secs(20);

struct Chat {
    /// Whether it is set up.
    on: AtomicBool,
    /// Grows when it is set up or removed, so work begun before it puts nothing back.
    turn: AtomicU64,
    working: AtomicBool,
    asked: Mutex<Option<Instant>>,
    shown: Mutex<Value>,
}

static CHATS: [Chat; 2] = [const { Chat { on: AtomicBool::new(false), turn: AtomicU64::new(0), working: AtomicBool::new(false), asked: Mutex::new(None), shown: Mutex::new(Value::Null) } }; 2];
static PRESSED: Mutex<VecDeque<Value>> = Mutex::new(VecDeque::new());
static SLACK: Mutex<Option<slack::Slack>> = Mutex::new(None);
/// Opens the messages on the page. Beside `SLACK`, which is away while it looks for new ones.
static LINKS: Mutex<BTreeMap<String, String>> = Mutex::new(BTreeMap::new());

impl Chat {
    fn show(&self, turn: u64, value: Value) {
        if let Ok(mut shown) = self.shown.lock() {
            if self.turn.load(Ordering::SeqCst) == turn {
                *shown = value;
            }
        }
    }

    fn wanted(&self, turn: u64) -> bool {
        self.turn.load(Ordering::SeqCst) == turn && self.asked.lock().is_ok_and(|a| a.is_some_and(|t| t.elapsed() < SEEN))
    }

    /// Set up anew, or removed.
    fn change(&self, on: bool) {
        self.turn.fetch_add(1, Ordering::SeqCst);
        self.on.store(on, Ordering::SeqCst);
        if let Ok(mut shown) = self.shown.lock() {
            *shown = Value::Null;
        }
    }
}

fn chat(id: &str) -> Option<&'static Chat> {
    CHATS.get(IDS.iter().position(|known| *known == id)?)
}

fn entry(id: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("com.admayz.portik", &format!("panel-{id}")).map_err(|e| e.to_string())
}

fn saved(id: &str) -> Option<Value> {
    serde_json::from_str(&entry(id).ok()?.get_password().ok()?).ok()
}

fn save(id: &str, what: &Value) -> Result<(), String> {
    entry(id)?.set_password(&what.to_string()).map_err(|e| e.to_string())
}

pub fn start() {
    for (id, chat) in IDS.iter().zip(&CHATS) {
        chat.on.store(saved(id).is_some(), Ordering::SeqCst);
    }
}

/// The ones that are set up; the phone shows no page for the others.
pub fn ready() -> Vec<&'static str> {
    IDS.into_iter().zip(&CHATS).filter(|(_, c)| c.on.load(Ordering::SeqCst)).map(|(id, _)| id).collect()
}

/// What the page shows now. Asking for it keeps the work behind it going.
pub fn part(id: &str) -> Option<Value> {
    let chat = chat(id)?;
    if !chat.on.load(Ordering::SeqCst) {
        return Some(json!({ "state": "none" }));
    }
    if let Ok(mut asked) = chat.asked.lock() {
        *asked = Some(Instant::now());
    }
    let turn = chat.turn.load(Ordering::SeqCst);
    if !chat.working.swap(true, Ordering::SeqCst) {
        let is_discord = id == "discord";
        tauri::async_runtime::spawn(async move {
            if is_discord { talk(chat, turn).await } else { read(chat, turn).await }
            chat.working.store(false, Ordering::SeqCst);
        });
    }
    let shown = chat.shown.lock().ok()?.clone();
    Some(if shown.is_null() { json!({ "state": "wait" }) } else { shown })
}

pub fn run(what: &Value) -> bool {
    match what["do"].as_str().unwrap_or("") {
        "slack-open" => {
            let link = LINKS.lock().ok().and_then(|l| l.get(what["id"].as_str()?).cloned());
            link.is_some_and(|l| tauri_plugin_opener::open_url(l, None::<&str>).is_ok())
        }
        "discord-mute" | "discord-deaf" | "discord-leave" | "discord-join" => PRESSED.lock().is_ok_and(|mut p| {
            // Presses nobody took are not done later.
            let live = CHATS[0].working.load(Ordering::SeqCst) && p.len() < 8;
            if live {
                p.push_back(what.clone());
            }
            live
        }),
        _ => false,
    }
}

type Pipe = tokio::net::windows::named_pipe::NamedPipeClient;

/// Several Discords (stable, beta) each have a line of their own; the first one is taken.
fn pipe() -> Option<Pipe> {
    (0..10).find_map(|n| tokio::net::windows::named_pipe::ClientOptions::new().open(format!(r"\\.\pipe\discord-ipc-{n}")).ok())
}

enum Login {
    /// Has to be allowed again at the computer.
    Over,
    Offline(String),
}

/// Makes a login from the code Discord gave, or renews one.
async fn login(client: &str, secret: &str, grant: &[(&str, &str)]) -> Result<Value, Login> {
    let offline = |e: reqwest::Error| Login::Offline(e.without_url().to_string());
    let http = reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(20)).build().map_err(offline)?;
    let form: Vec<(&str, &str)> = [("client_id", client), ("client_secret", secret)].into_iter().chain(grant.iter().copied()).collect();
    let answer = http.post("https://discord.com/api/oauth2/token").form(&form).send().await.map_err(offline)?;
    let status = answer.status().as_u16();
    let said: Value = serde_json::from_str(&answer.text().await.map_err(offline)?).unwrap_or_default();
    match (status, said["access_token"].as_str(), said["refresh_token"].as_str()) {
        (200, Some(access), Some(refresh)) => Ok(json!({ "client": client, "secret": secret, "access": access, "refresh": refresh, "until": now() + said["expires_in"].as_u64().unwrap_or(3600) })),
        (400 | 401, ..) => Err(Login::Over),
        _ => Err(Login::Offline(format!("Discord: {status}"))),
    }
}

fn now() -> u64 {
    crate::utils::get_now_ms() as u64 / 1000
}

/// Stays with Discord while the page is in view.
async fn talk(chat: &Chat, turn: u64) {
    while chat.wanted(turn) {
        if let Ok(mut p) = PRESSED.lock() {
            p.clear();
        }
        let state = match session(chat, turn).await {
            Ok(()) => return,
            Err(state) => state,
        };
        chat.show(turn, json!({ "state": state }));
        // Nothing helps until it is allowed again at the computer.
        let pause = if state == "login" { 60 } else { 5 };
        let since = Instant::now();
        while since.elapsed() < Duration::from_secs(pause) && chat.wanted(turn) {
            tokio::time::sleep(Duration::from_millis(500)).await;
        }
    }
}

async fn session(chat: &Chat, turn: u64) -> Result<(), &'static str> {
    let mut has = saved("discord").ok_or("login")?;
    let text = |v: &Value, k: &str| v[k].as_str().unwrap_or("").to_string();
    let (client, secret) = (text(&has, "client"), text(&has, "secret"));
    // A line that closes with a reason isn't about the login: that is told when signing in.
    let mut line = discord::Line::open(pipe().ok_or("off")?, &client).await.map_err(|_| "off")?;
    let mut fresh = false;
    if has["until"].as_u64().unwrap_or(0) < now() + 86_400 {
        has = renew(chat, turn, &client, &secret, &has).await?;
        fresh = true;
    }
    match line.sign_in(&text(&has, "access")).await {
        Ok(_) => {}
        Err(discord::Failed::Refused(_)) if !fresh => {
            has = renew(chat, turn, &client, &secret, &has).await?;
            line.sign_in(&text(&has, "access")).await.map_err(|e| if matches!(e, discord::Failed::Gone) { "off" } else { "login" })?;
        }
        Err(discord::Failed::Refused(_)) => return Err("login"),
        Err(discord::Failed::Gone) => return Err("off"),
    }
    let show = |mut picture: Value| {
        picture["state"] = "ok".into();
        chat.show(turn, picture);
    };
    let pressed = || PRESSED.lock().map(|mut p| std::mem::take(&mut *p)).unwrap_or_default();
    discord::stay(&mut line, || chat.wanted(turn), pressed, show).await.map_err(|_| "off")
}

async fn renew(chat: &Chat, turn: u64, client: &str, secret: &str, has: &Value) -> Result<Value, &'static str> {
    let mut new = login(client, secret, &[("grant_type", "refresh_token"), ("refresh_token", has["refresh"].as_str().unwrap_or(""))]).await.map_err(|e| match e {
        Login::Over => "login",
        Login::Offline(_) => "offline",
    })?;
    new["name"] = has["name"].clone();
    // Removed at the computer meanwhile: it must not come back.
    if chat.turn.load(Ordering::SeqCst) != turn {
        return Err("off");
    }
    if let Err(e) = save("discord", &new) {
        crate::diagnostics::log(&format!("discord: could not save the login: {e}"));
    }
    Ok(new)
}

/// Looks once a minute while the page is in view.
async fn read(chat: &Chat, turn: u64) {
    while chat.wanted(turn) {
        let mut pause = 60;
        // Taken out while it asks: nothing waits for the network with the lock held.
        let kept = SLACK.lock().ok().and_then(|mut s| s.take());
        let opened = match kept {
            Some(s) => Ok(s),
            None => slack::Slack::open(saved("slack").as_ref().and_then(|s| s["token"].as_str()).unwrap_or("")).await,
        };
        let looked = match opened {
            Ok(mut s) => {
                let items = s.look(|| chat.wanted(turn)).await;
                let same = chat.turn.load(Ordering::SeqCst) == turn;
                if let (true, false, Ok(mut kept)) = (same, matches!(items, Err(slack::Failed::Token)), SLACK.lock()) {
                    if let (Ok(Some(_)), Ok(mut links)) = (&items, LINKS.lock()) {
                        *links = s.links.clone().into_iter().collect();
                    }
                    *kept = Some(s);
                }
                items
            }
            Err(e) => Err(e),
        };
        match looked {
            // The page was left meanwhile. Should it be back already, look again.
            Ok(None) => pause = 0,
            Ok(Some(items)) => chat.show(turn, json!({ "state": "ok", "items": items })),
            Err(slack::Failed::Token) => chat.show(turn, json!({ "state": "login" })),
            // The last list stays.
            Err(slack::Failed::Later(seconds)) => pause = seconds.clamp(30, 900),
            Err(slack::Failed::Other(why)) => {
                crate::diagnostics::log(&format!("slack: {why}"));
                chat.show(turn, json!({ "state": "offline" }));
                pause = 20;
            }
        }
        let since = Instant::now();
        while since.elapsed() < Duration::from_secs(pause) && chat.wanted(turn) {
            tokio::time::sleep(Duration::from_millis(500)).await;
        }
    }
}

/// Whose accounts are connected.
#[tauri::command]
pub fn chat_status() -> Value {
    let name = |id: &str| saved(id).map(|s| s["name"].as_str().unwrap_or("").to_string());
    json!({ "discord": name("discord"), "slack": name("slack") })
}

fn clean(text: &str) -> Result<&str, String> {
    let text = text.trim();
    if text.is_empty() || text.len() > 300 || !text.chars().all(|c| c.is_ascii_graphic()) {
        return Err("Alanlardan biri boş ya da içinde geçersiz bir karakter var".into());
    }
    Ok(text)
}

/// Tries what was pasted and keeps it only when it works.
#[tauri::command]
pub async fn chat_connect(id: String, client: String, secret: String) -> Result<(), String> {
    let secret = clean(&secret)?;
    let has = match id.as_str() {
        "discord" => allow(clean(&client)?, secret).await?,
        "slack" => {
            if !secret.starts_with("xoxp-") {
                return Err("Slack anahtarı xoxp- ile başlamalı (User OAuth Token)".into());
            }
            let slack = slack::Slack::open(secret).await.map_err(|e| match e {
                slack::Failed::Token => "Slack bu anahtarı kabul etmedi".to_string(),
                slack::Failed::Later(_) => "Slack şu anda çok meşgul, biraz sonra yeniden dene".into(),
                slack::Failed::Other(why) => format!("Slack'e ulaşılamadı: {why}"),
            })?;
            json!({ "token": secret, "name": slack.name })
        }
        _ => return Err("Bilinmeyen hizmet".into()),
    };
    save(&id, &has)?;
    changed(&id, true);
    Ok(())
}

fn changed(id: &str, on: bool) {
    if let Some(chat) = chat(id) {
        chat.change(on);
    }
    if let (true, Ok(mut slack)) = (id == "slack", SLACK.lock()) {
        *slack = None;
        if let Ok(mut links) = LINKS.lock() {
            links.clear();
        }
    }
}

async fn allow(client: &str, secret: &str) -> Result<Value, String> {
    if !client.chars().all(|c| c.is_ascii_digit()) {
        return Err("Client ID yalnız rakamlardan oluşur".into());
    }
    let closed = || "Discord kapandı ya da cevap vermedi. Yeniden dene".to_string();
    let pipe = pipe().ok_or("Discord'un masaüstü uygulaması açık değil. Aç, giriş yap ve yeniden dene")?;
    let mut line = discord::Line::open(pipe, client).await.map_err(|e| match e {
        discord::Failed::Refused(_) => "Discord bu Client ID'yi tanımadı".to_string(),
        discord::Failed::Gone => closed(),
    })?;
    let code = line.authorize(client).await.map_err(|e| match e {
        discord::Failed::Refused(why) if why.contains("redirect_uri") => "Discord uygulamasında yönlendirme adresi yok. OAuth2 sayfasında Redirects bölümüne http://127.0.0.1 ekle ve kaydet".to_string(),
        discord::Failed::Refused(_) => "Discord'da izin verilmedi. Yeniden dene ve açılan pencerede izin ver".into(),
        discord::Failed::Gone => closed(),
    })?;
    let mut has = login(client, secret, &[("grant_type", "authorization_code"), ("code", &code), ("redirect_uri", "http://127.0.0.1")]).await.map_err(|e| match e {
        Login::Over => "Discord, Client Secret'ı ya da yönlendirme adresini kabul etmedi. İlk yönlendirme adresi http://127.0.0.1 olmalı".to_string(),
        Login::Offline(why) => format!("Discord'a ulaşılamadı: {why}"),
    })?;
    has["name"] = line.sign_in(has["access"].as_str().unwrap_or("")).await.map_err(|_| closed())?.into();
    Ok(has)
}

#[tauri::command]
pub fn chat_forget(id: String) -> Result<(), String> {
    chat(&id).ok_or("Bilinmeyen hizmet")?;
    match entry(&id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => {}
        Err(e) => return Err(e.to_string()),
    }
    changed(&id, false);
    Ok(())
}
