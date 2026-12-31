//! The markets widget's prices and its price alerts. Gold, silver and the dollar come from xaus.com, other currencies
//! from open.er-api.com and coins from CoinGecko; none needs a key. One cache serves every widget and the alerts, and
//! with no alert set the alert thread sleeps until one is.
use std::collections::HashMap;
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::AppHandle;

const KEY: &str = "portik-markets";
const OUNCE: f64 = 31.103_476_8;
const CHECK_EVERY: Duration = Duration::from_secs(5 * 60);
/// CoinGecko allows about five calls a minute without a key, so answers are kept.
const FRESH: Duration = Duration::from_secs(60);
const SLOW: Duration = Duration::from_secs(60 * 60);

const METALS: &str = "https://xaus.com/api/v1/spot?currency=TRY&unit=gram&compact=1";
const METAL_HISTORY: &str = "https://xaus.com/api/v1/history?days=2&compact=1";
const FX: &str = "https://open.er-api.com/v6/latest/USD";

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Item {
    /// `gold:gram`, `gold:oz`, `silver:gram`, `silver:oz`, `fx:EUR` or `coin:<CoinGecko id>`.
    pub id: String,
    pub name: String,
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Alert {
    pub id: String,
    /// The name in the user's language, for the card.
    pub name: String,
    pub above: bool,
    pub price: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Config {
    pub items: Vec<Item>,
    #[serde(default)]
    pub alerts: Vec<Alert>,
}

impl Default for Config {
    fn default() -> Self {
        let item = |id: &str, name: &str| Item { id: id.into(), name: name.into() };
        Config {
            items: vec![item("gold:gram", "Gram altın"), item("fx:USD", "USD / TRY"), item("fx:EUR", "EUR / TRY"), item("coin:bitcoin", "Bitcoin"), item("coin:ethereum", "Ethereum")],
            alerts: Vec::new(),
        }
    }
}

#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Quote {
    pub id: String,
    pub price: f64,
    /// `TRY` or `USD`.
    pub currency: &'static str,
    /// Percent over the last day, where the source says.
    pub change: Option<f64>,
}

fn coin(id: &str) -> Option<&str> {
    // The id goes into an address: only what CoinGecko's ids are made of.
    id.strip_prefix("coin:").filter(|c| !c.is_empty() && c.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_' || b == b'.'))
}

/// Reads the wanted prices out of what the sources answered. One that did not answer only leaves its rows out.
fn read(ids: &[String], metals: Option<&Value>, history: Option<&Value>, fx: Option<&Value>, coins: Option<&Value>) -> Vec<Quote> {
    let num = |v: Option<&Value>, path: &str| v.and_then(|v| v.pointer(path)).and_then(Value::as_f64).filter(|n| n.is_finite() && *n > 0.0);
    let lira = num(metals, "/fx_rate").or_else(|| num(fx, "/rates/TRY"));
    // The gold ounce against the last close before its own day.
    let gold_change = || {
        let now = num(metals, "/spot_usd_oz")?;
        let points = history?.get("points")?.as_array()?;
        let today = metals?.get("price_as_of").and_then(Value::as_str).and_then(|s| s.get(..10));
        let before = points.iter().rev().find(|p| today.is_none() || p["d"].as_str() < today)?["c"].as_f64().filter(|c| *c > 0.0)?;
        Some((now / before - 1.0) * 100.0)
    };
    ids.iter()
        .filter_map(|id| {
            let (price, currency, change) = match id.as_str() {
                "gold:gram" => (num(metals, "/xau/price")?, "TRY", gold_change()),
                "gold:oz" => (num(metals, "/spot_usd_oz")?, "USD", gold_change()),
                "silver:gram" => (num(metals, "/silver_usd_oz")? * lira? / OUNCE, "TRY", None),
                "silver:oz" => (num(metals, "/silver_usd_oz")?, "USD", None),
                "fx:USD" => (lira?, "TRY", None),
                other => match other.strip_prefix("fx:") {
                    // Both against the dollar from one source, so the pair is consistent.
                    Some(code) => (num(fx, "/rates/TRY")? / num(fx, &format!("/rates/{code}"))?, "TRY", None),
                    None => {
                        let c = coins?.get(coin(other)?)?;
                        (num(Some(c), "/usd")?, "USD", c.get("usd_24h_change").and_then(Value::as_f64))
                    }
                },
            };
            Some(Quote { id: id.clone(), price, currency, change })
        })
        .collect()
}

static CACHE: Mutex<Option<HashMap<String, (Instant, Value)>>> = Mutex::new(None);

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().timeout(Duration::from_secs(15)).user_agent("Portik").build().map_err(|e| e.to_string())
}

/// The answer of `url`, from the cache while it is younger than `keep`. An old answer is better than none for a
/// moment's trouble, but not for longer: an alert must not ring on yesterday's price.
async fn get(url: String, keep: Duration) -> Option<Value> {
    let cached = CACHE.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_default().get(&url).cloned();
    if let Some((at, v)) = &cached {
        if at.elapsed() < keep {
            return Some(v.clone());
        }
    }
    let answer = async { serde_json::from_slice::<Value>(&client().ok()?.get(&url).send().await.ok()?.error_for_status().ok()?.bytes().await.ok()?).ok() }.await;
    match answer {
        Some(v) => {
            CACHE.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_default().insert(url, (Instant::now(), v.clone()));
            Some(v)
        }
        None => cached.filter(|(at, _)| at.elapsed() < keep * 5).map(|(_, v)| v),
    }
}

async fn quotes(ids: &[String]) -> Vec<Quote> {
    let any = |test: fn(&str) -> bool| ids.iter().any(|i| test(i));
    let metal = any(|i| i.starts_with("gold:") || i.starts_with("silver:") || i == "fx:USD");
    let metals = if metal { get(METALS.into(), FRESH).await } else { None };
    let history = if any(|i| i.starts_with("gold:")) { get(METAL_HISTORY.into(), SLOW).await } else { None };
    // Also stands in for the dollar when the metals source is down.
    let fx = if any(|i| i.starts_with("fx:") && i != "fx:USD") || (metals.is_none() && any(|i| i == "fx:USD" || i == "silver:gram")) { get(FX.into(), SLOW).await } else { None };
    let mut names: Vec<&str> = ids.iter().filter_map(|i| coin(i)).collect();
    names.sort_unstable();
    names.dedup();
    let coins = if names.is_empty() { None } else { get(format!("https://api.coingecko.com/api/v3/simple/price?ids={}&vs_currencies=usd&include_24hr_change=true", names.join(",")), FRESH).await };
    read(ids, metals.as_ref(), history.as_ref(), fx.as_ref(), coins.as_ref())
}

// ----- What the widget asks -----

static SAVING: Mutex<()> = Mutex::new(());
static DIRTY: Mutex<bool> = Mutex::new(false);
static WAKE: Condvar = Condvar::new();

fn config(app: &AppHandle) -> Config {
    crate::utils::get_setting_str(app, KEY).and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

fn save(app: &AppHandle, config: &Config) -> Result<(), String> {
    let json = serde_json::to_string(config).map_err(|e| e.to_string())?;
    crate::commands::save_setting(app.clone(), KEY.into(), json.into())?;
    *DIRTY.lock().unwrap_or_else(|e| e.into_inner()) = true;
    WAKE.notify_all();
    Ok(())
}

#[derive(Serialize)]
pub struct Board {
    config: Config,
    quotes: Vec<Quote>,
}

#[tauri::command]
pub async fn markets_get(app: AppHandle) -> Board {
    let config = config(&app);
    let ids: Vec<String> = config.items.iter().map(|i| i.id.clone()).collect();
    Board { quotes: quotes(&ids).await, config }
}

#[tauri::command]
pub fn markets_save(app: AppHandle, config: Config) -> Result<(), String> {
    let _one = SAVING.lock().unwrap_or_else(|e| e.into_inner());
    save(&app, &config)
}

#[derive(Serialize)]
pub struct Coin {
    id: String,
    name: String,
    symbol: String,
}

fn found(answer: &Value) -> Vec<Coin> {
    let text = |c: &Value, k: &str| c.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
    answer
        .get("coins")
        .and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .map(|c| Coin { id: format!("coin:{}", text(c, "id")), name: text(c, "name"), symbol: text(c, "symbol") })
                .filter(|c| coin(&c.id).is_some() && !c.name.is_empty())
                .take(8)
                .collect()
        })
        .unwrap_or_default()
}

