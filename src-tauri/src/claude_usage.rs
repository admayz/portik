//! Token totals from Claude Code's local transcripts (~/.claude/projects/*/*.jsonl).
//! These are token counts, not the plan's quota: the quota lives on Anthropic's side and isn't readable here.
use serde::Serialize;
use std::collections::HashMap;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Serialize, Default)]
pub struct Window {
    input: u64,
    output: u64,
    cache_read: u64,
    messages: u32,
}

#[derive(Serialize, Default)]
pub struct Usage {
    last_5h: Window,
    last_24h: Window,
    /// Output+input tokens per hour over the last 5 hours, for a burn-rate readout.
    per_hour_5h: u64,
}

/// "2026-12-06T14:03:11.123Z" -> unix ms (UTC). Only the format Claude Code writes.
pub fn iso_ms(ts: &str) -> Option<i64> {
    let b = ts.as_bytes();
    if b.len() < 19 {
        return None;
    }
    let n = |r: std::ops::Range<usize>| ts.get(r)?.parse::<i64>().ok();
    let (y, m, d, h, mi, s) = (n(0..4)?, n(5..7)?, n(8..10)?, n(11..13)?, n(14..16)?, n(17..19)?);
    // days from civil (Howard Hinnant)
    let y2 = if m <= 2 { y - 1 } else { y };
    let era = y2.div_euclid(400);
    let yoe = y2 - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146097 + doe - 719468;
    let frac = ts.get(19..).and_then(|r| r.strip_prefix('.')).map(|r| r.trim_end_matches('Z')).and_then(|f| f.get(..3.min(f.len()))).and_then(|f| f.parse::<i64>().ok()).unwrap_or(0);
    Some(((days * 86400 + h * 3600 + mi * 60 + s) * 1000) + frac)
}

/// One assistant message with its token counts, as found in a Claude Code transcript, or ai_usage.rs' sum of several.
#[derive(Clone)]
pub struct Msg {
    pub id: String,
    pub ts: i64,
    pub model: String,
    pub input: u64,
    pub cache_write: u64,
    pub output: u64,
    pub cache_read: u64,
    pub session: Option<u64>, // hash of the transcript file name
    pub count: u32,           // the messages it stands for: ai_usage.rs keeps sums
    pub source: String,       // the service it went to
}

type Parsed = (SystemTime, u64, Vec<Msg>); // file modified time, length, its messages

/// Per-file results, so a refresh only re-reads transcripts that changed since the last one.
static FILES: std::sync::Mutex<Option<HashMap<std::path::PathBuf, Parsed>>> = std::sync::Mutex::new(None);

/// Claude Code's folder.
pub fn home() -> Option<std::path::PathBuf> {
    std::env::var_os("USERPROFILE").map(|p| std::path::PathBuf::from(p).join(".claude"))
}

fn session_id(path: &std::path::Path) -> u64 {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    path.file_stem().hash(&mut h);
    h.finish()
}

fn parse_file(text: &str, session: u64) -> Vec<Msg> {
    text.lines()
        .filter(|l| l.contains("\"usage\""))
        .filter_map(|line| {
            let v = serde_json::from_str::<serde_json::Value>(line).ok()?;
            let (id, ts) = (v["message"]["id"].as_str()?, v["timestamp"].as_str().and_then(iso_ms)?);
            let u = &v["message"]["usage"];
            let g = |k: &str| u[k].as_u64().unwrap_or(0);
            let model = v["message"]["model"].as_str().unwrap_or("").to_string();
            Some(Msg { id: id.to_string(), ts, model, input: g("input_tokens"), cache_write: g("cache_creation_input_tokens"), output: g("output_tokens"), cache_read: g("cache_read_input_tokens"), session: Some(session), count: 1, source: "claude-code".into() })
        })
        .collect()
}

