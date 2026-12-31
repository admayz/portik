//! Alerts for calendar events and dated tasks. One thread holds the coming alerts in memory, rebuilds them only when
//! the calendar, the tasks, the setting or the date changes, and otherwise just compares their times with the clock.
use std::collections::HashMap;
use std::sync::{Condvar, Mutex};
use std::time::Duration;

use chrono::{Datelike, Days, Local, Months, NaiveDate, TimeZone, Weekday};
use tauri::{AppHandle, Emitter, Manager};

use crate::calendar_sync::CalEvent;
use crate::local_calendar::Todo;

const SETTING: &str = "portik-event-alerts";
const FILE: &str = "reminded.json";
const MINUTE: i64 = 60_000;
/// How long after its start an event is still worth telling about, for a computer that was asleep or closed.
const LATE: i64 = 5 * MINUTE;
/// When tasks without a time, and all-day events, ring: minutes after midnight.
const MORNING: u16 = 9 * 60;
const KEEP: i64 = 3 * 24 * 60 * MINUTE;

static DIRTY: Mutex<bool> = Mutex::new(true);
static WAKE: Condvar = Condvar::new();

#[derive(Debug)]
struct Alert {
    key: String,
    at: i64,
    until: i64,
    title: String,
    body: String,
    link: Option<String>,
    task: bool,
}

/// Something the alerts are built from has changed.
pub fn changed() {
    *DIRTY.lock().unwrap_or_else(|e| e.into_inner()) = true;
    WAKE.notify_all();
}

#[tauri::command]
pub fn reminders_changed() {
    changed();
}

// ----- Meeting links -----

fn is_meeting(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else { return false };
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    let host = host.to_ascii_lowercase();
    if host.contains('@') || path.is_empty() {
        return false;
    }
    let on = |domain: &str| host == domain || host.ends_with(&format!(".{domain}"));
    let under = |starts: &[&str]| starts.iter().any(|s| path.starts_with(s));
    if on("zoom.us") || on("zoomgov.com") {
        under(&["j/", "my/", "w/", "s/", "wc/"])
    } else if host == "teams.microsoft.com" {
        under(&["l/meetup-join/", "meet/"])
    } else if host == "teams.live.com" {
        under(&["meet/"])
    } else if host == "app.slack.com" {
        under(&["huddle/"])
    } else {
        ["meet.google.com", "meet.jit.si", "discord.gg", "meet.goto.com", "gotomeet.me", "whereby.com", "chime.aws"].contains(&host.as_str()) || on("webex.com") || on("whereby.com")
    }
}

/// The first online meeting address written in any of the texts (an event's link, place or description).
pub fn meeting_link<'a>(texts: impl IntoIterator<Item = &'a str>) -> Option<String> {
    texts.into_iter().find_map(|text| {
        text.split(|c: char| c.is_whitespace() || "<>\"'()[]".contains(c))
            .filter_map(|word| word.find("https://").map(|at| &word[at..]))
            .map(|url| url.trim_end_matches(['.', ',', ';']).replace("&amp;", "&"))
            .find(|url| is_meeting(url))
    })
}

// ----- Days -----

pub fn date_of(ms: i64) -> Option<NaiveDate> {
    Local.timestamp_millis_opt(ms).single().map(|d| d.date_naive())
}

/// The clock time on a day, in the computer's time zone. An hour the clocks skip rings an hour later.
pub fn at_time(date: NaiveDate, minutes: u16) -> Option<i64> {
    let time = date.and_hms_opt(u32::from(minutes) / 60, u32::from(minutes) % 60, 0)?;
    Local
        .from_local_datetime(&time)
        .earliest()
        .or_else(|| Local.from_local_datetime(&(time + chrono::Duration::hours(1))).earliest())
        .map(|d| d.timestamp_millis())
}

pub const REPEATS: [&str; 5] = ["daily", "weekdays", "weekly", "monthly", "yearly"];

