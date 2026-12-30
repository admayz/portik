//! How much of each AI service the user added has been used. Two sources: what the service itself reports to a normal
//! key (a balance, a limit), and the tokens of the requests Portik sent, counted from the answers. Most services report
//! nothing to a normal key; `REPORTS` names the ones that do. Only counts are kept in `ai-usage.json`: no text, no key.
use crate::ai::{client, send, Access};
use crate::claude_usage::{bucket, collect, iso_ms, Msg, Stats};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime};

/// Claude Code's own login and transcripts on this computer; not one of ai.rs' services.
const CLAUDE_CODE: &str = "claude-code";
/// OpenAI, Claude, MiniMax and Mistral only tell an administrator's key; the others document nothing.
const REPORTS: [&str; 5] = ["openrouter", "deepseek", "moonshot", "deepl", "groq"];

const HOUR: i64 = 3_600_000;
const KEEP: i64 = 121 * 24 * HOUR;
/// What a service says is asked again after this long.
const FRESH: Duration = Duration::from_secs(300);

/// The tokens one model of a service used within one hour.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
struct Entry {
    hour: i64,
    provider: String,
    model: String,
    requests: u32,
    input: u64,
    cache_write: u64,
    cache_read: u64,
    output: u64,
}

/// Groq's daily requests for one model, from the last answer.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Daily {
    limit: f64,
    remaining: f64,
    until: i64,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Kept {
    hours: Vec<Entry>,
    groq: BTreeMap<String, Daily>,
}

struct State {
    kept: Kept,
    file: Option<PathBuf>,
}

static STATE: Mutex<Option<State>> = Mutex::new(None);
static SAID: Mutex<Option<HashMap<&'static str, (Instant, Account)>>> = Mutex::new(None);

pub fn load(data_dir: Option<PathBuf>) {
    let mut file = data_dir.map(|d| d.join("ai-usage.json"));
    let kept = file.as_deref().map(crate::usage::read_checked).unwrap_or_else(|| Ok(Default::default())).unwrap_or_else(|_| {
        file = None; // could not open it: keep this run in memory only
        Default::default()
    });
    if let Ok(mut s) = STATE.lock() {
        *s = Some(State { kept, file });
    }
}

fn change(edit: impl FnOnce(&mut Kept)) {
    let Ok(mut guard) = STATE.lock() else { return };
    let Some(state) = guard.as_mut() else { return };
    edit(&mut state.kept);
    if let Some(file) = &state.file {
        crate::usage::write(file, &state.kept);
    }
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

// ── Counting Portik's own requests ───────────────────────────────────────────────

/// The tokens in an answer. OpenAI's format counts cached input within the input, Claude's beside it.
fn tokens(service: &str, answer: &Value) -> Entry {
    let u = &answer["usage"];
    let n = |v: &Value| v.as_u64().unwrap_or(0);
    if service == "claude" {
        return Entry { input: n(&u["input_tokens"]), cache_write: n(&u["cache_creation_input_tokens"]), cache_read: n(&u["cache_read_input_tokens"]), output: n(&u["output_tokens"]), ..Default::default() };
    }
    let all = n(&u["prompt_tokens"]);
    // DeepSeek and Kimi have names of their own for it.
    let cached = [&u["prompt_tokens_details"]["cached_tokens"], &u["prompt_cache_hit_tokens"], &u["cached_tokens"]].into_iter().map(n).max().unwrap_or(0).min(all);
    Entry { input: all - cached, cache_read: cached, output: n(&u["completion_tokens"]), ..Default::default() }
}

fn add(kept: &mut Kept, entry: Entry, now: i64) {
    let entry = Entry { hour: now - now.rem_euclid(HOUR), requests: 1, ..entry };
    kept.hours.retain(|e| e.hour > now - KEEP);
    match kept.hours.iter_mut().find(|e| e.hour == entry.hour && e.provider == entry.provider && e.model == entry.model) {
        Some(e) => {
            e.requests += 1;
            e.input += entry.input;
            e.cache_write += entry.cache_write;
            e.cache_read += entry.cache_read;
            e.output += entry.output;
        }
        None => kept.hours.push(entry),
    }
}

pub fn count(service: &str, model: &str, answer: &Value) {
    let entry = Entry { provider: service.into(), model: model.into(), ..tokens(service, answer) };
    change(|kept| add(kept, entry, now_ms()));
}

/// OpenCode reports each step of an answer in an event of its own.
fn opencode_tokens(events: &str) -> Entry {
    let mut sum = Entry::default();
    for event in events.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()).filter(|e| e["type"] == "step_finish") {
        let t = &event["part"]["tokens"];
        let n = |v: &Value| v.as_u64().unwrap_or(0);
        sum.input += n(&t["input"]);
        sum.output += n(&t["output"]) + n(&t["reasoning"]);
        sum.cache_read += n(&t["cache"]["read"]);
        sum.cache_write += n(&t["cache"]["write"]);
    }
    sum
}