/// Every message from transcripts modified after `cutoff`, one per message id (resumed sessions repeat earlier ones).
pub fn collect(cutoff: SystemTime) -> HashMap<String, Msg> {
    let mut seen: HashMap<String, Msg> = HashMap::new();
    let Ok(mut guard) = FILES.lock() else { return seen };
    let cache = guard.get_or_insert_with(HashMap::new);
    let Some(root) = home().map(|h| h.join("projects")) else { return seen };
    let Ok(dirs) = std::fs::read_dir(root) else { return seen };
    for dir in dirs.flatten() {
        let Ok(files) = std::fs::read_dir(dir.path()) else { continue };
        for f in files.flatten() {
            let path = f.path();
            if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                continue;
            }
            let Ok(meta) = f.metadata() else { continue };
            let Ok(modified) = meta.modified() else { continue };
            if modified <= cutoff {
                continue;
            }
            if !cache.get(&path).is_some_and(|c| c.0 == modified && c.1 == meta.len()) {
                let Ok(text) = std::fs::read_to_string(&path) else { continue };
                let parsed = parse_file(&text, session_id(&path));
                cache.insert(path.clone(), (modified, meta.len(), parsed));
            }
            for m in &cache[&path].2 {
                seen.insert(m.id.clone(), m.clone());
            }
        }
    }
    seen
}

fn scan(now_ms: i64) -> Usage {
    let seen = collect(SystemTime::now() - Duration::from_secs(25 * 3600));
    let mut out = Usage::default();
    for m in seen.into_values() {
        let age = now_ms - m.ts;
        for (limit, w) in [(5 * 3600_000, &mut out.last_5h), (24 * 3600_000, &mut out.last_24h)] {
            if (0..limit).contains(&age) {
                w.input += m.input + m.cache_write;
                w.output += m.output;
                w.cache_read += m.cache_read;
                w.messages += 1;
            }
        }
    }
    out.per_hour_5h = (out.last_5h.input + out.last_5h.output) / 5;
    out
}

// ── Detailed stats for the usage window ──────────────────────────────────────────

#[derive(Serialize, Default, Clone)]
pub struct Bucket {
    label: String,
    input: u64,
    cache_write: u64,
    cache_read: u64,
    output: u64,
}

#[derive(Serialize, Default, Clone)]
pub struct ModelRow {
    name: String,
    input: u64,
    cache_write: u64,
    cache_read: u64,
    output: u64,
    messages: u32,
}

/// One service's share of the tokens.
#[derive(Serialize, Default, Clone)]
pub struct Source {
    id: String,
    tokens: u64,
}

#[derive(Serialize, Default)]
pub struct Stats {
    buckets: Vec<Bucket>,
    models: Vec<ModelRow>,
    sources: Vec<Source>,
    messages: u32,
    sessions: u32,
    hourly: bool,
}

/// Groups messages from the last `days` days: hourly for one day, per calendar day otherwise (empty days included
/// so the chart axis has no gaps), plus totals per model and the number of distinct sessions.
pub fn bucket(msgs: impl Iterator<Item = Msg>, now: chrono::DateTime<chrono::Local>, days: u32) -> Stats {
    use chrono::{Duration as D, Timelike};
    let hourly = days <= 1;
    let (start, step, count, fmt): (chrono::DateTime<chrono::Local>, D, usize, &str) = if hourly {
        let top = now.with_minute(0).and_then(|d| d.with_second(0)).and_then(|d| d.with_nanosecond(0)).unwrap_or(now);
        (top - D::hours(23), D::hours(1), 24, "%H:00")
    } else {
        let today = now.date_naive().and_hms_opt(0, 0, 0).and_then(|d| d.and_local_timezone(chrono::Local).single()).unwrap_or(now);
        (today - D::days(days as i64 - 1), D::days(1), days as usize, "%Y-%m-%d")
    };
    let mut out = Stats { hourly, buckets: (0..count).map(|i| Bucket { label: (start + step * i as i32).format(fmt).to_string(), ..Default::default() }).collect(), ..Default::default() };
    let (from, to) = (start.timestamp_millis(), (start + step * count as i32).timestamp_millis());
    let mut models: HashMap<String, ModelRow> = HashMap::new();
    let mut sources: HashMap<String, u64> = HashMap::new();
    let mut sessions = std::collections::HashSet::new();
    for m in msgs {
        if m.ts < from || m.ts >= to || (m.input + m.cache_write + m.cache_read + m.output) == 0 {
            continue;
        }
        let idx = ((m.ts - from) / step.num_milliseconds()) as usize;
        let b = &mut out.buckets[idx.min(count - 1)];
        b.input += m.input;
        b.cache_write += m.cache_write;
        b.cache_read += m.cache_read;
        b.output += m.output;
        let name = if m.model.is_empty() { "?".to_string() } else { m.model.clone() };
        let r = models.entry(name.clone()).or_insert_with(|| ModelRow { name, ..Default::default() });
        r.input += m.input;
        r.cache_write += m.cache_write;
        r.cache_read += m.cache_read;
        r.output += m.output;
        r.messages += m.count;
        out.messages += m.count;
        *sources.entry(m.source).or_default() += m.input + m.cache_write + m.cache_read + m.output;
        sessions.extend(m.session);
    }
    out.sessions = sessions.len() as u32;
    let mut rows: Vec<ModelRow> = models.into_values().collect();
    rows.sort_by_key(|r| std::cmp::Reverse(r.input + r.cache_write + r.cache_read + r.output));
    out.models = rows;
    out.sources = sources.into_iter().map(|(id, tokens)| Source { id, tokens }).collect();
    out.sources.sort_by_key(|s| std::cmp::Reverse(s.tokens));
    out
}