/// The first day of a repeating task on or after `day`. `first` is the day it was made for, so that a task on the
/// 31st comes back to the 31st after a shorter month.
pub fn next_on_or_after(first: NaiveDate, repeat: &str, day: NaiveDate) -> Option<NaiveDate> {
    let day = day.max(first);
    match repeat {
        "daily" => Some(day),
        "weekdays" => (0..3).filter_map(|n| day.checked_add_days(Days::new(n))).find(|d| !matches!(d.weekday(), Weekday::Sat | Weekday::Sun)),
        "weekly" => {
            let off = (day - first).num_days() % 7;
            day.checked_add_days(Days::new(((7 - off) % 7) as u64))
        }
        "monthly" | "yearly" => {
            let step = if repeat == "monthly" { 1 } else { 12 };
            let months = (day.year() - first.year()) * 12 + day.month() as i32 - first.month() as i32;
            let mut n = (months / step).max(0) as u32;
            loop {
                let date = first.checked_add_months(Months::new(n * step as u32))?;
                if date >= day {
                    return Some(date);
                }
                n += 1;
            }
        }
        _ => None,
    }
}

// ----- What rings when -----

/// `clock` writes a time of day for the card, `all_day` is the words for an event without one.
fn event_alerts(events: &[CalEvent], lead: i64, clock: &dyn Fn(i64) -> String, all_day: &str) -> Vec<Alert> {
    let mut seen = std::collections::HashSet::new();
    events
        .iter()
        .filter_map(|e| {
            // The same meeting often sits in two connected calendars.
            let key = format!("e|{}|{}", e.start, e.title);
            if !seen.insert(key.clone()) {
                return None;
            }
            let (at, until, when) = if e.all_day {
                let day = date_of(e.start)?;
                (at_time(day, MORNING)?, at_time(day.succ_opt()?, 0)?, all_day.to_string())
            } else {
                (e.start - lead, e.start + LATE, clock(e.start))
            };
            let place = e.location.as_deref().map(str::trim).filter(|l| !l.is_empty() && !l.contains("://"));
            let body = match place {
                Some(place) => format!("{when} · {place}"),
                None => when,
            };
            Some(Alert { key, at, until, title: e.title.clone(), body, link: e.link.clone(), task: false })
        })
        .collect()
}

fn task_alerts(todos: &[Todo], today: NaiveDate) -> Vec<Alert> {
    todos
        .iter()
        .filter(|t| !t.done)
        .filter_map(|t| {
            let due = date_of(t.due?)?;
            let day = match &t.repeat {
                Some(repeat) => next_on_or_after(t.first.and_then(date_of).unwrap_or(due), repeat, due.max(today))?,
                None => due,
            };
            let minutes = t.time.unwrap_or(MORNING);
            let at = at_time(day, minutes)?;
            Some(Alert {
                key: format!("t|{}|{}|{}", t.id, day, minutes),
                at,
                until: at_time(day.succ_opt()?, 0)?,
                title: t.text.clone(),
                body: format!("{:02}:{:02}", minutes / 60, minutes % 60),
                link: meeting_link([t.text.as_str()]),
                task: true,
            })
        })
        .collect()
}

fn is_due(alert: &Alert, now: i64, fired: &HashMap<String, i64>) -> bool {
    alert.at <= now && now < alert.until && !fired.contains_key(&alert.key)
}

// ----- The thread -----

fn lead(app: &AppHandle) -> Option<i64> {
    match crate::utils::get_setting_str(app, SETTING).as_deref() {
        Some("off") => None,
        value => Some(value.and_then(|v| v.parse::<i64>().ok()).unwrap_or(10).clamp(0, 24 * 60) * MINUTE),
    }
}

fn clock_writer(app: &AppHandle) -> impl Fn(i64) -> String {
    let day = match crate::utils::get_setting_str(app, "portik-time-format-24h").as_deref() {
        Some(set) => set == "true",
        None => crate::i18n::system_uses_24h().unwrap_or(true),
    };
    move |ms| Local.timestamp_millis_opt(ms).single().map(|d| d.format(if day { "%H:%M" } else { "%-I:%M %p" }).to_string()).unwrap_or_default()
}

