//! Changes one event in a calendar file and leaves every line it doesn't have to touch as the server had it.
//! Errors that the calendar window has its own words for are short codes.

use chrono::{Duration, Local, NaiveDate, NaiveDateTime, TimeZone, Utc};
use serde::Deserialize;

use crate::ics::{is_date_only, param, resolve_tzid, when, Prop};

const DAY_MS: i64 = 86_400_000;
const STAMP: &str = "%Y%m%dT%H%M%S";

/// The event's repeats can't take this change together, only one by one.
pub const SERIES: &str = "series";
/// The event repeats, and nobody said which day is meant.
pub const REPEATS: &str = "repeats";
/// The event isn't as it was when it was last read.
pub const CHANGED: &str = "changed";
/// The event's time zone isn't one Portik knows.
pub const ZONE: &str = "zone";
/// The file isn't one Portik can change safely.
pub const UNREADABLE: &str = "unreadable";

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Times {
    pub all_day: bool,
    pub start: i64,
    pub end: i64,
}

/// Only what the person changed; the rest stays as it is on the server.
#[derive(Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    pub title: Option<String>,
    pub location: Option<String>,
    pub times: Option<Times>,
}

/// Which day of a repeating event is meant.
#[derive(Clone, Copy, PartialEq)]
pub enum Which {
    Unsaid,
    One(i64),
    /// Every day of it, opened from this one.
    All(i64),
}

enum Part {
    Line(String),
    Event(Event),
}

/// A VEVENT with its BEGIN and END lines.
#[derive(Clone)]
struct Event(Vec<String>);

fn split(line: &str) -> Option<(String, Prop)> {
    let mut quoted = false;
    let colon = line.char_indices().find_map(|(i, c)| {
        quoted ^= c == '"';
        (c == ':' && !quoted).then_some(i)
    })?;
    let (head, value) = (&line[..colon], &line[colon + 1..]);
    let (name, params) = head.split_once(';').unwrap_or((head, ""));
    Some((name.trim().to_ascii_uppercase(), Prop { params: params.to_string(), value: value.trim().to_string() }))
}

fn join(name: &str, prop: &Prop) -> String {
    let sep = if prop.params.is_empty() { "" } else { ";" };
    format!("{}{}{}:{}", name, sep, prop.params, prop.value)
}

fn escape(text: &str) -> String {
    text.trim().replace('\\', "\\\\").replace(';', "\\;").replace(',', "\\,").replace("\r\n", "\\n").replace(['\n', '\r'], "\\n")
}