#[tauri::command]
pub async fn markets_search(query: String) -> Result<Vec<Coin>, String> {
    let url = reqwest::Url::parse_with_params("https://api.coingecko.com/api/v3/search", [("query", query.trim())]).map_err(|e| e.to_string())?;
    let answer = get(url.to_string(), SLOW).await.ok_or("offline")?;
    Ok(found(&answer))
}

// ----- Alerts -----

fn reached(alert: &Alert, quotes: &[Quote]) -> Option<Quote> {
    quotes.iter().find(|q| q.id == alert.id && if alert.above { q.price >= alert.price } else { q.price <= alert.price }).cloned()
}

/// A price as the language writes it: `4.250,50 ₺` or `$4,250.50`. Coins under one keep six places.
fn written(price: f64, currency: &str, comma: bool) -> String {
    let digits = format!("{price:.*}", if price < 1.0 { 6 } else { 2 });
    let (whole, part) = digits.split_once('.').unwrap_or((&digits, ""));
    let (group, point) = if comma { ('.', ',') } else { (',', '.') };
    let mut out = String::new();
    for (i, c) in whole.chars().enumerate() {
        if i > 0 && (whole.len() - i) % 3 == 0 {
            out.push(group);
        }
        out.push(c);
    }
    out.push(point);
    out.push_str(part);
    if currency == "TRY" { format!("{out} ₺") } else { format!("${out}") }
}