fn build(app: &AppHandle) -> Vec<Alert> {
    let Some(lead) = lead(app) else { return Vec::new() };
    let events = crate::calendar_sync::current_state(app).events;
    let clock = clock_writer(app);
    let mut alerts = event_alerts(&events, lead, &clock, &crate::i18n::tr(app, "calendar.allDay"));
    let mut tasks = task_alerts(&crate::local_calendar::todo_list(app.clone()), Local::now().date_naive());
    for t in &mut tasks {
        t.body = clock(t.at);
    }
    alerts.append(&mut tasks);
    // What is long over is not looked at again.
    let now = crate::utils::get_now_ms();
    alerts.retain(|a| a.until > now);
    alerts
}

pub(crate) fn show(app: &AppHandle, kind: &str, title: &str, body: &str, link: Option<&str>) {
    let _ = app.emit(
        "notification-toast",
        serde_json::json!({ "app": crate::i18n::tr(app, kind), "title": title, "body": body, "icon": null, "aumid": "", "reminder": true, "url": link, "join": link.is_some() }),
    );
}

fn ring(app: &AppHandle, due: &[&Alert]) {
    // Events first: the notch shows the cards one after another, and a meeting should not wait.
    for a in due.iter().filter(|a| !a.task) {
        show(app, "alerts.events", &a.title, &a.body, a.link.as_deref());
    }
    let tasks: Vec<&&Alert> = due.iter().filter(|a| a.task).collect();
    // Several tasks at the same moment share one card.
    if let [one] = tasks[..] {
        show(app, "tasks.title", &one.title, &one.body, one.link.as_deref());
    } else if !tasks.is_empty() {
        let title = crate::i18n::tr(app, "alerts.taskCount").replace("{n}", &tasks.len().to_string());
        let body = tasks.iter().map(|a| a.title.as_str()).collect::<Vec<_>>().join(", ");
        show(app, "tasks.title", &title, &body, None);
    }
    beep();
}

pub(crate) fn beep() {
    #[cfg(windows)]
    unsafe {
        let _ = windows::Win32::System::Diagnostics::Debug::MessageBeep(windows::Win32::UI::WindowsAndMessaging::MB_ICONASTERISK);
    }
}

