//! Sets up the user's own sharing server from Settings: the bucket, the Worker (share/worker.js) and its address, over
//! Cloudflare's API. The user makes a Cloudflare token for it; it is used for these requests only and never saved.
//! share/setup.ps1 does the same from a terminal, on a domain of the user's own.
use serde_json::{json, Value};
use std::time::Duration;
use tauri::AppHandle;

const API: &str = "https://api.cloudflare.com/client/v4";
const WORKER: &str = include_str!("../../share/worker.js");
const NAME: &str = "portik-share";
/// What setup.ps1 calls the Worker and the bucket. An account that has them keeps them, so its old links go on working.
const OLD_NAME: &str = "nectar-share";

#[derive(serde::Serialize, Debug, Clone, PartialEq)]
pub struct Account {
    id: String,
    name: String,
}

#[derive(serde::Serialize, Debug, Default)]
pub struct Setup {
    /// Not empty: nothing was done yet, one of these has to be picked.
    accounts: Vec<Account>,
    url: String,
    /// False: everything is in place, but a new address can take some minutes to open.
    open: bool,
}

struct Cloudflare {
    api: String,
    token: String,
    client: reqwest::Client,
}

#[derive(Debug)]
struct Failed {
    status: u16,
    code: u64,
    text: String,
}

impl From<Failed> for String {
    fn from(f: Failed) -> String {
        match (f.status, f.code) {
            (_, 10042) => "R2 bu hesapta açık değil: 2. adımdaki düğmeyle aç, sonra tekrar dene".into(),
            (0, _) => format!("Cloudflare'e ulaşılamadı: {}", f.text),
            (401, _) | (_, 6003 | 6111 | 9109) => "Cloudflare anahtarı kabul etmedi: tam kopyalandığını denetle".into(),
            (403, _) | (_, 10000) => "Anahtarın izinleri eksik: 3. adımdaki düğmeyle yenisini oluştur".into(),
            _ => format!("Cloudflare {}: {}", f.status, f.text),
        }
    }
}