#[tauri::command]
pub fn open_claude_usage_window(app: tauri::AppHandle) {
    crate::on_demand_windows::open(&app, crate::on_demand_windows::CLAUDE_USAGE);
}

#[tauri::command]
pub async fn claude_usage() -> Usage {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
    tauri::async_runtime::spawn_blocking(move || scan(now)).await.unwrap_or_default()
}

// ── Real plan limits ──────────────────────────────────────────────────────────
// Claude Code's own /usage reads these from Anthropic. We use the login Claude Code already stored on this
// computer, send it only to api.anthropic.com, and never log, return or save it. The endpoint is not a documented
// public API, so any failure just becomes a message the widget shows.

#[derive(Serialize, Default, Clone)]
pub struct Limit {
    used_pct: f64,
    resets_at_ms: Option<i64>,
}

#[derive(Serialize, Default, Clone)]
pub struct Limits {
    five_hour: Option<Limit>,
    seven_day: Option<Limit>,
    seven_day_opus: Option<Limit>,
    seven_day_sonnet: Option<Limit>,
    plan: Option<String>,
    error: Option<String>,
}

fn limit_of(v: &serde_json::Value) -> Option<Limit> {
    let used = v.get("utilization")?.as_f64()?;
    Some(Limit { used_pct: used, resets_at_ms: v.get("resets_at").and_then(|r| r.as_str()).and_then(iso_ms) })
}

fn parse_limits(body: &str) -> Limits {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(body) else {
        return Limits { error: Some("Yanıt okunamadı".into()), ..Default::default() };
    };
    Limits {
        five_hour: limit_of(&v["five_hour"]),
        seven_day: limit_of(&v["seven_day"]),
        seven_day_opus: limit_of(&v["seven_day_opus"]),
        seven_day_sonnet: limit_of(&v["seven_day_sonnet"]),
        plan: None,
        error: None,
    }
}

/// (access token, plan name) from Claude Code's login file. Err carries a message safe to show.
fn login(now_ms: i64) -> Result<(String, Option<String>), String> {
    let path = home().map(|h| h.join(".credentials.json")).ok_or("Kullanıcı klasörü bulunamadı")?;
    let text = std::fs::read_to_string(path).map_err(|_| "Claude Code girişi bulunamadı (Claude Code ile bir kez giriş yap)".to_string())?;
    let v: serde_json::Value = serde_json::from_str(&text).map_err(|_| "Giriş dosyası okunamadı".to_string())?;
    let o = &v["claudeAiOauth"];
    let token = o["accessToken"].as_str().ok_or("Claude Code girişi bulunamadı")?.to_string();
    if o["expiresAt"].as_i64().is_some_and(|e| e < now_ms) {
        return Err("Oturum süresi dolmuş: Claude Code'u bir kez aç, kendiliğinden yenilenir".into());
    }
    let plan = o["subscriptionType"].as_str().map(|p| {
        let mut c = p.chars();
        c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
    });
    Ok((token, plan))
}

static LIMITS_CACHE: std::sync::Mutex<Option<(std::time::Instant, Limits)>> = std::sync::Mutex::new(None);

