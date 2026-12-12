//! Timers and reminders set from the quick search. Kept in `timers.json` so a restart does not lose them; a thread
//! runs only while one is waiting.
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Clone, serde::Serialize, serde::Deserialize)]
pub struct Timer {
    id: u64,
    /// When it goes off, milliseconds since 1970.
    at: u64,
    label: String,
}

static TIMERS: Mutex<Vec<Timer>> = Mutex::new(Vec::new());
static RUNNING: Mutex<bool> = Mutex::new(false);

fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn list() -> std::sync::MutexGuard<'static, Vec<Timer>> {
    TIMERS.lock().unwrap_or_else(|e| e.into_inner())
}

/// Saves the list, tells the notch, and makes sure someone is watching the clock.
fn changed(app: &AppHandle) {
    let timers = list().clone();
    if let Ok(dir) = app.path().app_data_dir() {
        let _ = std::fs::write(dir.join("timers.json"), serde_json::to_vec(&timers).unwrap_or_default());
    }
    let _ = app.emit("timers", &timers);
    let mut running = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
    if !*running && !timers.is_empty() {
        *running = true;
        let app = app.clone();
        std::thread::spawn(move || watch(app));
    }
}

/// Takes out the timers that are due.
fn due(timers: &mut Vec<Timer>, at: u64) -> Vec<Timer> {
    let (done, left): (Vec<_>, Vec<_>) = std::mem::take(timers).into_iter().partition(|t| t.at <= at);
    *timers = left;
    done
}

fn watch(app: AppHandle) {
    loop {
        let done = due(&mut list(), now());
        for t in &done {
            let _ = app.emit("notification-toast", serde_json::json!({ "app": "Zamanlayıcı", "title": if t.label.is_empty() { "Süre doldu" } else { &t.label }, "body": "Süre doldu", "icon": null, "aumid": "" }));
            #[cfg(windows)]
            for _ in 0..3 {
                unsafe {
                    let _ = windows::Win32::System::Diagnostics::Debug::MessageBeep(windows::Win32::UI::WindowsAndMessaging::MB_ICONASTERISK);
                }
                std::thread::sleep(Duration::from_millis(450));
            }
        }
        if !done.is_empty() {
            changed(&app);
        }
        // The wall clock is checked every second, so a computer that slept still rings on time.
        let mut running = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
        if list().is_empty() {
            *running = false;
            return;
        }
        drop(running);
        std::thread::sleep(Duration::from_secs(1));
    }
}

/// Brings back the timers of the last run; ones that fell due while closed ring at once.
pub fn start(app: &AppHandle) {
    let saved = app.path().app_data_dir().ok().and_then(|d| std::fs::read(d.join("timers.json")).ok()).and_then(|b| serde_json::from_slice::<Vec<Timer>>(&b).ok());
    if let Some(saved) = saved {
        *list() = saved;
        changed(app);
    }
}

#[tauri::command]
pub fn timer_add(app: AppHandle, at: u64, label: String) {
    let id = now();
    list().push(Timer { id, at, label: label.chars().take(80).collect() });
    list().sort_by_key(|t| t.at);
    changed(&app);
}

#[tauri::command]
pub fn timer_cancel(app: AppHandle, id: u64) {
    list().retain(|t| t.id != id);
    changed(&app);
}

#[tauri::command]
pub fn timer_list() -> Vec<Timer> {
    list().clone()
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_due_timers_are_taken() {
        let t = |id, at| super::Timer { id, at, label: String::new() };
        let mut timers = vec![t(1, 100), t(2, 300)];
        let done = super::due(&mut timers, 200);
        assert_eq!((done.len(), done[0].id, timers.len(), timers[0].id), (1, 1, 1, 2));
    }
}