impl Cloudflare {
    fn new(api: &str, token: &str) -> Self {
        Cloudflare { api: api.into(), token: token.into(), client: reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).build().unwrap_or_default() }
    }

    async fn call(&self, method: reqwest::Method, path: &str, body: Option<(String, String)>) -> Result<Value, Failed> {
        let mut request = self.client.request(method, format!("{}{path}", self.api)).bearer_auth(&self.token).timeout(Duration::from_secs(60));
        if let Some((kind, body)) = body {
            request = request.header("content-type", kind).body(body);
        }
        let failed = |e: reqwest::Error| Failed { status: 0, code: 0, text: e.without_url().to_string() };
        let answer = request.send().await.map_err(failed)?;
        let status = answer.status();
        let json: Value = serde_json::from_str(&answer.text().await.map_err(failed)?).unwrap_or(Value::Null);
        if status.is_success() && json["success"] != false {
            return Ok(json["result"].clone());
        }
        let error = &json["errors"][0];
        let text = error["message"].as_str().unwrap_or("").chars().take(200).collect();
        Err(Failed { status: status.as_u16(), code: error["code"].as_u64().unwrap_or(0), text })
    }

    async fn get(&self, path: &str) -> Result<Value, Failed> {
        self.call(reqwest::Method::GET, path, None).await
    }

    async fn send(&self, method: reqwest::Method, path: &str, body: Value) -> Result<Value, Failed> {
        self.call(method, path, Some(("application/json".into(), body.to_string()))).await
    }

    async fn accounts(&self) -> Result<Vec<Account>, Failed> {
        let list = self.get("/accounts?per_page=50").await?;
        Ok(list.as_array().into_iter().flatten().filter_map(|a| Some(Account { id: a["id"].as_str()?.into(), name: a["name"].as_str().unwrap_or("").into() })).collect())
    }

    /// The bucket's name, made if neither the old nor the new one is there.
    async fn bucket(&self, account: &str) -> Result<&'static str, Failed> {
        for name in [OLD_NAME, NAME] {
            match self.get(&format!("/accounts/{account}/r2/buckets/{name}")).await {
                Ok(_) => return Ok(name),
                Err(f) if f.status == 404 => {}
                Err(f) => return Err(f),
            }
        }
        self.send(reqwest::Method::POST, &format!("/accounts/{account}/r2/buckets"), json!({ "name": NAME })).await?;
        Ok(NAME)
    }

    /// Files shared for a day or a week go away on their own. Rules that are already there stay.
    async fn expiry(&self, account: &str, bucket: &str) -> Result<(), Failed> {
        let path = format!("/accounts/{account}/r2/buckets/{bucket}/lifecycle");
        let rules = with_expiry(self.get(&path).await?["rules"].as_array().cloned().unwrap_or_default());
        self.send(reqwest::Method::PUT, &path, json!({ "rules": rules })).await.map(|_| ())
    }

    async fn worker(&self, account: &str, name: &str, key: &str) -> Result<(), Failed> {
        let metadata = json!({
            "main_module": "worker.js",
            "compatibility_date": "2026-01-01",
            "bindings": [
                { "type": "r2_bucket", "name": "BUCKET", "bucket_name": name },
                { "type": "ai", "name": "AI" },
                { "type": "secret_text", "name": "KEY", "text": key },
            ],
        });
        let edge = "portik-worker-upload-7c1f0a";
        let body = format!(
            "--{edge}\r\nContent-Disposition: form-data; name=\"metadata\"\r\nContent-Type: application/json\r\n\r\n{metadata}\r\n\
             --{edge}\r\nContent-Disposition: form-data; name=\"worker.js\"; filename=\"worker.js\"\r\nContent-Type: application/javascript+module\r\n\r\n{WORKER}\r\n--{edge}--\r\n"
        );
        self.call(reqwest::Method::PUT, &format!("/accounts/{account}/workers/scripts/{name}"), Some((format!("multipart/form-data; boundary={edge}"), body))).await.map(|_| ())
    }

    /// The Worker's own domain where it has one, otherwise its free workers.dev address, switched on here.
    async fn address(&self, account: &str, name: &str, before: Option<&str>) -> Result<String, Failed> {
        match self.get(&format!("/accounts/{account}/workers/domains?service={name}")).await {
            Ok(list) => {
                let own = list.as_array().into_iter().flatten().find(|d| d["service"] == name).and_then(|d| d["hostname"].as_str().map(String::from));
                if let Some(host) = own {
                    return Ok(format!("https://{host}"));
                }
            }
            // The token may not see domains. An address that was already in use on one is kept.
            Err(_) => {
                if let Some(url) = before.filter(|u| name == OLD_NAME && !u.ends_with(".workers.dev")) {
                    return Ok(url.into());
                }
            }
        }
        let path = format!("/accounts/{account}/workers/subdomain");
        let taken = match self.get(&path).await {
            Ok(v) => v["subdomain"].as_str().map(String::from),
            Err(f) if f.code == 10007 => None,
            Err(f) => return Err(f),
        };
        let subdomain = match taken {
            Some(s) => s,
            None => {
                let random = crate::agent_api::random_token().ok_or(Failed { status: 0, code: 0, text: "rastgele sayı üretilemedi".into() })?;
                let mine = format!("portik-{}", &random[..10]);
                self.send(reqwest::Method::PUT, &path, json!({ "subdomain": mine })).await?["subdomain"].as_str().map(String::from).unwrap_or(mine)
            }
        };
        self.send(reqwest::Method::POST, &format!("/accounts/{account}/workers/scripts/{name}/subdomain"), json!({ "enabled": true, "previews_enabled": false })).await?;
        Ok(format!("https://{name}.{subdomain}.workers.dev"))
    }

    /// Everything in order. Each step can be repeated, so a set-up that stopped halfway is simply run again.
    async fn set_up(&self, account: &str, key: &str, before: Option<&str>) -> Result<String, Failed> {
        let name = self.bucket(account).await?;
        self.expiry(account, name).await?;
        self.worker(account, name, key).await?;
        self.address(account, name, before).await
    }
}

