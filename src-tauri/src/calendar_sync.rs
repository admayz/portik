use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

const CACHE_FILE: &str = "calendar_cache.json";
const DEFAULT_INTERVAL_MIN: i64 = 15;
const MIN_INTERVAL_MIN: i64 = 5;
pub const ACCOUNT_KEY: &str = "account";
pub const LOOKBACK_DAYS: i64 = 35;
pub const LOOKAHEAD_DAYS: i64 = 95;

static SYNCING: AtomicBool = AtomicBool::new(false);
/// Held while the cache file is read, changed and written back.
static STORE: std::sync::Mutex<()> = std::sync::Mutex::new(());
/// Counts the changes sent to a server, so a sync that began before one doesn't bring the old events back.
static WRITES: AtomicI64 = AtomicI64::new(0);
static LAST_ATTEMPT_MS: AtomicI64 = AtomicI64::new(0);

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalEvent {
    pub uid: String,
    pub calendar: String,
    pub color: Option<String>,
    pub title: String,
    pub location: Option<String>,
    pub all_day: bool,
    pub start: i64,
    pub end: i64,
    /// The online meeting to join, if the event names one.
    #[serde(default)]
    pub link: Option<String>,
    /// Where the event is kept on the server, when it can be changed from here.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub href: Option<String>,
    /// For one day of a repeating event: when that day's event was first meant to start.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repeats: Option<i64>,
    /// Others are invited, and the server may tell them about a change.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub guests: bool,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalInfo {
    pub name: String,
    pub color: Option<String>,
    /// The calendar's address, when events can be added to it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    /// The account it belongs to.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub account: Option<String>,
}