/// Rings what has been reached and takes it off the list: an alert rings once.
async fn check(app: &AppHandle) {
    let ids: Vec<String> = config(app).alerts.iter().map(|a| a.id.clone()).collect();
    let quotes = quotes(&ids).await;
    let due: Vec<(Alert, Quote)> = {
        let _one = SAVING.lock().unwrap_or_else(|e| e.into_inner());
        // Read again: the list may have changed while the prices were on their way.
        let mut config = config(app);
        let due: Vec<(Alert, Quote)> = config.alerts.iter().filter_map(|a| Some((a.clone(), reached(a, &quotes)?))).collect();
        if due.is_empty() {
            return;
        }
        config.alerts.retain(|a| !due.iter().any(|(d, _)| d == a));
        // Not saved, not rung: it would ring again every few minutes.
        if save(app, &config).is_err() {
            return;
        }
        due
    };
    // The same signs as the widget, whose `uiLocale()` is Turkish or British English.
    let comma = crate::i18n::language(app) == "tr";
    for (alert, quote) in due {
        let way = crate::i18n::tr(app, if alert.above { "alerts.priceAbove" } else { "alerts.priceBelow" });
        let body = format!("{} · {}", written(quote.price, quote.currency, comma), way.replace("{price}", &written(alert.price, quote.currency, comma)));
        crate::reminders::show(app, "alerts.markets", &alert.name, &body, None);
    }
    crate::reminders::beep();
}

pub fn start(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        // The notch has to be there to show a card.
        std::thread::sleep(Duration::from_secs(30));
        loop {
            let waiting = !config(&app).alerts.is_empty();
            if waiting {
                tauri::async_runtime::block_on(check(&app));
            }
            let mut dirty = DIRTY.lock().unwrap_or_else(|e| e.into_inner());
            if !*dirty {
                dirty = if waiting {
                    WAKE.wait_timeout(dirty, CHECK_EVERY).map(|(g, _)| g).unwrap_or_else(|e| e.into_inner().0)
                } else {
                    WAKE.wait(dirty).unwrap_or_else(|e| e.into_inner())
                };
            }
            *dirty = false;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn ids(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn reads_every_kind() {
        let metals = json!({ "xau": { "price": 4000.0 }, "spot_usd_oz": 3030.0, "silver_usd_oz": 31.1034768, "fx_rate": 40.0, "price_as_of": "2026-12-31T10:00:00Z" });
        let history = json!({ "points": [{ "d": "2026-12-30", "c": 3000.0 }, { "d": "2026-12-31", "c": 3030.0 }] });
        let fx = json!({ "rates": { "TRY": 40.0, "EUR": 0.8 } });
        let coins = json!({ "bitcoin": { "usd": 90000.0, "usd_24h_change": -1.5 } });
        let q = read(&ids(&["gold:gram", "gold:oz", "silver:gram", "fx:USD", "fx:EUR", "coin:bitcoin", "coin:none"]), Some(&metals), Some(&history), Some(&fx), Some(&coins));
        let got: Vec<(&str, f64, &str)> = q.iter().map(|q| (q.id.as_str(), q.price, q.currency)).collect();
        assert_eq!(got, [("gold:gram", 4000.0, "TRY"), ("gold:oz", 3030.0, "USD"), ("silver:gram", 40.0, "TRY"), ("fx:USD", 40.0, "TRY"), ("fx:EUR", 50.0, "TRY"), ("coin:bitcoin", 90000.0, "USD")]);
        assert!((q[1].change.unwrap() - 1.0).abs() < 1e-9);
        assert_eq!(q[5].change, Some(-1.5));
    }

    #[test]
    fn a_silent_source_only_drops_its_rows() {
        let fx = json!({ "rates": { "TRY": 40.0 } });
        let q = read(&ids(&["gold:gram", "fx:USD", "coin:bitcoin"]), None, None, Some(&fx), None);
        assert_eq!(q.len(), 1);
        assert_eq!(q[0].id, "fx:USD");
    }

    #[test]
    fn alerts_and_their_words() {
        let q = [Quote { id: "gold:gram".into(), price: 4000.0, currency: "TRY", change: None }];
        let alert = |above, price| Alert { id: "gold:gram".into(), name: "Gram altın".into(), above, price };
        assert!(reached(&alert(true, 4000.0), &q).is_some());
        assert!(reached(&alert(true, 4001.0), &q).is_none());
        assert!(reached(&alert(false, 4000.0), &q).is_some());
        assert!(reached(&alert(false, 3999.0), &q).is_none());
        assert_eq!(written(1234567.5, "TRY", true), "1.234.567,50 ₺");
        assert_eq!(written(999.0, "USD", false), "$999.00");
        assert_eq!(written(0.000123, "USD", false), "$0.000123");
    }

    #[test]
    fn only_safe_coin_ids() {
        assert_eq!(coin("coin:wrapped-bitcoin"), Some("wrapped-bitcoin"));
        for bad in ["coin:", "coin:a&b", "coin:a,b", "coin:a b", "fx:USD"] {
            assert_eq!(coin(bad), None, "{bad}");
        }
        assert_eq!(found(&json!({ "coins": [{ "id": "a&b", "name": "x" }, { "id": "sol", "name": "Solana", "symbol": "SOL" }] })).len(), 1);
    }
}