impl Event {
    /// The event's own lines, without those of the alarms inside it.
    fn own(&self) -> impl Iterator<Item = (usize, String, Prop)> + '_ {
        let mut depth = 0;
        self.0.iter().enumerate().filter_map(move |(i, line)| {
            let (name, prop) = split(line)?;
            match name.as_str() {
                "BEGIN" => depth += 1,
                "END" => depth -= 1,
                _ if depth == 1 => return Some((i, name, prop)),
                _ => {}
            }
            None
        })
    }

    fn get(&self, name: &str) -> Option<Prop> {
        self.own().find(|(_, n, _)| n == name).map(|(_, _, p)| p)
    }

    fn has(&self, name: &str) -> bool {
        self.get(name).is_some()
    }

    fn drop(&mut self, names: &[&str]) {
        let gone: Vec<usize> = self.own().filter(|(_, n, _)| names.contains(&n.as_str())).map(|(i, _, _)| i).collect();
        for i in gone.into_iter().rev() {
            self.0.remove(i);
        }
    }

    fn set(&mut self, name: &str, prop: Prop) {
        let at = self.own().find(|(_, n, _)| n == name).map_or(1, |(i, _, _)| i);
        self.drop(&[name]);
        self.0.insert(at, join(name, &prop));
    }

    fn map(&mut self, name: &str, change: impl Fn(&Prop) -> Result<Prop, String>) -> Result<(), String> {
        let found: Vec<(usize, Prop)> = self.own().filter(|(_, n, _)| n == name).map(|(i, _, p)| (i, p)).collect();
        for (i, prop) in found {
            self.0[i] = join(name, &change(&prop)?);
        }
        Ok(())
    }

    fn start(&self) -> Result<(Prop, i64, bool), String> {
        let prop = self.get("DTSTART").ok_or(UNREADABLE)?;
        let (ms, all_day) = when(&prop).ok_or(UNREADABLE)?;
        Ok((prop, ms, all_day))
    }

    /// Whether a list of dates (RDATE, EXDATE) has `at` in it.
    fn names(&self, name: &str, at: i64) -> bool {
        self.own().filter(|(_, n, _)| n == name).any(|(_, _, p)| {
            p.value.split(',').any(|v| {
                let value = v.split('/').next().unwrap_or_default().to_string();
                when(&Prop { params: p.params.clone(), value }).is_some_and(|(ms, _)| ms == at)
            })
        })
    }

    fn recurrence(&self) -> Option<i64> {
        when(&self.get("RECURRENCE-ID")?).map(|(ms, _)| ms)
    }

    fn set_text(&mut self, name: &str, value: &str) {
        if name == "LOCATION" {
            // Apple's map pin for the old place.
            self.drop(&["X-APPLE-STRUCTURED-LOCATION"]);
        }
        if value.trim().is_empty() {
            self.drop(&[name]);
        } else {
            self.set(name, Prop { params: String::new(), value: escape(value) });
        }
    }

    fn set_times(&mut self, t: Times) -> Result<(), String> {
        let (old, _, was_all_day) = self.start()?;
        let end = self.get("DTEND").filter(|e| !is_date_only(e));
        let (start, end) = if t.all_day {
            let date = Prop { params: "VALUE=DATE".into(), value: String::new() };
            (date.clone(), date)
        } else if was_all_day || like(&old, t.start).is_err() {
            (utc_prop(), utc_prop())
        } else {
            let end = end.filter(|e| like(e, t.end).is_ok()).unwrap_or_else(|| old.clone());
            (old, end)
        };
        self.drop(&["DTEND", "DURATION"]);
        self.set("DTSTART", if t.all_day { date_prop(t.start)? } else { like(&start, t.start)? });
        self.set("DTEND", if t.all_day { date_prop(t.end)? } else { like(&end, t.end)? });
        Ok(())
    }

    fn apply(&mut self, change: &Change) -> Result<(), String> {
        if let Some(title) = &change.title {
            self.set_text("SUMMARY", title);
        }
        if let Some(location) = &change.location {
            self.set_text("LOCATION", location);
        }
        change.times.map_or(Ok(()), |t| self.set_times(t))
    }

    /// Marks the event as newer than the copies others have.
    fn touch(&mut self, now: i64) {
        let sequence = self.get("SEQUENCE").and_then(|p| p.value.parse::<u32>().ok()).unwrap_or(0);
        self.set("SEQUENCE", Prop { params: String::new(), value: sequence.saturating_add(1).to_string() });
        let stamp = Prop { params: String::new(), value: utc(now) };
        self.set("DTSTAMP", stamp.clone());
        self.set("LAST-MODIFIED", stamp);
    }
}

fn utc(ms: i64) -> String {
    Utc.timestamp_millis_opt(ms).single().map(|t| t.format("%Y%m%dT%H%M%SZ").to_string()).unwrap_or_default()
}

fn utc_prop() -> Prop {
    Prop { params: String::new(), value: "19700101T000000Z".into() }
}

fn date_prop(ms: i64) -> Result<Prop, String> {
    // From noon, because a day that is an hour shorter or longer moves midnight.
    let day = Local.timestamp_millis_opt(ms + DAY_MS / 2).single().ok_or(UNREADABLE)?;
    Ok(Prop { params: "VALUE=DATE".into(), value: day.format("%Y%m%d").to_string() })
}