impl CalInfo {
    pub fn new(name: String, color: Option<String>) -> Self {
        CalInfo { name, color, url: None, account: None }
    }
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceData {
    pub synced_at: Option<i64>,
    pub error: Option<String>,
    #[serde(default)]
    pub calendars: Vec<CalInfo>,
    #[serde(default)]
    pub events: Vec<CalEvent>,
}

#[derive(Default, Serialize, Deserialize)]
pub struct Store {
    #[serde(default)]
    pub sources: HashMap<String, SourceData>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountView {
    pub id: String,
    pub host: String,
    pub username: String,
    pub names: Vec<CalInfo>,
    pub calendars: usize,
    pub events: usize,
    pub synced_at: Option<i64>,
    pub error: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkView {
    pub id: String,
    pub name: String,
    pub provider: String,
    pub events: usize,
    pub synced_at: Option<i64>,
    pub error: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarState {
    pub connected: bool,
    pub synced_at: Option<i64>,
    pub accounts: Vec<AccountView>,
    pub links: Vec<LinkView>,
    pub calendars: Vec<CalInfo>,
    pub events: Vec<CalEvent>,
}

pub fn now_ms() -> i64 {
    crate::utils::get_now_ms()
}

pub fn link_key(id: &str) -> String {
    format!("ics:{}", id)
}

fn cache_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|p| p.join(CACHE_FILE))
}

pub fn read_store(app: &AppHandle) -> Store {
    cache_path(app)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

/// The store, not while a sync is writing it.
pub fn settled_store(app: &AppHandle) -> Store {
    let _one = STORE.lock().unwrap_or_else(|e| e.into_inner());
    read_store(app)
}

fn write_store(app: &AppHandle, store: &Store) {
    let Some(path) = cache_path(app) else { return };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(store) {
        let _ = std::fs::write(path, json);
    }
}

fn interval_minutes(app: &AppHandle) -> i64 {
    crate::utils::get_setting_str(app, "portik-caldav-interval")
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(DEFAULT_INTERVAL_MIN)
        .max(MIN_INTERVAL_MIN)
}

fn state_from(app: &AppHandle, store: &Store) -> CalendarState {
    let mut events: Vec<CalEvent> = Vec::new();
    let mut calendars: Vec<CalInfo> = Vec::new();
    let mut latest: Option<i64> = None;
    let mut note = |synced: Option<i64>| latest = latest.max(synced);

    let accounts = crate::caldav::list_accounts(app)
        .into_iter()
        .map(|account| {
            let data = store.sources.get(&account.id).cloned().unwrap_or_default();
            events.extend(data.events.iter().cloned());
            calendars.extend(data.calendars.iter().map(|c| CalInfo { account: Some(account.id.clone()), ..c.clone() }));
            note(data.synced_at);
            AccountView {
                host: account.host(),
                id: account.id,
                username: account.username,
                names: data.calendars.clone(),
                calendars: data.calendars.len(),
                events: data.events.len(),
                synced_at: data.synced_at,
                error: data.error,
            }
        })
        .collect::<Vec<_>>();

    let links = crate::ics::list_links(app)
        .into_iter()
        .map(|meta| {
            let data = store.sources.get(&link_key(&meta.id)).cloned().unwrap_or_default();
            events.extend(data.events.iter().cloned());
            calendars.push(CalInfo::new(meta.name.clone(), Some(crate::ics::color_for(&meta.id))));
            note(data.synced_at);
            LinkView {
                id: meta.id,
                name: meta.name,
                provider: meta.provider,
                events: data.events.len(),
                synced_at: data.synced_at,
                error: data.error,
            }
        })
        .collect::<Vec<_>>();

    let local = crate::local_calendar::cal_events(app);
    let has_local = !local.is_empty();
    if has_local {
        events.extend(local);
        calendars.push(crate::local_calendar::calendar_info());
    }

    events.sort_by_key(|e| e.start);
    CalendarState {
        connected: !accounts.is_empty() || !links.is_empty() || has_local,
        synced_at: latest,
        accounts,
        links,
        calendars,
        events,
    }
}

pub fn current_state(app: &AppHandle) -> CalendarState {
    state_from(app, &read_store(app))
}

pub fn emit_state(app: &AppHandle) -> CalendarState {
    crate::reminders::changed();
    let state = current_state(app);
    let _ = app.emit("caldav-updated", &state);
    state
}

pub fn put_source(app: &AppHandle, key: &str, data: SourceData) {
    let _one = STORE.lock().unwrap_or_else(|e| e.into_inner());
    let mut store = read_store(app);
    store.sources.insert(key.to_string(), data);
    write_store(app, &store);
}

pub fn note_write() {
    WRITES.fetch_add(1, Ordering::SeqCst);
}

/// Puts one calendar's fresh events in place of its old ones.
pub fn put_calendar(app: &AppHandle, account: &str, url: &str, events: Vec<CalEvent>) {
    let _one = STORE.lock().unwrap_or_else(|e| e.into_inner());
    let mut store = read_store(app);
    let Some(source) = store.sources.get_mut(account) else { return };
    source.events.retain(|e| !e.href.as_deref().is_some_and(|h| h.starts_with(url)));
    source.events.extend(events);
    source.events.sort_by_key(|e| e.start);
    write_store(app, &store);
}

pub fn drop_source(app: &AppHandle, key: &str) {
    let _one = STORE.lock().unwrap_or_else(|e| e.into_inner());
    let mut store = read_store(app);
    if store.sources.remove(key).is_some() {
        write_store(app, &store);
    }
    crate::reminders::changed();
}

fn record(store: &mut Store, key: String, result: Result<(Vec<CalInfo>, Vec<CalEvent>), String>) {
    let entry = store.sources.entry(key).or_default();
    match result {
        Ok((calendars, events)) => {
            entry.calendars = calendars;
            entry.events = events;
            entry.synced_at = Some(now_ms());
            entry.error = None;
        }
        Err(e) => entry.error = Some(e),
    }
}

async fn sync(app: &AppHandle, background: bool) -> Result<CalendarState, String> {
    let accounts = crate::caldav::list_accounts(app);
    let links = crate::ics::list_links(app);
    if accounts.is_empty() && links.is_empty() {
        return Err("Connect a calendar account or add a calendar link first.".to_string());
    }
    if SYNCING.swap(true, Ordering::SeqCst) {
        return Err("A sync is already running.".to_string());
    }
    LAST_ATTEMPT_MS.store(now_ms(), Ordering::Relaxed);

    let before = read_store(app);
    let mut results = Vec::new();
    let mut written = Vec::new();

    for account in &accounts {
        let Some(creds) = crate::caldav::stored_credentials(account) else { continue };
        let auth_failed = before
            .sources
            .get(&account.id)
            .and_then(|s| s.error.as_deref())
            == Some(crate::caldav::AUTH_ERROR);
        if !(background && auth_failed) {
            let writes = WRITES.load(Ordering::SeqCst);
            let result = crate::caldav::fetch_all(&creds).await;
            written.push((account.id.clone(), writes));
            results.push((account.id.clone(), result));
        }
    }

    for link in &links {
        let result = crate::ics::fetch_link(app, link).await.map(|events| (Vec::new(), events));
        results.push((link_key(&link.id), result));
    }

    // Calendars may have been added or removed during the downloads, so start from what is saved now. The lists are read
    // after the store: a new calendar's list entry is written before its events.
    let one = STORE.lock().unwrap_or_else(|e| e.into_inner());
    let mut store = read_store(app);
    let wanted: Vec<String> = crate::caldav::list_accounts(app)
        .into_iter()
        .map(|a| a.id)
        .chain(crate::ics::list_links(app).iter().map(|l| link_key(&l.id)))
        .collect();
    let writes = WRITES.load(Ordering::SeqCst);
    for (key, result) in results {
        if written.iter().any(|(id, before)| *id == key && *before != writes) {
            continue;
        }
        record(&mut store, key, result);
    }
    store.sources.retain(|key, _| wanted.contains(key));
    write_store(app, &store);
    drop(one);

    SYNCING.store(false, Ordering::SeqCst);
    crate::reminders::changed();
    let state = state_from(app, &store);
    let _ = app.emit("caldav-updated", &state);
    Ok(state)
}

/// True when no source reported an error on the last sync.
fn last_sync_clean(app: &AppHandle) -> bool {
    read_store(app).sources.values().all(|s| s.error.is_none())
}

pub fn start_background_sync(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        // After a restart or crash, sync right away instead of waiting out the interval.
        // The network may not be back yet, so retry a few times until a sync comes through clean.
        if crate::state::RELAUNCHED.load(Ordering::Relaxed) {
            tokio::time::sleep(Duration::from_secs(5)).await;
            for _ in 0..6 {
                let has_source = !crate::caldav::list_accounts(&app).is_empty() || !crate::ics::list_links(&app).is_empty();
                if !has_source {
                    break;
                }
                let _ = sync(&app, true).await;
                if last_sync_clean(&app) {
                    break;
                }
                tokio::time::sleep(Duration::from_secs(30)).await;
            }
        }
        tokio::time::sleep(Duration::from_secs(20)).await;
        loop {
            let has_source = !crate::caldav::list_accounts(&app).is_empty() || !crate::ics::list_links(&app).is_empty();
            if has_source {
                let store = read_store(&app);
                let last = store
                    .sources
                    .values()
                    .filter_map(|s| s.synced_at)
                    .max()
                    .unwrap_or(0)
                    .max(LAST_ATTEMPT_MS.load(Ordering::Relaxed));
                if now_ms() - last >= interval_minutes(&app) * 60_000 {
                    let _ = sync(&app, true).await;
                }
            }
            tokio::time::sleep(Duration::from_secs(60)).await;
        }
    });
}

#[tauri::command]
pub async fn caldav_sync_now(app: AppHandle) -> Result<CalendarState, String> {
    sync(&app, false).await
}

#[tauri::command]
pub fn caldav_get_cache(app: AppHandle) -> CalendarState {
    current_state(&app)
}