fn fetch_limits(now_ms: i64) -> Limits {
    if let Some((at, cached)) = LIMITS_CACHE.lock().ok().and_then(|g| g.clone()) {
        if at.elapsed() < Duration::from_secs(60) {
            return cached;
        }
    }
    let fail = |msg: String| Limits { error: Some(msg), ..Default::default() };
    let (token, plan) = match login(now_ms) {
        Ok(x) => x,
        Err(e) => return fail(e),
    };
    let client = match reqwest::blocking::Client::builder().timeout(Duration::from_secs(10)).user_agent("portik").build() {
        Ok(c) => c,
        Err(_) => return fail("Bağlantı kurulamadı".into()),
    };
    let resp = client
        .get("https://api.anthropic.com/api/oauth/usage")
        .header("Authorization", format!("Bearer {token}"))
        .header("anthropic-beta", "oauth-2025-04-20")
        .send();
    let out = match resp {
        Ok(r) if r.status().is_success() => {
            let mut l = parse_limits(&r.text().unwrap_or_default());
            l.plan = plan;
            l
        }
        Ok(r) if r.status().as_u16() == 401 => fail("Oturum geçersiz: Claude Code'u bir kez aç".into()),
        Ok(r) if r.status().as_u16() == 429 => {
            // Keep showing the last good numbers instead of an error.
            if let Some((_, cached)) = LIMITS_CACHE.lock().ok().and_then(|g| g.clone()) {
                return cached;
            }
            fail("Çok sık istendi, biraz sonra tekrar denenecek".into())
        }
        Ok(r) => fail(format!("Anthropic yanıtı: {}", r.status().as_u16())),
        Err(_) => fail("Anthropic'e ulaşılamadı".into()),
    };
    if out.error.is_none() {
        if let Ok(mut g) = LIMITS_CACHE.lock() {
            *g = Some((std::time::Instant::now(), out.clone()));
        }
    }
    out
}

pub fn limits_now() -> Limits {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
    fetch_limits(now)
}

#[tauri::command]
pub async fn claude_limits() -> Limits {
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
    tauri::async_runtime::spawn_blocking(move || fetch_limits(now)).await.unwrap_or_default()
}

#[cfg(test)]
mod tests {
    #[test]
    fn parses_claude_timestamps() {
        assert_eq!(super::iso_ms("1970-01-01T00:00:01.500Z"), Some(1500));
        assert_eq!(super::iso_ms("2026-12-05T20:04:53.737Z"), Some(1796501093737));
        assert_eq!(super::iso_ms("garbage"), None);
    }

    fn msg(id: &str, ts: i64, model: &str, input: u64, out: u64, session: u64) -> super::Msg {
        super::Msg { id: id.into(), ts, model: model.into(), input, cache_write: 0, output: out, cache_read: 100, session: Some(session), count: 1, source: "claude-code".into() }
    }

    #[test]
    fn groups_messages_by_day_model_and_session() {
        let now = chrono::Local::now();
        let t = now.timestamp_millis();
        let day = 86_400_000;
        let msgs = vec![msg("a", t, "opus", 10, 5, 1), msg("b", t - 2 * day, "sonnet", 20, 7, 2), msg("c", t - 40 * day, "opus", 99, 99, 3)];
        let s = super::bucket(msgs.into_iter(), now, 7);
        assert_eq!(s.buckets.len(), 7);
        assert!(!s.hourly);
        assert_eq!(s.buckets.iter().map(|b| b.input).sum::<u64>(), 30); // the 40-day-old message is out of range
        assert_eq!(s.buckets.last().unwrap().output, 5);
        assert_eq!((s.sessions, s.messages), (2, 2));
        assert_eq!((s.sources.len(), s.sources[0].tokens), (1, 242));
        assert_eq!(s.models.len(), 2);
        assert_eq!(s.models[0].name, "sonnet"); // largest total first (20+7+100 vs 10+5+100)
    }

    #[test]
    fn one_day_is_hourly() {
        let now = chrono::Local::now();
        let s = super::bucket(vec![msg("a", now.timestamp_millis(), "m", 1, 1, 1)].into_iter(), now, 1);
        assert!(s.hourly);
        assert_eq!(s.buckets.len(), 24);
        assert_eq!(s.buckets.last().unwrap().input, 1);
    }

    #[test]
    fn parses_limits_response() {
        let l = super::parse_limits(r#"{"five_hour":{"utilization":37.0,"resets_at":"2026-12-06T20:00:00.123456+00:00"},"seven_day":{"utilization":12.5,"resets_at":null},"seven_day_opus":null}"#);
        let five = l.five_hour.unwrap();
        assert_eq!(five.used_pct, 37.0);
        assert!(five.resets_at_ms.is_some());
        assert_eq!(l.seven_day.unwrap().resets_at_ms, None);
        assert!(l.seven_day_opus.is_none());
        assert!(super::parse_limits("nope").error.is_some());
    }
}