/// The moment `ms`, written the way `pattern` is: a date, in UTC, in its time zone or without one.
fn like(pattern: &Prop, ms: i64) -> Result<Prop, String> {
    if is_date_only(pattern) {
        return date_prop(ms);
    }
    let value = if pattern.value.ends_with('Z') {
        utc(ms)
    } else {
        match param(&pattern.params, "TZID") {
            Some(name) => resolve_tzid(&name).ok_or(ZONE)?.timestamp_millis_opt(ms).single().ok_or(UNREADABLE)?.format(STAMP).to_string(),
            None => Local.timestamp_millis_opt(ms).single().ok_or(UNREADABLE)?.format(STAMP).to_string(),
        }
    };
    Ok(Prop { params: pattern.params.clone(), value })
}

/// Moves each time in a comma separated list by `delta` on the clock of its own time zone.
fn shift(prop: &Prop, delta: i64) -> Result<Prop, String> {
    if delta == 0 {
        return Ok(prop.clone());
    }
    let moved: Result<Vec<String>, String> = prop.value.split(',').map(|v| shift_one(v.trim(), delta).ok_or(SERIES.to_string())).collect();
    Ok(Prop { params: prop.params.clone(), value: moved?.join(",") })
}

fn shift_one(value: &str, delta: i64) -> Option<String> {
    let bare = value.strip_suffix('Z').unwrap_or(value);
    let time = NaiveDateTime::parse_from_str(bare, STAMP).ok()? + Duration::milliseconds(delta);
    Some(format!("{}{}", time.format(STAMP), if bare.len() < value.len() { "Z" } else { "" }))
}

fn shift_rule(rule: &Prop, delta: i64) -> Result<Prop, String> {
    let parts: Option<Vec<String>> = rule
        .value
        .split(';')
        .map(|part| match part.split_once('=') {
            Some((key, until)) if key.eq_ignore_ascii_case("UNTIL") && until.contains('T') => Some(format!("UNTIL={}", shift_one(until, delta)?)),
            _ => Some(part.to_string()),
        })
        .collect();
    Ok(Prop { params: rule.params.clone(), value: parts.ok_or(SERIES)?.join(";") })
}

fn same_date(a: &Prop, b: &Prop) -> bool {
    let date = |p: &Prop| p.value.get(..8).and_then(|d| NaiveDate::parse_from_str(d, "%Y%m%d").ok());
    date(a) == date(b)
}

fn parse(ics: &str) -> Result<Vec<Part>, String> {
    let mut parts = Vec::new();
    let mut event: Option<Vec<String>> = None;
    for line in ics.lines().filter(|l| !l.trim().is_empty()) {
        let line = line.to_string();
        let upper = line.trim().to_ascii_uppercase();
        match event.as_mut() {
            Some(lines) => {
                lines.push(line);
                if upper == "END:VEVENT" {
                    parts.extend(event.take().map(|l| Part::Event(Event(l))));
                }
            }
            None if upper == "BEGIN:VEVENT" => event = Some(vec![line]),
            None => parts.push(Part::Line(line)),
        }
    }
    let complete = event.is_none() && parts.iter().any(|p| matches!(p, Part::Event(_)));
    if complete { Ok(parts) } else { Err(UNREADABLE.into()) }
}