fn watch(app: AppHandle) {
    // The notch has to be there to show a card.
    std::thread::sleep(Duration::from_secs(20));
    let file = app.path().app_data_dir().ok().map(|d| d.join(FILE));
    let mut fired: HashMap<String, i64> = file.as_ref().and_then(|p| std::fs::read(p).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    let mut alerts = Vec::new();
    let mut built = None;
    let mut breaks = crate::breaks::Breaks::default();
    loop {
        let today = Local::now().date_naive();
        let dirty = std::mem::take(&mut *DIRTY.lock().unwrap_or_else(|e| e.into_inner()));
        if dirty || built != Some(today) {
            alerts = build(&app);
            built = Some(today);
        }
        let now = crate::utils::get_now_ms();
        let due: Vec<&Alert> = alerts.iter().filter(|a| is_due(a, now, &fired)).collect();
        if !due.is_empty() {
            ring(&app, &due);
            fired.extend(due.iter().map(|a| (a.key.clone(), a.at)));
            fired.retain(|_, at| *at > now - KEEP);
            if let (Some(path), Ok(json)) = (&file, serde_json::to_string(&fired)) {
                // A half written file only means an alert may ring once more.
                let _ = std::fs::write(path, json);
            }
        }
        breaks.tick(&app, now);
        // The wall clock is compared again each time, so a computer that slept still rings.
        let guard = DIRTY.lock().unwrap_or_else(|e| e.into_inner());
        if !*guard {
            drop(WAKE.wait_timeout(guard, Duration::from_secs(10)));
        }
    }
}

pub fn start(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || watch(app));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn day(y: i32, m: u32, d: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, d).unwrap()
    }

    #[test]
    fn finds_meeting_links_only() {
        let link = |text| meeting_link([text]);
        assert_eq!(link("Katıl: https://meet.google.com/abc-defg-hij.").as_deref(), Some("https://meet.google.com/abc-defg-hij"));
        assert_eq!(link("<a href=\"https://us02web.zoom.us/j/123?pwd=a&amp;x=1\">Zoom</a>").as_deref(), Some("https://us02web.zoom.us/j/123?pwd=a&x=1"));
        assert_eq!(link("Numbers https://zoom.us/u/abc then <https://teams.microsoft.com/l/meetup-join/19%3a>").as_deref(), Some("https://teams.microsoft.com/l/meetup-join/19%3a"));
        for no in ["https://example.com/meet", "http://meet.google.com/abc", "https://evilzoom.us/j/1", "https://zoom.us.evil.com/j/1", "https://zoom.us@evil.com/j/1", "https://meet.google.com/", "Room 4"] {
            assert_eq!(link(no), None, "{no}");
        }
    }

    #[test]
    fn repeats_keep_their_day() {
        let next = |first, repeat, from| next_on_or_after(first, repeat, from).unwrap();
        assert_eq!(next(day(2027, 1, 1), "daily", day(2027, 1, 5)), day(2027, 1, 5));
        assert_eq!(next(day(2027, 1, 1), "daily", day(2026, 12, 1)), day(2027, 1, 1));
        assert_eq!(next(day(2027, 1, 1), "weekdays", day(2027, 1, 2)), day(2027, 1, 4));
        assert_eq!(next(day(2027, 1, 1), "weekly", day(2027, 1, 2)), day(2027, 1, 8));
        assert_eq!(next(day(2027, 1, 31), "monthly", day(2027, 2, 1)), day(2027, 2, 28));
        assert_eq!(next(day(2027, 1, 31), "monthly", day(2027, 3, 1)), day(2027, 3, 31));
        assert_eq!(next(day(2028, 2, 29), "yearly", day(2029, 1, 1)), day(2029, 2, 28));
        assert_eq!(next_on_or_after(day(2027, 1, 1), "hourly", day(2027, 1, 1)), None);
    }

    fn event(start: i64, all_day: bool) -> CalEvent {
        CalEvent { uid: "u".into(), calendar: "c".into(), color: None, title: "Standup".into(), location: Some("Room 4".into()), all_day, start, end: start + 30 * MINUTE, link: None, href: None, repeats: None, guests: false }
    }

    #[test]
    fn events_ring_before_their_start_once() {
        let start = at_time(day(2027, 3, 1), 14 * 60).unwrap();
        let alerts = event_alerts(&[event(start, false), event(start, false)], 10 * MINUTE, &|_| "14:00".into(), "All day");
        assert_eq!(alerts.len(), 1);
        let a = &alerts[0];
        assert_eq!(a.body, "14:00 · Room 4");
        let mut fired = HashMap::new();
        assert!(!is_due(a, start - 11 * MINUTE, &fired));
        assert!(is_due(a, start - 10 * MINUTE, &fired));
        assert!(!is_due(a, start + 6 * MINUTE, &fired));
        fired.insert(a.key.clone(), a.at);
        assert!(!is_due(a, start - 10 * MINUTE, &fired));
    }

    #[test]
    fn all_day_events_ring_in_the_morning() {
        let midnight = at_time(day(2027, 3, 1), 0).unwrap();
        let alerts = event_alerts(&[event(midnight, true)], 10 * MINUTE, &|_| String::new(), "All day");
        assert_eq!(alerts[0].at, at_time(day(2027, 3, 1), MORNING).unwrap());
    }

    #[test]
    fn a_repeating_task_rings_today_even_if_yesterday_was_not_ticked() {
        let due = at_time(day(2027, 3, 1), 0);
        let todo = |repeat: Option<&str>, done| Todo { id: "1".into(), text: "Pills".into(), done, due, created_at: 0, time: Some(8 * 60), repeat: repeat.map(Into::into), first: due };
        let today = day(2027, 3, 5);
        assert_eq!(task_alerts(&[todo(Some("daily"), false)], today)[0].at, at_time(today, 8 * 60).unwrap());
        assert_eq!(task_alerts(&[todo(None, false)], today)[0].at, at_time(day(2027, 3, 1), 8 * 60).unwrap());
        assert!(task_alerts(&[todo(None, true)], today).is_empty());
    }
}
