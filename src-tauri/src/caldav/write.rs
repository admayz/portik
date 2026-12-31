//! Adds, changes and deletes events on a CalDAV account's server.
//! Calendar links have no address to write to, so their events stay read only.

use std::time::Duration;

use reqwest::{Method, StatusCode, Url};
use tauri::AppHandle;

use super::edit::{self, Change, Times, Which};
use super::{fetch_events, list_accounts, read_limited, refuse_plain_http, request_error, stored_credentials, Creds, RemoteCalendar, AUTH_ERROR};
use crate::calendar_sync::{self, CalInfo, Store};

struct Place {
    account: String,
    creds: Creds,
    calendar: RemoteCalendar,
}

fn client() -> Result<reqwest::Client, String> {
    // A redirected PUT turns into a GET that looks like a success.
    reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("Portik")
        .build()
        .map_err(|e| e.to_string())
}

/// The account and calendar with this address. Only addresses from the last sync count, never one the window made up.
fn place(app: &AppHandle, store: &Store, account: &str, calendar: &CalInfo) -> Result<Place, String> {
    let account = list_accounts(app).into_iter().find(|a| a.id == account).ok_or(edit::CHANGED)?;
    if !store.sources.contains_key(&account.id) {
        return Err(edit::CHANGED.into());
    }
    let creds = stored_credentials(&account).ok_or(AUTH_ERROR)?;
    let url = calendar.url.as_deref().and_then(|u| Url::parse(u).ok()).ok_or("readonly")?;
    let calendar = RemoteCalendar { url, name: calendar.name.clone(), color: calendar.color.clone(), writable: true };
    Ok(Place { account: account.id, creds, calendar })
}

fn place_of_event(app: &AppHandle, href: &str) -> Result<(Place, Url), String> {
    let store = calendar_sync::settled_store(app);
    let (account, source) = store
        .sources
        .iter()
        .find(|(_, s)| s.events.iter().any(|e| e.href.as_deref() == Some(href)))
        .ok_or(edit::CHANGED)?;
    let calendar = source.calendars.iter().find(|c| c.url.as_deref().is_some_and(|u| href.starts_with(u))).ok_or("readonly")?;
    let url = Url::parse(href).map_err(|e| e.to_string())?;
    Ok((place(app, &store, account, calendar)?, url))
}

struct Answer {
    etag: Option<String>,
    body: Vec<u8>,
}

async fn send(client: &reqwest::Client, method: Method, url: &Url, creds: &Creds, etag: Option<&str>, body: Option<String>) -> Result<Answer, String> {
    refuse_plain_http(url, creds)?;
    let mut request = client.request(method, url.clone()).basic_auth(&creds.username, Some(&creds.password));
    if let Some(etag) = etag {
        request = request.header("If-Match", etag);
    }
    if let Some(body) = body {
        request = request.header("Content-Type", "text/calendar; charset=utf-8").body(body);
    }
    let resp = request.send().await.map_err(|e| request_error(&e, url))?;
    match resp.status() {
        s if s.is_success() => {}
        StatusCode::UNAUTHORIZED => return Err(AUTH_ERROR.into()),
        StatusCode::FORBIDDEN | StatusCode::METHOD_NOT_ALLOWED => return Err("readonly".into()),
        StatusCode::NOT_FOUND | StatusCode::GONE | StatusCode::PRECONDITION_FAILED => return Err(edit::CHANGED.into()),
        s => return Err(format!("The server answered {} at {}.", s.as_u16(), url)),
    }
    // A weak tag never matches in If-Match.
    let etag = resp.headers().get("etag").and_then(|v| v.to_str().ok()).filter(|t| !t.starts_with("W/")).map(str::to_string);
    let body = read_limited(resp).await?.ok_or("The server's answer is too large.")?;
    Ok(Answer { etag, body })
}