/// A calendar file as text with its long lines joined. They may be cut in the middle of a letter, so this comes before UTF-8.
pub fn decode(bytes: &[u8]) -> Result<String, String> {
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let rest = &bytes[i..];
        let line_break = if rest.starts_with(b"\r\n") { 2 } else { usize::from(rest[0] == b'\n') };
        if line_break > 0 && matches!(rest.get(line_break), Some(b' ' | b'\t')) {
            i += line_break + 1;
        } else {
            out.push(rest[0]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| UNREADABLE.to_string())
}

fn fold(line: &str, out: &mut String) {
    let mut width = 0;
    for c in line.chars() {
        if width + c.len_utf8() > 74 {
            out.push_str("\r\n ");
            width = 1;
        }
        out.push(c);
        width += c.len_utf8();
    }
    out.push_str("\r\n");
}

fn encode(parts: &[Part]) -> String {
    let mut out = String::new();
    for part in parts {
        match part {
            Part::Line(line) => fold(line, &mut out),
            Part::Event(event) => event.0.iter().for_each(|line| fold(line, &mut out)),
        }
    }
    out
}

fn events(parts: &mut [Part]) -> Vec<&mut Event> {
    parts.iter_mut().filter_map(|p| if let Part::Event(e) = p { Some(e) } else { None }).collect()
}

fn repeating(events: &[&mut Event]) -> bool {
    events.len() > 1 || events.iter().any(|e| ["RRULE", "RDATE", "RECURRENCE-ID"].iter().any(|n| e.has(n)))
}

/// Whether the series still has an event at `at`. The reader doesn't know RDATE, a server that lists the days does.
fn has_day(ics: &str, master: &Event, at: i64) -> bool {
    (master.names("RDATE", at) && !master.names("EXDATE", at)) || crate::ics::events_from_ics(ics, "", &None, at - DAY_MS, at + DAY_MS).iter().any(|e| e.repeats.unwrap_or(e.start) == at)
}

pub fn create(uid: &str, title: &str, location: &str, times: Times, now: i64) -> Result<String, String> {
    let mut event = Event(vec!["BEGIN:VEVENT".into(), format!("UID:{}", uid), format!("DTSTAMP:{}", utc(now)), "DTSTART:19700101T000000Z".into(), "END:VEVENT".into()]);
    event.set_times(times)?;
    event.set_text("LOCATION", location);
    event.set_text("SUMMARY", title);
    let line = |s: &str| Part::Line(s.to_string());
    Ok(encode(&[line("BEGIN:VCALENDAR"), line("VERSION:2.0"), line("PRODID:-//Portik//Portik//EN"), Part::Event(event), line("END:VCALENDAR")]))
}

pub fn update(ics: &str, which: Which, change: &Change, now: i64) -> Result<String, String> {
    let mut parts = parse(ics)?;
    let mut all = events(&mut parts);
    let mut added = None;
    if !repeating(&all) {
        all[0].apply(change)?;
        all[0].touch(now);
    } else {
        match which {
            Which::Unsaid => return Err(REPEATS.into()),
            Which::All(opened) => update_all(ics, &mut all, opened, change, now)?,
            Which::One(at) => match all.iter_mut().find(|e| e.recurrence() == Some(at)) {
                Some(own) => {
                    own.apply(change)?;
                    own.touch(now);
                }
                None => {
                    let master = all.iter().find(|e| !e.has("RECURRENCE-ID")).ok_or(CHANGED)?;
                    let mut own = one_day(master, at)?;
                    if !has_day(ics, master, at) {
                        return Err(CHANGED.into());
                    }
                    own.apply(change)?;
                    own.touch(now);
                    added = Some(own);
                }
            },
        }
    }
    if let Some(own) = added {
        let last = parts.iter().rposition(|p| matches!(p, Part::Event(_))).unwrap_or(0);
        parts.insert(last + 1, Part::Event(own));
    }
    Ok(encode(&parts))
}

/// A copy of a repeating event that stands for the day at `at` alone.
fn one_day(master: &Event, at: i64) -> Result<Event, String> {
    let (start, start_ms, _) = master.start()?;
    let mut own = master.clone();
    own.drop(&["RRULE", "RDATE", "EXDATE", "EXRULE"]);
    let day = like(&start, at)?;
    if let Some(end) = master.get("DTEND") {
        let length = when(&end).ok_or(UNREADABLE)?.0 - start_ms;
        own.set("DTEND", like(&end, at + length)?);
    }
    own.set("DTSTART", day.clone());
    own.set("RECURRENCE-ID", day);
    Ok(own)
}

fn length(event: &Event) -> Option<i64> {
    let (_, start, _) = event.start().ok()?;
    match event.get("DTEND") {
        Some(end) => when(&end).map(|(end, _)| end - start),
        None => crate::ics::parse_duration_ms(&event.get("DURATION")?.value),
    }
}

fn update_all(ics: &str, all: &mut [&mut Event], opened: i64, change: &Change, now: i64) -> Result<(), String> {
    let at = all.iter().position(|e| !e.has("RECURRENCE-ID")).ok_or(SERIES)?;
    let old = all[at].clone();
    let (old_start, _, all_day) = old.start()?;

    if let Some(times) = change.times {
        if times.all_day || all_day {
            return Err(SERIES.into());
        }
        let delta = times.start - opened;
        let start = shift(&old_start, delta)?;
        // "Every Monday" would no longer fit an event that begins on another day.
        let rule = old.get("RRULE").map(|r| r.value.to_ascii_uppercase()).unwrap_or_default();
        // A rule can also name its hours, and those would stay as they are.
        let by_hour = ["BYHOUR", "BYMINUTE", "BYSECOND"].iter().any(|n| rule.contains(n));
        if delta.abs() >= DAY_MS || (by_hour && delta != 0) || (rule.contains("BY") && !same_date(&start, &old_start)) {
            return Err(SERIES.into());
        }
        // Changed elsewhere since it was opened, or saved before with the answer lost: moving it now would move it wrongly.
        like(&old_start, opened)?;
        if !has_day(ics, &old, opened) && !all.iter().any(|e| e.recurrence() == Some(opened)) {
            return Err(CHANGED.into());
        }
        let old_length = length(&old);
        for event in all.iter_mut() {
            if let Some(id) = event.recurrence() {
                let (own, own_ms, _) = event.start()?;
                // A day that was moved by hand keeps its own time, one that was made longer or shorter keeps its length.
                if own_ms == id {
                    let own_length = length(event).filter(|l| Some(*l) != old_length).unwrap_or(times.end - times.start);
                    let start = shift(&own, delta)?;
                    let start_ms = when(&start).ok_or(UNREADABLE)?.0;
                    event.set_times(Times { all_day: false, start: start_ms, end: start_ms + own_length })?;
                }
                event.map("RECURRENCE-ID", |p| shift(p, delta))?;
            }
        }
        let master = &mut all[at];
        let start_ms = when(&start).ok_or(UNREADABLE)?.0;
        like(&old_start, start_ms)?;
        master.set_times(Times { all_day: false, start: start_ms, end: start_ms + times.end - times.start })?;
        master.map("RRULE", |p| shift_rule(p, delta))?;
        master.map("EXDATE", |p| shift(p, delta))?;
        master.map("RDATE", |p| shift(p, delta))?;
    }

    for (name, value) in [("SUMMARY", &change.title), ("LOCATION", &change.location)] {
        let Some(value) = value else { continue };
        let before = old.get(name).map(|p| p.value);
        for event in all.iter_mut().filter(|e| e.get(name).map(|p| p.value) == before) {
            event.set_text(name, value);
        }
    }
    all.iter_mut().for_each(|e| e.touch(now));
    Ok(())
}

/// The file without the event, or None when nothing is left to keep.
pub fn remove(ics: &str, which: Which, now: i64) -> Result<Option<String>, String> {
    let mut parts = parse(ics)?;
    let mut all = events(&mut parts);
    if !repeating(&all) {
        return Ok(None);
    }
    let at = match which {
        Which::Unsaid => return Err(REPEATS.into()),
        Which::All(_) => return Ok(None),
        Which::One(at) => at,
    };
    let own = all.iter().any(|e| e.recurrence() == Some(at));
    match all.iter_mut().find(|e| !e.has("RECURRENCE-ID")) {
        Some(master) => {
            let line = join("EXDATE", &like(&master.start()?.0, at)?);
            if !own && !has_day(ics, master, at) {
                return Err(CHANGED.into());
            }
            master.0.insert(1, line);
            master.touch(now);
        }
        None if !own => return Err(CHANGED.into()),
        None => {}
    }
    parts.retain(|p| !matches!(p, Part::Event(e) if e.recurrence() == Some(at)));
    let left = parts.iter().any(|p| matches!(p, Part::Event(_)));
    Ok(left.then(|| encode(&parts)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::calendar_sync::CalEvent;

    const NOW: i64 = 1_790_000_000_000;

    fn ms(m: u32, d: u32, h: u32, min: u32) -> i64 {
        Utc.with_ymd_and_hms(2026, m, d, h, min, 0).unwrap().timestamp_millis()
    }

    fn read(ics: &str) -> Vec<CalEvent> {
        let joined = decode(ics.as_bytes()).unwrap();
        crate::ics::events_from_ics(&joined, "", &None, ms(9, 1, 0, 0), ms(10, 1, 0, 0))
    }

    fn list(ics: &str) -> Vec<(i64, i64, String)> {
        read(ics).into_iter().map(|e| (e.start, (e.end - e.start) / 60_000, e.title)).collect()
    }

    fn times(start: i64, minutes: i64) -> Option<Times> {
        Some(Times { all_day: false, start, end: start + minutes * 60_000 })
    }

    fn title(text: &str) -> Change {
        Change { title: Some(text.into()), ..Default::default() }
    }

    const SINGLE: &str = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:s\r\nSUMMARY:Old\r\nDTSTART;TZID=Europe/Berlin:20260907T090000\r\nDURATION:PT1H\r\nSEQUENCE:4\r\nATTENDEE;CN=\"A: B\":mailto:a@example.com\r\nX-OWN:kept\r\nBEGIN:VALARM\r\nSUMMARY:alarm\r\nTRIGGER:-PT5M\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

    /// Mondays at 9 in Berlin (7:00 UTC): the 14th is left out, the 21st was moved to Tuesday, the 28th renamed.
    const WEEKLY: &str = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:w\r\nSUMMARY:Standup\r\nDTSTART;TZID=Europe/Berlin:20260907T090000\r\nDTEND;TZID=Europe/Berlin:20260907T093000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20260928T070000Z\r\nEXDATE;TZID=Europe/Berlin:20260914T090000\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:w\r\nSUMMARY:Standup\r\nRECURRENCE-ID;TZID=Europe/Berlin:20260921T090000\r\nDTSTART;TZID=Europe/Berlin:20260922T100000\r\nDTEND;TZID=Europe/Berlin:20260922T103000\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:w\r\nSUMMARY:Long one\r\nRECURRENCE-ID:20260928T070000Z\r\nDTSTART:20260928T070000Z\r\nDTEND:20260928T073000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

    #[test]
    fn a_new_event_reads_back() {
        let long = "Şöyle uzun, çok uzun; bir başlık \\ ".repeat(6);
        let text = create("u-1", &long, "Oda 4\nKat 2", times(ms(9, 7, 7, 0), 45).unwrap(), NOW).unwrap();
        assert!(text.split("\r\n").all(|l| l.len() <= 75));
        let events = read(&text);
        assert_eq!((events[0].uid.as_str(), events[0].title.as_str()), ("u-1", long.trim()));
        assert_eq!(events[0].location.as_deref(), Some("Oda 4\nKat 2"));
        assert_eq!((events[0].start, events[0].end), (ms(9, 7, 7, 0), ms(9, 7, 7, 45)));
    }

    #[test]
    fn a_new_all_day_event_covers_its_days() {
        let start = Local.with_ymd_and_hms(2026, 9, 7, 0, 0, 0).unwrap().timestamp_millis();
        let text = create("u", "Trip", "", Times { all_day: true, start, end: start + 2 * DAY_MS }, NOW).unwrap();
        assert!(text.contains("DTSTART;VALUE=DATE:20260907\r\n") && text.contains("DTEND;VALUE=DATE:20260909\r\n"));
        assert!(!text.contains("LOCATION"));
    }

    #[test]
    fn a_change_leaves_the_other_lines_alone() {
        let text = update(SINGLE, Which::Unsaid, &title("New"), NOW).unwrap();
        for line in ["SUMMARY:New", "SUMMARY:alarm", "X-OWN:kept", "DURATION:PT1H", "SEQUENCE:5", "ATTENDEE;CN=\"A: B\":mailto:a@example.com", "DTSTART;TZID=Europe/Berlin:20260907T090000"] {
            assert!(text.contains(&format!("{}\r\n", line)), "{line}\n{text}");
        }
        assert!(!text.contains("SUMMARY:Old"));
    }

    #[test]
    fn a_new_time_keeps_the_time_zone() {
        let text = update(SINGLE, Which::Unsaid, &Change { times: times(ms(9, 8, 12, 0), 30), ..Default::default() }, NOW).unwrap();
        assert!(text.contains("DTSTART;TZID=Europe/Berlin:20260908T140000\r\n"));
        assert!(text.contains("DTEND;TZID=Europe/Berlin:20260908T143000\r\n"));
        assert!(!text.contains("DURATION"));
        let unknown = SINGLE.replace("Europe/Berlin", "Somewhere");
        let text = update(&unknown, Which::Unsaid, &Change { times: times(ms(9, 8, 12, 0), 30), ..Default::default() }, NOW).unwrap();
        assert!(text.contains("DTSTART:20260908T120000Z\r\n") && text.contains("DTEND:20260908T123000Z\r\n"));
    }

    #[test]
    fn one_day_of_a_series_changes_alone() {
        assert_eq!(update(WEEKLY, Which::Unsaid, &title("X"), NOW).unwrap_err(), REPEATS);
        let first = ms(9, 7, 7, 0);
        let text = update(WEEKLY, Which::One(first), &Change { times: times(ms(9, 8, 6, 0), 60), ..title("Moved") }, NOW).unwrap();
        assert!(text.contains("RECURRENCE-ID;TZID=Europe/Berlin:20260907T090000\r\n"));
        let half = |d, h, t: &str| (ms(9, d, h, 0), 30, t.to_string());
        assert_eq!(list(&text), [(ms(9, 8, 6, 0), 60, "Moved".into()), half(22, 8, "Standup"), half(28, 7, "Long one")]);
        assert_eq!(read(&text)[0].repeats, Some(first));
        // The same day again: its own copy changes, no second one appears.
        let again = update(&decode(text.as_bytes()).unwrap(), Which::One(first), &title("Twice"), NOW).unwrap();
        assert_eq!(list(&again)[0], (ms(9, 8, 6, 0), 60, "Twice".into()));
        assert_eq!(again.matches("BEGIN:VEVENT").count(), 4);
        // The 14th was taken out of the series.
        assert_eq!(update(WEEKLY, Which::One(ms(9, 14, 7, 0)), &title("X"), NOW).unwrap_err(), CHANGED);
    }

    #[test]
    fn the_whole_series_moves_with_its_exceptions() {
        let change = Change { times: times(ms(9, 7, 9, 0), 45), ..title("Daily") };
        let text = update(WEEKLY, Which::All(ms(9, 7, 7, 0)), &change, NOW).unwrap();
        assert_eq!(
            list(&text),
            [(ms(9, 7, 9, 0), 45, "Daily".into()), (ms(9, 22, 8, 0), 30, "Daily".into()), (ms(9, 28, 9, 0), 45, "Long one".into())]
        );
        assert!(text.contains("UNTIL=20260928T090000Z"));
        // Saving the same again doesn't move it twice.
        assert_eq!(update(&decode(text.as_bytes()).unwrap(), Which::All(ms(9, 7, 7, 0)), &change, NOW).unwrap_err(), CHANGED);
        // The 28th made an hour long moves too, and stays an hour long.
        let longer = WEEKLY.replace("DTEND:20260928T073000Z", "DTEND:20260928T080000Z");
        let text = update(&longer, Which::All(ms(9, 7, 7, 0)), &change, NOW).unwrap();
        assert_eq!(list(&text)[2], (ms(9, 28, 9, 0), 60, "Long one".into()));
        // In a time zone Portik doesn't know, a series keeps its times but takes a new title.
        let unknown = WEEKLY.replace("Europe/Berlin", "Somewhere");
        assert_eq!(update(&unknown, Which::All(ms(9, 7, 7, 0)), &change, NOW).unwrap_err(), ZONE);
        assert_eq!(update(&unknown, Which::One(ms(9, 7, 7, 0)), &title("X"), NOW).unwrap_err(), ZONE);
        assert!(update(&unknown, Which::All(ms(9, 7, 7, 0)), &title("X"), NOW).unwrap().contains("SUMMARY:X"));
        let next_day = Change { times: times(ms(9, 8, 6, 0), 30), ..Default::default() };
        assert_eq!(update(WEEKLY, Which::All(ms(9, 7, 7, 0)), &next_day, NOW).unwrap_err(), SERIES);
        let hours = WEEKLY.replace("BYDAY=MO;", "BYDAY=MO;BYHOUR=9;");
        assert_eq!(update(&hours, Which::All(ms(9, 7, 7, 0)), &change, NOW).unwrap_err(), SERIES);
    }

    #[test]
    fn removing_a_day_or_everything() {
        assert!(remove(SINGLE, Which::Unsaid, NOW).unwrap().is_none());
        assert_eq!(remove(WEEKLY, Which::Unsaid, NOW).unwrap_err(), REPEATS);
        assert!(remove(WEEKLY, Which::All(0), NOW).unwrap().is_none());
        let days = |text: &str| list(text).iter().map(|e| e.0).collect::<Vec<_>>();
        let text = remove(WEEKLY, Which::One(ms(9, 7, 7, 0)), NOW).unwrap().unwrap();
        assert_eq!(days(&text), [ms(9, 22, 8, 0), ms(9, 28, 7, 0)]);
        // A day that was moved doesn't come back at its old time.
        let text = remove(WEEKLY, Which::One(ms(9, 21, 7, 0)), NOW).unwrap().unwrap();
        assert_eq!(days(&text), [ms(9, 7, 7, 0), ms(9, 28, 7, 0)]);
    }

    /// Days and hours without a time zone are the computer's own; run with another TZ to see it hold there.
    #[test]
    fn one_day_changes_without_a_time_zone_too() {
        let local = |d, h| Local.with_ymd_and_hms(2026, 9, d, h, 0, 0).unwrap().timestamp_millis();
        let series = |start: &str| format!("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:d\r\nSUMMARY:Old\r\nDTSTART{start}\r\nRRULE:FREQ=DAILY;COUNT=4\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n");
        for (start, hour) in [(";VALUE=DATE:20260907", 0), (":20260907T090000", 9)] {
            let ics = series(start);
            assert_eq!(read(&ics)[1].repeats, Some(local(8, hour)));
            let text = update(&ics, Which::One(local(8, hour)), &title("New"), NOW).unwrap();
            assert_eq!(read(&text).iter().map(|e| (e.start, e.title.as_str())).collect::<Vec<_>>(), [(local(7, hour), "Old"), (local(8, hour), "New"), (local(9, hour), "Old"), (local(10, hour), "Old")]);
            let text = remove(&ics, Which::One(local(8, hour)), NOW).unwrap().unwrap();
            assert_eq!(read(&text).iter().map(|e| e.start).collect::<Vec<_>>(), [local(7, hour), local(9, hour), local(10, hour)]);
            assert_eq!(update(&ics, Which::One(local(20, hour)), &title("X"), NOW).unwrap_err(), CHANGED);
        }
    }

    #[test]
    fn a_day_added_by_hand_can_be_changed() {
        let ics = WEEKLY.replacen("EXDATE;", "RDATE;TZID=Europe/Berlin:20260909T090000,20260910T090000\r\nEXDATE;", 1);
        assert!(update(&ics, Which::One(ms(9, 10, 7, 0)), &title("X"), NOW).unwrap().contains("RECURRENCE-ID;TZID=Europe/Berlin:20260910T090000"));
        let text = remove(&ics, Which::One(ms(9, 9, 7, 0)), NOW).unwrap().unwrap();
        assert_eq!(remove(&text, Which::One(ms(9, 9, 7, 0)), NOW).unwrap_err(), CHANGED);
        assert_eq!(update(&ics, Which::One(ms(9, 11, 7, 0)), &title("X"), NOW).unwrap_err(), CHANGED);
    }

    #[test]
    fn letters_cut_by_a_line_break_survive() {
        let mut bytes = b"SUMMARY:\xc3".to_vec();
        bytes.extend(b"\r\n \xa7a\r\nX:1\r\n");
        assert_eq!(decode(&bytes).unwrap(), "SUMMARY:ça\r\nX:1\r\n");
        assert!(decode(b"SUMMARY:\xff").is_err());
    }
}