pub fn count_opencode(model: &str, events: &str) {
    let entry = Entry { provider: "opencode".into(), model: model.into(), ..opencode_tokens(events) };
    change(|kept| add(kept, entry, now_ms()));
}

/// "2m59.56s", "1h0m3s" or "640ms" in milliseconds.
fn span_ms(text: &str) -> Option<i64> {
    let (mut total, mut number, mut rest) = (0.0, String::new(), text);
    while let Some(c) = rest.chars().next() {
        if c.is_ascii_digit() || c == '.' {
            number.push(c);
            rest = &rest[1..];
            continue;
        }
        let (unit, size) = [("ms", 1.0), ("d", 86_400_000.0), ("h", 3_600_000.0), ("m", 60_000.0), ("s", 1000.0)].into_iter().find(|(u, _)| rest.starts_with(u))?;
        total += number.parse::<f64>().ok()? * size;
        number.clear();
        rest = &rest[unit.len()..];
    }
    (number.is_empty() && !text.is_empty()).then_some(total as i64)
}

fn daily(header: impl Fn(&str) -> Option<String>, now: i64) -> Option<Daily> {
    let number = |name: &str| header(name)?.parse::<f64>().ok();
    Some(Daily { limit: number("x-ratelimit-limit-requests")?, remaining: number("x-ratelimit-remaining-requests")?, until: now + span_ms(&header("x-ratelimit-reset-requests")?)? })
}

/// Groq says how many of the day's requests are left, but only beside an answer.
pub fn hear_groq(headers: &reqwest::header::HeaderMap, model: &str) {
    let header = |name: &str| headers.get(name)?.to_str().ok().map(String::from);
    if let Some(d) = daily(header, now_ms()) {
        change(|kept| drop(kept.groq.insert(model.into(), d)));
    }
}

// ── What a service reports itself ────────────────────────────────────────────────

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Money {
    amount: f64,
    currency: String,
}