/// Reads the event's file, lets `change` rewrite it, and puts it back, or deletes it when nothing is left.
async fn rewrite(client: &reqwest::Client, creds: &Creds, url: &Url, change: impl Fn(&str) -> Result<Option<String>, String>) -> Result<(), String> {
    let now = send(client, Method::GET, url, creds, None, None).await?;
    let new = change(&edit::decode(&now.body)?)?;
    let method = if new.is_some() { Method::PUT } else { Method::DELETE };
    send(client, method, url, creds, now.etag.as_deref(), new).await.map(drop)
}

/// Shows the calendar as the server now has it. False when it couldn't be read again; the change itself is saved.
async fn refresh(app: &AppHandle, client: &reqwest::Client, place: &Place) -> bool {
    calendar_sync::note_write();
    let fresh = fetch_events(client, &place.creds, &place.calendar, crate::ics::window()).await;
    let read = fresh.is_ok();
    if let Ok(events) = fresh {
        calendar_sync::put_calendar(app, &place.account, place.calendar.url.as_str(), events);
    }
    calendar_sync::emit_state(app);
    read
}

fn check(title: Option<&str>, times: Option<&Times>) -> Result<(), String> {
    if title.is_some_and(|t| t.trim().is_empty()) {
        return Err("The event needs a title.".into());
    }
    if times.is_some_and(|t| t.end < t.start) {
        return Err("The event ends before it starts.".into());
    }
    Ok(())
}

fn which(occurrence: Option<i64>, all: bool) -> Which {
    match occurrence {
        Some(at) if all => Which::All(at),
        Some(at) => Which::One(at),
        None => Which::Unsaid,
    }
}

/// `uid` comes from the window, so trying again after a lost answer writes the same event and not a second one.
#[tauri::command]
pub async fn caldav_event_create(app: AppHandle, account: String, calendar: String, uid: String, title: String, location: String, times: Times) -> Result<bool, String> {
    check(Some(&title), Some(&times))?;
    if uid.len() < 16 || !uid.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
        return Err("Bad event id".into());
    }
    let store = calendar_sync::settled_store(&app);
    let info = store
        .sources
        .get(&account)
        .and_then(|s| s.calendars.iter().find(|c| c.url.as_deref() == Some(calendar.as_str())))
        .ok_or(edit::CHANGED)?;
    let place = place(&app, &store, &account, info)?;
    let url = place.calendar.url.join(&format!("{}.ics", uid)).map_err(|e| e.to_string())?;
    let text = edit::create(&uid, &title, &location, times, calendar_sync::now_ms())?;
    let client = client()?;
    send(&client, Method::PUT, &url, &place.creds, None, Some(text)).await?;
    Ok(refresh(&app, &client, &place).await)
}

#[tauri::command]
pub async fn caldav_event_edit(app: AppHandle, href: String, occurrence: Option<i64>, all: bool, change: Change) -> Result<bool, String> {
    check(change.title.as_deref(), change.times.as_ref())?;
    let (place, url) = place_of_event(&app, &href)?;
    let client = client()?;
    let which = which(occurrence, all);
    rewrite(&client, &place.creds, &url, |ics| edit::update(ics, which, &change, calendar_sync::now_ms()).map(Some)).await?;
    Ok(refresh(&app, &client, &place).await)
}

