use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::calendar_sync::CalEvent;

const FILE: &str = "local_calendar.json";
pub const CALENDAR_NAME: &str = "Portik";
const CALENDAR_COLOR: &str = "#f5a524";

static LOCK: Mutex<()> = Mutex::new(());
static COUNTER: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalEvent {
    #[serde(default)]
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub location: Option<String>,
    #[serde(default)]
    pub all_day: bool,
    pub start: i64,
    pub end: i64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Todo {
    #[serde(default)]
    pub id: String,
    pub text: String,
    #[serde(default)]
    pub done: bool,
    #[serde(default)]
    pub due: Option<i64>,
    #[serde(default)]
    pub created_at: i64,
    /// Minutes after midnight the alert rings; in the morning when not set.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time: Option<u16>,
    /// One of reminders::REPEATS.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repeat: Option<String>,
    /// The day a repeating task was made for.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub first: Option<i64>,
}

#[derive(Default, Serialize, Deserialize)]
struct Store {
    #[serde(default)]
    events: Vec<LocalEvent>,
    #[serde(default)]
    todos: Vec<Todo>,
}

fn path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|p| p.join(FILE))
}

fn read(app: &AppHandle) -> Store {
    read_for_edit(app).unwrap_or_default()
}

/// What an edit starts from: an error here stops the write that would wipe the file.
fn read_for_edit(app: &AppHandle) -> Result<Store, String> {
    crate::usage::read_checked(&path(app).ok_or("No config folder")?)
}

fn write(app: &AppHandle, store: &Store) -> Result<(), String> {
    let p = path(app).ok_or("No config folder")?;
    if let Some(parent) = p.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let json = serde_json::to_string(store).map_err(|e| e.to_string())?;
    let tmp = p.with_extension("json.tmp");
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

fn new_id() -> String {
    format!("{:x}{:x}", crate::utils::get_now_ms(), COUNTER.fetch_add(1, Ordering::Relaxed))
}

pub fn calendar_info() -> crate::calendar_sync::CalInfo {
    crate::calendar_sync::CalInfo::new(CALENDAR_NAME.to_string(), Some(CALENDAR_COLOR.to_string()))
}

pub fn cal_events(app: &AppHandle) -> Vec<CalEvent> {
    read(app)
        .events
        .into_iter()
        .map(|e| CalEvent {
            link: crate::reminders::meeting_link(e.location.as_deref()),
            uid: format!("local:{}", e.id),
            calendar: CALENDAR_NAME.to_string(),
            color: Some(CALENDAR_COLOR.to_string()),
            title: e.title,
            location: e.location,
            all_day: e.all_day,
            start: e.start,
            end: e.end,
            href: None,
            repeats: None,
            guests: false,
        })
        .collect()
}

#[tauri::command]
pub fn local_event_save(app: AppHandle, event: LocalEvent) -> Result<(), String> {
    let title = event.title.trim().to_string();
    if title.is_empty() {
        return Err("The event needs a title.".to_string());
    }
    if event.end < event.start {
        return Err("The event ends before it starts.".to_string());
    }
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut store = read_for_edit(&app)?;
    let location = event.location.map(|l| l.trim().to_string()).filter(|l| !l.is_empty());
    let saved = LocalEvent { title, location, ..event };
    match store.events.iter_mut().find(|e| !saved.id.is_empty() && e.id == saved.id) {
        Some(existing) => *existing = saved,
        None => store.events.push(LocalEvent { id: new_id(), ..saved }),
    }
    write(&app, &store)?;
    crate::calendar_sync::emit_state(&app);
    Ok(())
}

#[tauri::command]
pub fn local_event_delete(app: AppHandle, id: String) -> Result<(), String> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut store = read_for_edit(&app)?;
    store.events.retain(|e| e.id != id);
    write(&app, &store)?;
    crate::calendar_sync::emit_state(&app);
    Ok(())
}

fn next_due(todo: &Todo, today: chrono::NaiveDate) -> Option<i64> {
    let repeat = todo.repeat.as_deref()?;
    let due = crate::reminders::date_of(todo.due?)?;
    let first = todo.first.and_then(crate::reminders::date_of).unwrap_or(due);
    let next = crate::reminders::next_on_or_after(first, repeat, due.max(today).succ_opt()?)?;
    crate::reminders::at_time(next, 0)
}

#[tauri::command]
pub fn todo_list(app: AppHandle) -> Vec<Todo> {
    read(&app).todos
}

fn save_todos(app: &AppHandle, store: &Store) -> Result<Vec<Todo>, String> {
    write(app, store)?;
    let _ = app.emit("todos-updated", &store.todos);
    crate::reminders::changed();
    Ok(store.todos.clone())
}

#[tauri::command]
pub fn todo_add(app: AppHandle, text: String, due: Option<i64>, time: Option<u16>, repeat: Option<String>) -> Result<Vec<Todo>, String> {
    let text = text.trim().to_string();
    if text.is_empty() {
        return Err("The task needs some text.".to_string());
    }
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut store = read_for_edit(&app)?;
    // A time and a repeat only mean something on a day.
    let time = time.filter(|m| due.is_some() && *m < 24 * 60);
    let repeat = repeat.filter(|r| due.is_some() && crate::reminders::REPEATS.contains(&r.as_str()));
    let mut todo = Todo { id: new_id(), text, done: false, due, created_at: crate::utils::get_now_ms(), time, repeat, first: None };
    if let (Some(rule), Some(day)) = (&todo.repeat, due.and_then(crate::reminders::date_of)) {
        todo.first = due;
        // "Weekdays" chosen on a Saturday starts on Monday.
        todo.due = crate::reminders::next_on_or_after(day, rule, day).and_then(|d| crate::reminders::at_time(d, 0)).or(due);
    }
    store.todos.push(todo);
    save_todos(&app, &store)
}

#[tauri::command]
pub fn todo_set_done(app: AppHandle, id: String, done: bool) -> Result<Vec<Todo>, String> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut store = read_for_edit(&app)?;
    if let Some(t) = store.todos.iter_mut().find(|t| t.id == id) {
        // Ticking a repeating task moves it to its next day.
        match done.then(|| next_due(t, chrono::Local::now().date_naive())).flatten() {
            Some(next) => t.due = Some(next),
            None => t.done = done,
        }
    }
    save_todos(&app, &store)
}

#[tauri::command]
pub fn todo_delete(app: AppHandle, id: String) -> Result<Vec<Todo>, String> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut store = read_for_edit(&app)?;
    store.todos.retain(|t| t.id != id);
    save_todos(&app, &store)
}

#[tauri::command]
pub fn todo_clear_done(app: AppHandle) -> Result<Vec<Todo>, String> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut store = read_for_edit(&app)?;
    store.todos.retain(|t| !t.done);
    save_todos(&app, &store)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_ticked_repeating_task_moves_past_today() {
        let day = |d| chrono::NaiveDate::from_ymd_opt(2027, 3, d).unwrap();
        let ms = |d| crate::reminders::at_time(day(d), 0);
        let mut todo = Todo { id: "1".into(), text: "Pills".into(), done: false, due: ms(1), created_at: 0, time: None, repeat: Some("daily".into()), first: ms(1) };
        assert_eq!(next_due(&todo, day(5)), ms(6));
        todo.due = ms(9);
        assert_eq!(next_due(&todo, day(5)), ms(10));
        todo.repeat = None;
        assert_eq!(next_due(&todo, day(5)), None);
    }
}