/// `kind`: "characters", "free" (OpenRouter's free models), "requests" (Groq) or "budget" (dollars).
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Meter {
    kind: &'static str,
    /// The model it is for, where each has its own.
    model: Option<String>,
    used: f64,
    /// None: no limit is set.
    limit: Option<f64>,
    resets_at_ms: Option<i64>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Account {
    /// Whether the service tells a normal key anything at all.
    reports: bool,
    balance: Vec<Money>,
    spent_today: Option<f64>,
    spent_month: Option<f64>,
    meters: Vec<Meter>,
    error: Option<String>,
}

fn openrouter(body: &Value, now: i64) -> Account {
    let d = &body["data"];
    let mut meters = Vec::new();
    if let (Some(limit), Some(left)) = (d["limit"].as_f64(), d["limit_remaining"].as_f64()) {
        meters.push(Meter { kind: "budget", model: None, used: (limit - left).max(0.0), limit: Some(limit), resets_at_ms: None });
    }
    let free = &d["free_model_daily_requests"];
    if let (Some(used), Some(limit)) = (free["used"].as_f64(), free["limit"].as_f64()) {
        if used > 0.0 || d["is_free_tier"] == true {
            meters.push(Meter { kind: "free", model: None, used, limit: Some(limit), resets_at_ms: Some((now.div_euclid(24 * HOUR) + 1) * 24 * HOUR) });
        }
    }
    Account { spent_today: d["usage_daily"].as_f64(), spent_month: d["usage_monthly"].as_f64(), meters, ..Default::default() }
}

fn deepseek(body: &Value) -> Account {
    let money = |b: &Value| Some(Money { amount: b["total_balance"].as_str()?.parse().ok()?, currency: b["currency"].as_str()?.into() });
    Account { balance: body["balance_infos"].as_array().into_iter().flatten().filter_map(money).collect(), ..Default::default() }
}

fn moonshot(body: &Value) -> Account {
    let money = |amount| Money { amount, currency: "USD".into() };
    Account { balance: body["data"]["available_balance"].as_f64().map(money).into_iter().collect(), ..Default::default() }
}

fn deepl(body: &Value) -> Account {
    // DeepL writes "no limit" as this number.
    const NO_LIMIT: f64 = 1e12;
    let limit = body["character_limit"].as_f64().filter(|l| *l < NO_LIMIT);
    let meter = |used| Meter { kind: "characters", model: None, used, limit, resets_at_ms: body["end_time"].as_str().and_then(iso_ms) };
    Account { meters: body["character_count"].as_f64().map(meter).into_iter().collect(), ..Default::default() }
}

fn groq(kept: &Kept, now: i64) -> Account {
    // Once the time is over the number says nothing any more.
    let current = kept.groq.iter().filter(|(_, d)| d.until > now);
    Account { meters: current.map(|(model, d)| Meter { kind: "requests", model: Some(model.clone()), used: (d.limit - d.remaining).max(0.0), limit: Some(d.limit), resets_at_ms: Some(d.until) }).collect(), ..Default::default() }
}

async fn ask(access: &Access) -> Result<Account, crate::ai::Refused> {
    let path = match access.id {
        "openrouter" => "key",
        "deepseek" => "user/balance",
        "moonshot" => "users/me/balance",
        _ => "usage",
    };
    let body = send(access, client().get(format!("{}/{path}", access.url)), 15).await?;
    Ok(match access.id {
        "openrouter" => openrouter(&body, now_ms()),
        "deepseek" => deepseek(&body),
        "moonshot" => moonshot(&body),
        _ => deepl(&body),
    })
}

/// A key was added, changed or removed.
pub fn forget_said(id: &str) {
    // Groq's numbers belong to the account behind the old key.
    if id == "groq" {
        change(|kept| kept.groq.clear());
    }
    if let Ok(mut said) = SAID.lock() {
        said.get_or_insert_default().remove(id);
    }
}

#[tauri::command]
pub async fn usage_account(provider: String, fresh: bool) -> Account {
    let Some(id) = REPORTS.into_iter().find(|id| *id == provider) else { return Account::default() };
    if id == "groq" {
        let said = STATE.lock().ok().and_then(|s| s.as_ref().map(|s| groq(&s.kept, now_ms()))).unwrap_or_default();
        return Account { reports: true, ..said };
    }
    let last = SAID.lock().ok().and_then(|said| said.as_ref()?.get(id).cloned());
    if let Some((at, account)) = &last {
        if at.elapsed() < if fresh { Duration::from_secs(10) } else { FRESH } {
            return account.clone();
        }
    }
    let Some(access) = tauri::async_runtime::spawn_blocking(move || crate::ai::access(id)).await.ok().flatten() else { return Account { reports: true, ..Default::default() } };
    match ask(&access).await {
        Ok(account) => {
            let account = Account { reports: true, ..account };
            if let Ok(mut said) = SAID.lock() {
                said.get_or_insert_default().insert(id, (Instant::now(), account.clone()));
            }
            account
        }
        // A short break in the connection: the last numbers are still better than an error.
        Err(r) if r.status != 401 && r.status != 403 && last.is_some() => last.map(|(_, account)| account).unwrap_or_default(),
        Err(r) => Account { reports: true, error: Some(r.into()), ..Default::default() },
    }
}

// ── The services and their tokens ────────────────────────────────────────────────

fn messages(entries: &[Entry], provider: Option<&str>) -> Vec<Msg> {
    entries.iter().filter(|e| provider.is_none_or(|p| p == e.provider)).map(|e| Msg {
        id: String::new(), ts: e.hour, model: e.model.clone(), input: e.input, cache_write: e.cache_write, output: e.output, cache_read: e.cache_read, session: None, count: e.requests, source: e.provider.clone(),
    }).collect()
}

fn own(provider: Option<&str>) -> Vec<Msg> {
    STATE.lock().ok().and_then(|s| s.as_ref().map(|s| messages(&s.kept.hours, provider))).unwrap_or_default()
}

#[derive(Serialize)]
pub struct Service {
    id: String,
    /// Tokens that went through Portik in the last 24 hours, and in how many requests.
    tokens: u64,
    requests: u32,
}

/// Claude Code, where it is used on this computer, and every service with a key.
#[tauri::command]
pub async fn usage_services() -> Vec<Service> {
    let ids = tauri::async_runtime::spawn_blocking(|| {
        let code = crate::claude_usage::home().is_some_and(|h| h.join(".credentials.json").is_file() || h.join("projects").is_dir());
        code.then_some(CLAUDE_CODE).into_iter().chain(crate::ask::ready()).collect::<Vec<_>>()
    }).await.unwrap_or_default();
    let from = now_ms() - 24 * HOUR;
    ids.into_iter().map(|id| {
        let day = own(Some(id)).into_iter().filter(|m| m.ts > from);
        let (tokens, requests) = day.fold((0, 0), |(t, r), m| (t + m.input + m.cache_write + m.cache_read + m.output, r + m.count));
        Service { id: id.into(), tokens, requests }
    }).collect()
}

/// `provider`: one service, or "all".
#[tauri::command]
pub async fn usage_stats(provider: String, days: u32) -> Stats {
    let days = days.clamp(1, 120);
    tauri::async_runtime::spawn_blocking(move || {
        let all = provider == "all";
        let mut msgs = if provider == CLAUDE_CODE { Vec::new() } else { own((!all).then_some(provider.as_str())) };
        if all || provider == CLAUDE_CODE {
            msgs.extend(collect(SystemTime::now() - Duration::from_secs((days as u64 + 1) * 86_400)).into_values());
        }
        bucket(msgs.into_iter(), chrono::Local::now(), days)
    })
    .await
    .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::tests::{service, wait};
    use serde_json::json;

    #[test]
    fn cached_input_is_counted_once() {
        let t = tokens("openai", &json!({ "usage": { "prompt_tokens": 100, "completion_tokens": 7, "prompt_tokens_details": { "cached_tokens": 60 } } }));
        assert_eq!((t.input, t.cache_read, t.output), (40, 60, 7));
        assert_eq!(tokens("deepseek", &json!({ "usage": { "prompt_tokens": 10, "prompt_cache_hit_tokens": 4 } })).input, 6);
        let c = tokens("claude", &json!({ "usage": { "input_tokens": 5, "cache_read_input_tokens": 9, "cache_creation_input_tokens": 2, "output_tokens": 3 } }));
        assert_eq!((c.input, c.cache_read, c.cache_write, c.output), (5, 9, 2, 3));
        assert_eq!(tokens("custom", &json!({ "choices": [] })), Entry::default());
    }

    #[test]
    fn opencode_steps_add_up() {
        let raw = "{\"type\":\"step_finish\",\"part\":{\"tokens\":{\"input\":10,\"output\":2,\"reasoning\":1,\"cache\":{\"read\":5,\"write\":0}}}}\nnot json\n{\"type\":\"step_finish\",\"part\":{\"tokens\":{\"input\":1,\"output\":1}}}";
        let t = opencode_tokens(raw);
        assert_eq!((t.input, t.output, t.cache_read), (11, 4, 5));
    }

    #[test]
    fn one_row_per_hour_and_model_and_the_old_ones_go() {
        let now = 1_796_500_000_000;
        let one = |model: &str| Entry { provider: "groq".into(), model: model.into(), input: 5, ..Default::default() };
        let mut kept = Kept { hours: vec![Entry { hour: now - KEEP - 1, ..one("old") }], ..Default::default() };
        for model in ["a", "a", "b"] {
            add(&mut kept, one(model), now);
        }
        assert_eq!(kept.hours.iter().map(|e| (e.model.as_str(), e.requests, e.input)).collect::<Vec<_>>(), [("a", 2, 10), ("b", 1, 5)]);
        assert_eq!(kept.hours[0].hour % HOUR, 0);
        assert_eq!(messages(&kept.hours, Some("gemini")).len(), 0);
    }

    #[test]
    fn groq_days_are_read_from_the_headers() {
        assert_eq!(span_ms("2m59.56s"), Some(179_560));
        assert_eq!(span_ms("1h0m1s"), Some(3_601_000));
        assert_eq!(span_ms("640ms"), Some(640));
        assert_eq!((span_ms(""), span_ms("7"), span_ms("5 apples")), (None, None, None));
        let header = |name: &str| Some(match name { "x-ratelimit-limit-requests" => "1000", "x-ratelimit-remaining-requests" => "990", _ => "10s" }.to_string());
        let d = daily(header, 1000).unwrap();
        assert_eq!(d, Daily { limit: 1000.0, remaining: 990.0, until: 11_000 });
        let kept = Kept { groq: BTreeMap::from([("m".to_string(), d)]), ..Default::default() };
        assert_eq!(groq(&kept, 5000).meters[0].used, 10.0);
        assert!(groq(&kept, 12_000).meters.is_empty());
    }

    #[test]
    fn each_service_is_read_in_its_own_words() {
        let (url, got) = service(vec![
            (200, r#"{"data":{"limit":100,"limit_remaining":74.5,"usage_daily":0.5,"usage_monthly":25.5,"is_free_tier":false,"free_model_daily_requests":{"used":12,"limit":50,"remaining":38}}}"#),
            (200, r#"{"is_available":true,"balance_infos":[{"currency":"USD","total_balance":"11.20"}]}"#),
            (200, r#"{"code":0,"data":{"available_balance":49.5}}"#),
            (200, r#"{"character_count":1200,"character_limit":1000000000000,"end_time":"2026-12-31T00:00:00Z"}"#),
            (401, "{}"),
        ]);
        let mut said = ["openrouter", "deepseek", "moonshot", "deepl", "deepseek"].map(|id| wait(ask(&Access { id, url: url.clone(), key: "k".into() }))).into_iter();
        let mut next = || said.next().unwrap();
        let o = next().unwrap_or_default();
        assert_eq!((o.spent_month, o.meters.len(), o.meters[0].used, o.meters[1].used), (Some(25.5), 2, 25.5, 12.0));
        assert_eq!(next().unwrap_or_default().balance, [Money { amount: 11.2, currency: "USD".into() }]);
        assert_eq!(next().unwrap_or_default().balance[0].amount, 49.5);
        let d = next().unwrap_or_default();
        assert_eq!((d.meters[0].used, d.meters[0].limit), (1200.0, None));
        assert!(d.meters[0].resets_at_ms.is_some());
        assert!(next().is_err());
        let requests = got.join().unwrap();
        let paths: Vec<&str> = requests.iter().map(|r| r.split(' ').nth(1).unwrap()).collect();
        assert_eq!(paths, ["/key", "/user/balance", "/users/me/balance", "/usage", "/user/balance"]);
    }
}