fn with_expiry(mut rules: Vec<Value>) -> Vec<Value> {
    for (id, prefix, days) in [("one-day", "1/", 1), ("one-week", "7/", 7)] {
        if !rules.iter().any(|r| r["conditions"]["prefix"] == prefix) {
            rules.push(json!({ "id": id, "enabled": true, "conditions": { "prefix": prefix }, "deleteObjectsTransition": { "condition": { "type": "Age", "maxAge": days * 86400 } } }));
        }
    }
    rules
}

/// `account` is empty at first; with several accounts behind the token the answer lists them to pick from.
#[tauri::command]
pub async fn cloudflare_setup(app: AppHandle, token: String, account: String) -> Result<Setup, String> {
    let token = token.trim();
    if token.is_empty() || token.len() > 500 || !token.chars().all(|c| c.is_ascii_graphic()) {
        return Err("Cloudflare anahtarı kabul etmedi: tam kopyalandığını denetle".into());
    }
    let cloudflare = Cloudflare::new(API, token);
    let accounts = cloudflare.accounts().await?;
    let account = match accounts.as_slice() {
        [] => return Err("Anahtarın izinleri eksik: 3. adımdaki düğmeyle yenisini oluştur".into()),
        [only] => only.id.clone(),
        many => match many.iter().find(|a| a.id == account) {
            Some(a) => a.id.clone(),
            None => return Ok(Setup { accounts, ..Default::default() }),
        },
    };
    // The same key again, so another computer that already uses this server is not locked out by a repair from here.
    let before = crate::share::current(&app);
    let key = match &before {
        Some((_, key)) => key.clone(),
        None => crate::agent_api::random_token().ok_or("Anahtar üretilemedi")?,
    };
    let url = cloudflare.set_up(&account, &key, before.as_ref().map(|b| b.0.as_str())).await?;
    let first = before.is_none();
    let translator = crate::translate::route(&app);
    crate::share::save(&app, &url, &key)?;
    // Setting up sharing must not change who translates; only someone with no other service gets the Worker for it.
    if first && translator == "ask" && crate::ask::chosen(&app).is_some() {
        crate::commands::save_setting(app.clone(), "portik-translate-provider".into(), json!("ask"))?;
    }
    for _ in 0..12 {
        if crate::share::answers(&url, &key).await {
            return Ok(Setup { url, open: true, ..Default::default() });
        }
        tokio::time::sleep(Duration::from_secs(5)).await;
    }
    Ok(Setup { url, ..Default::default() })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};

    /// A Cloudflare that knows these paths ("METHOD /path" → status, body) and says 404 to the rest.
    fn fake(known: Vec<(&'static str, u16, &'static str)>) -> (Cloudflare, std::sync::Arc<std::sync::Mutex<Vec<String>>>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let api = format!("http://{}", listener.local_addr().unwrap());
        let seen = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let log = seen.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let (mut text, mut part) = (Vec::new(), [0u8; 8192]);
                loop {
                    let n = stream.read(&mut part).unwrap();
                    text.extend_from_slice(&part[..n]);
                    let end = text.windows(4).position(|w| w == b"\r\n\r\n");
                    let Some(end) = end else { if n == 0 { break } else { continue } };
                    let head = String::from_utf8_lossy(&text[..end]).to_lowercase();
                    let size = head.lines().find_map(|l| l.strip_prefix("content-length: ").and_then(|v| v.parse::<usize>().ok())).unwrap_or(0);
                    if n == 0 || text.len() >= end + 4 + size { break; }
                }
                let text = String::from_utf8_lossy(&text).into_owned();
                let line = text.split(" HTTP").next().unwrap().to_string();
                let (status, body) = known.iter().find(|k| k.0 == line).map_or((404, r#"{"success":false,"errors":[{"code":7,"message":"none"}]}"#), |k| (k.1, k.2));
                write!(stream, "HTTP/1.1 {status} X\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}", body.len()).unwrap();
                log.lock().unwrap().push(text);
            }
        });
        (Cloudflare::new(&api, "t"), seen)
    }

    const OK: &str = r#"{"success":true,"result":{}}"#;

    #[test]
    fn a_new_account_gets_everything() {
        let (cloudflare, seen) = fake(vec![
            ("POST /accounts/a/r2/buckets", 200, OK),
            ("GET /accounts/a/r2/buckets/portik-share/lifecycle", 200, r#"{"success":true,"result":{"rules":[{"id":"mine","conditions":{"prefix":""}}]}}"#),
            ("PUT /accounts/a/r2/buckets/portik-share/lifecycle", 200, OK),
            ("PUT /accounts/a/workers/scripts/portik-share", 200, OK),
            ("GET /accounts/a/workers/domains?service=portik-share", 200, r#"{"success":true,"result":[]}"#),
            ("GET /accounts/a/workers/subdomain", 404, r#"{"success":false,"errors":[{"code":10007,"message":"no subdomain"}]}"#),
            ("PUT /accounts/a/workers/subdomain", 200, r#"{"success":true,"result":{"subdomain":"me"}}"#),
            ("POST /accounts/a/workers/scripts/portik-share/subdomain", 200, OK),
        ]);
        let url = tauri::async_runtime::block_on(cloudflare.set_up("a", "secret-key", None)).unwrap();
        assert_eq!(url, "https://portik-share.me.workers.dev");
        let seen = seen.lock().unwrap();
        let upload = seen.iter().find(|r| r.starts_with("PUT /accounts/a/workers/scripts/portik-share ")).unwrap();
        assert!(upload.contains(r#""text":"secret-key""#) && upload.contains(r#""bucket_name":"portik-share""#) && upload.contains("export default {"));
        let rules = seen.iter().find(|r| r.starts_with("PUT /accounts/a/r2/buckets/portik-share/lifecycle")).unwrap();
        assert!(rules.contains(r#""id":"mine""#) && rules.contains(r#""maxAge":604800"#));
    }

    #[test]
    fn an_older_server_keeps_its_bucket_and_domain() {
        let (cloudflare, _) = fake(vec![
            ("GET /accounts/a/r2/buckets/nectar-share", 200, OK),
            ("GET /accounts/a/r2/buckets/nectar-share/lifecycle", 200, OK),
            ("PUT /accounts/a/r2/buckets/nectar-share/lifecycle", 200, OK),
            ("PUT /accounts/a/workers/scripts/nectar-share", 200, OK),
            ("GET /accounts/a/workers/domains?service=nectar-share", 200, r#"{"success":true,"result":[{"hostname":"ss.example.com","service":"nectar-share"}]}"#),
        ]);
        assert_eq!(tauri::async_runtime::block_on(cloudflare.set_up("a", "k", None)).unwrap(), "https://ss.example.com");
    }

    #[test]
    fn a_closed_r2_is_explained() {
        let (cloudflare, _) = fake(vec![("GET /accounts/a/r2/buckets/nectar-share", 403, r#"{"success":false,"errors":[{"code":10042,"message":"Please enable R2"}]}"#)]);
        let text: String = tauri::async_runtime::block_on(cloudflare.set_up("a", "k", None)).unwrap_err().into();
        assert!(text.starts_with("R2 bu hesapta açık değil"));
    }

    #[test]
    fn expiry_rules_are_added_once() {
        let once = with_expiry(Vec::new());
        assert_eq!(once.len(), 2);
        assert_eq!(with_expiry(once.clone()), once);
    }
}