#[tauri::command]
pub async fn caldav_event_delete(app: AppHandle, href: String, occurrence: Option<i64>, all: bool) -> Result<bool, String> {
    let (place, url) = place_of_event(&app, &href)?;
    let client = client()?;
    let which = which(occurrence, all);
    rewrite(&client, &place.creds, &url, |ics| edit::remove(ics, which, calendar_sync::now_ms())).await?;
    Ok(refresh(&app, &client, &place).await)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Needs a CalDAV server with an empty calendar: PORTIK_CALDAV="address|user|password".
    #[test]
    #[ignore]
    fn writes_to_a_real_server() {
        let setup = std::env::var("PORTIK_CALDAV").unwrap();
        let [url, username, password] = setup.split('|').map(str::to_string).collect::<Vec<_>>().try_into().unwrap();
        let creds = Creds { url, username, password };
        let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        runtime.block_on(async {
            let client = client().unwrap();
            let cal = super::super::find_calendars(&client, &creds).await.unwrap().into_iter().find(|c| c.writable).unwrap();
            let read = || async {
                let events = fetch_events(&client, &creds, &cal, crate::ics::window()).await.unwrap();
                let mut list: Vec<_> = events.into_iter().map(|e| (e.start, e.title, e.repeats, e.href.unwrap())).collect();
                list.sort();
                list
            };
            const HOUR: i64 = 3_600_000;
            const DAY: i64 = 24 * HOUR;
            let now = calendar_sync::now_ms();
            let start = now - now % DAY + DAY + 9 * HOUR;
            let put = |name: &str, text: String| (cal.url.join(name).unwrap(), text);

            let times = Times { all_day: false, start, end: start + HOUR };
            let (url, text) = put("portik-test-1.ics", edit::create("portik-test-1", "Çay, kahve", "Oda", times, now).unwrap());
            send(&client, Method::PUT, &url, &creds, None, Some(text)).await.unwrap();
            assert_eq!(read().await, [(start, "Çay, kahve".to_string(), None, url.to_string())]);

            let change = Change { title: Some("Yemek".into()), times: Some(Times { start: start + HOUR, end: start + 2 * HOUR, ..times }), ..Default::default() };
            rewrite(&client, &creds, &url, |ics| edit::update(ics, Which::Unsaid, &change, now).map(Some)).await.unwrap();
            assert_eq!(read().await, [(start + HOUR, "Yemek".to_string(), None, url.to_string())]);
            let stale = edit::create("portik-test-1", "Eski", "", times, now).unwrap();
            assert_eq!(send(&client, Method::PUT, &url, &creds, Some("\"old\""), Some(stale)).await.err().as_deref(), Some(edit::CHANGED));
            rewrite(&client, &creds, &url, |ics| edit::remove(ics, Which::Unsaid, now)).await.unwrap();
            assert_eq!(read().await, []);

            let daily = edit::create("portik-test-2", "Her gün", "", times, now).unwrap().replace("END:VEVENT", "RRULE:FREQ=DAILY;COUNT=4\r\nEND:VEVENT");
            let (url, text) = put("portik-test-2.ics", daily);
            send(&client, Method::PUT, &url, &creds, None, Some(text)).await.unwrap();
            let days = read().await;
            println!("{days:?}");
            assert_eq!(days.iter().map(|d| d.0).collect::<Vec<_>>(), [start, start + DAY, start + 2 * DAY, start + 3 * DAY]);
            rewrite(&client, &creds, &url, |ics| edit::remove(ics, Which::One(start + DAY), now)).await.unwrap();
            let one = Change { title: Some("Tek".into()), ..Default::default() };
            rewrite(&client, &creds, &url, |ics| edit::update(ics, Which::One(start + 2 * DAY), &one, now).map(Some)).await.unwrap();
            let all = Change { times: Some(Times { start: start + HOUR, end: start + 2 * HOUR, ..times }), ..Default::default() };
            rewrite(&client, &creds, &url, |ics| edit::update(ics, Which::All(start), &all, now).map(Some)).await.unwrap();
            let days = read().await;
            println!("{days:?}");
            let expected = [(start + HOUR, "Her gün"), (start + 2 * DAY + HOUR, "Tek"), (start + 3 * DAY + HOUR, "Her gün")];
            assert_eq!(days.iter().map(|d| (d.0, d.1.as_str())).collect::<Vec<_>>(), expected);
            rewrite(&client, &creds, &url, |ics| edit::remove(ics, Which::All(start), now)).await.unwrap();
            assert_eq!(read().await, []);
        });
    }
}
