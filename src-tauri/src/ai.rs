//! The AI services a question or a translation can go to with the user's own key. Most speak OpenAI's chat format;
//! Claude has its own. A key is kept in Windows' credential store, sent only to its own service, and never logged
//! or shown again; it leaves only in a transfer file locked with a password (transfer.rs). OpenCode, the program, is in ask.rs.
use serde_json::{json, Value};
use std::time::Duration;

/// `custom`: any other service with OpenAI's chat format. `deepl` only translates (deepl.rs).
pub const IDS: [&str; 15] = ["openrouter", "gemini", "openai", "claude", "groq", "mistral", "nvidia", "deepseek", "moonshot", "minimax", "zai", "ollama", "lmstudio", "deepl", "custom"];

/// Programs that run a model on this computer: no key.
const LOCAL: [&str; 2] = ["ollama", "lmstudio"];

const MAX_HISTORY: usize = 60_000;

/// One thing said in a conversation, by the user (`me`) or by the model.
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct Turn {
    pub me: bool,
    pub text: String,
    /// JPEG pictures that go with a question, in base64.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub pictures: Vec<String>,
}

const MAX_PICTURES: usize = 4;
const MAX_PICTURE: usize = 4 * 1024 * 1024;

/// Only JPEG data of a sensible size is passed on.
pub fn check_pictures(turns: &[Turn]) -> Result<(), String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let all: Vec<&String> = turns.iter().flat_map(|t| &t.pictures).collect();
    if all.len() > MAX_PICTURES {
        return Err("Bir konuşmada en çok 4 resim gönderilebilir".into());
    }
    let good = |p: &String| p.len() <= MAX_PICTURE && STANDARD.decode(p).is_ok_and(|bytes| bytes.starts_with(&[0xff, 0xd8]));
    if all.into_iter().all(good) { Ok(()) } else { Err("Resim okunamadı ya da çok büyük".into()) }
}

/// Where requests go and the key for it. Kept together, so a key can't end up at another address.
#[derive(Clone)]
pub struct Access {
    pub id: &'static str,
    pub url: String,
    pub key: String,
}

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct Model {
    pub id: String,
    pub name: String,
    /// Whether it accepts pictures, where the service says so.
    pub images: Option<bool>,
}

fn base(id: &str, key: &str) -> &'static str {
    match id {
        // DeepL keeps its free keys on another address and marks them.
        "deepl" if key.ends_with(":fx") => "https://api-free.deepl.com/v2",
        "deepl" => "https://api.deepl.com/v2",
        "groq" => "https://api.groq.com/openai/v1",
        "mistral" => "https://api.mistral.ai/v1",
        "nvidia" => "https://integrate.api.nvidia.com/v1",
        "deepseek" => "https://api.deepseek.com",
        "moonshot" => "https://api.moonshot.ai/v1",
        "minimax" => "https://api.minimax.io/v1",
        "zai" => "https://api.z.ai/api/paas/v4",
        "ollama" => "http://127.0.0.1:11434/v1",
        "lmstudio" => "http://127.0.0.1:1234/v1",
        "openrouter" => "https://openrouter.ai/api/v1",
        "gemini" => "https://generativelanguage.googleapis.com/v1beta/openai",
        "openai" => "https://api.openai.com/v1",
        "claude" => "https://api.anthropic.com/v1",
        _ => "",
    }
}

/// NVIDIA retires models every few weeks and gives each account only some of them, so none is fixed: `connect` tries
/// these first, then the rest of its list, and the first that answers is offered.
const NVIDIA: [&str; 5] = ["z-ai/glm-5.3-flash", "google/gemma-4-31b-it", "nvidia/nemotron-3.5-lightning-30b-a3b", "nvidia/nemotron-3-super-120b-a12b", "nvidia/nemotron-3-ultra-550b-a55b"];

/// The model until the user picks one: a strong one for questions, a quick one for translations.
pub fn default_model(id: &str, quick: bool) -> &'static str {
    match (id, quick) {
        ("openrouter", _) => "deepseek/deepseek-v4.1-flash",
        ("gemini", false) => "gemini-3.8-flash",
        ("gemini", true) => "gemini-3.5-flash-lite",
        ("openai", false) => "gpt-6.2-sol",
        ("openai", true) => "gpt-6-luna",
        ("claude", false) => "claude-opus-5-6",
        ("claude", true) => "claude-haiku-5-5",
        ("groq", false) => "openai/gpt-oss-120b",
        ("groq", true) => "openai/gpt-oss-20b",
        ("mistral", _) => "mistral-5-flash",
        ("deepseek", _) => "deepseek-flash",
        ("moonshot", _) => "kimi-k3",
        ("minimax", false) => "MiniMax-M4",
        ("minimax", true) => "MiniMax-M3",
        ("zai", _) => "glm-5.3-flash",
        _ => "",
    }
}

pub fn entry(id: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new("com.admayz.portik", &format!("ai-{id}")).map_err(|e| e.to_string())
}

/// The saved key, if there is one.
pub fn access(id: &str) -> Option<Access> {
    let id = IDS.into_iter().find(|known| *known == id)?;
    let saved: Value = serde_json::from_str(&entry(id).ok()?.get_password().ok()?).ok()?;
    let key = saved["key"].as_str()?.to_string();
    let url = if id == "custom" { saved["url"].as_str()?.to_string() } else { base(id, &key).to_string() };
    Some(Access { id, url, key })
}

pub fn forget(id: &str) -> Result<(), String> {
    match entry(id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Tries the key and saves it only when the service accepts it. Returns the models it opens; for NVIDIA one that answered is first.
pub async fn connect(id: &str, key: &str, url: &str) -> Result<Vec<Model>, String> {
    let id = IDS.into_iter().find(|known| *known == id).ok_or("Bilinmeyen sağlayıcı")?;
    let key = key.trim();
    if key.len() > 500 || !key.chars().all(|c| c.is_ascii_graphic()) || (key.is_empty() && id != "custom" && !LOCAL.contains(&id)) {
        return Err("Anahtar boş ya da içinde geçersiz bir karakter var".into());
    }
    let mut access = Access { id, url: if id == "custom" { custom_url(url)? } else { base(id, key).into() }, key: key.into() };
    let mut found = check(&access).await;
    if id == "custom" && found.is_err() && !access.url.ends_with("/v1") {
        // People paste the address without its last part.
        let longer = Access { url: format!("{}/v1", access.url), ..access.clone() };
        if let Ok(models) = check(&longer).await {
            (access, found) = (longer, Ok(models));
        }
    }
    let models = found?;
    if LOCAL.contains(&id) && models.is_empty() {
        return Err("Program açık ama içinde model yok. Önce programda bir model indir".into());
    }
    entry(id)?.set_password(&json!({ "url": access.url, "key": access.key }).to_string()).map_err(|e| e.to_string())?;
    Ok(models)
}

async fn check(access: &Access) -> Result<Vec<Model>, String> {
    // Some model lists are open to everyone or not documented, so they say nothing about the key.
    match access.id {
        "openrouter" => drop(send(access, client().get(format!("{}/key", access.url)), 30).await?),
        "nvidia" => return first_that_answers(access).await,
        "zai" => {
            match try_model(access, default_model(access.id, true), 60).await {
                // The key was read: this one model is missing, or there is no balance for it (others are free).
                Err(r) if r.status != 404 && r.status != 429 => return Err(r.into()),
                _ => {}
            }
        }
        "deepl" => drop(send(access, client().get(format!("{}/usage", access.url)), 30).await?),
        _ => {}
    }
    models(access).await
}

/// The smallest question there is.
async fn try_model(access: &Access, model: &str, seconds: u64) -> Result<Value, Refused> {
    let mut body = request_body(access.id, model, "Reply with OK.", &[Turn { me: true, text: "OK".into(), pictures: vec![] }]);
    body["max_tokens"] = json!(1);
    send(access, post(access, "chat/completions", &body), seconds).await
}

/// NVIDIA's models with one that this key can use in front. A retired model says so before the key is read, and one
/// the account doesn't have is not found, so neither says anything about the key.
async fn first_that_answers(access: &Access) -> Result<Vec<Model>, String> {
    let mut list = models(access).await?;
    list.sort_by_key(|m| NVIDIA.iter().position(|id| *id == m.id).unwrap_or(NVIDIA.len()));
    for i in 0..list.len().min(10) {
        match try_model(access, &list[i].id, 15).await {
            Err(r) if r.status == 401 || r.status == 403 => return Err(r.into()),
            Err(r) if r.status != 429 => continue,
            _ => {
                let model = list.remove(i);
                list.insert(0, model);
                return Ok(list);
            }
        }
    }
    Err("Anahtar denenemedi: modellerin hiçbiri cevap vermedi. Biraz sonra yeniden dene".into())
}

/// The address of a service: encrypted, unless it is on this computer or the home network.
fn custom_url(text: &str) -> Result<String, String> {
    let text = text.trim().trim_end_matches('/').trim_end_matches("/chat/completions").trim_end_matches('/');
    let url = reqwest::Url::parse(text).map_err(|_| "Adres geçersiz (örnek: http://localhost:11434/v1)")?;
    let host = url.host_str().unwrap_or("").trim_matches(['[', ']']).to_string();
    let near = host == "localhost" || match host.parse::<std::net::IpAddr>() {
        Ok(std::net::IpAddr::V4(ip)) => ip.is_loopback() || ip.is_private(),
        Ok(std::net::IpAddr::V6(ip)) => ip.is_loopback(),
        Err(_) => false,
    };
    if !(url.scheme() == "https" || (url.scheme() == "http" && near)) {
        return Err("Adres https ile başlamalı (http yalnız bu bilgisayar ve ev ağı için)".into());
    }
    if !url.username().is_empty() || url.password().is_some() || url.query().is_some() || url.fragment().is_some() {
        return Err("Adres geçersiz (örnek: http://localhost:11434/v1)".into());
    }
    Ok(text.to_string())
}

/// Never follows a redirect: the key goes to the service's own address and nowhere else.
pub fn client() -> reqwest::Client {
    reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).build().unwrap_or_default()
}

pub fn post(access: &Access, path: &str, body: &Value) -> reqwest::RequestBuilder {
    client().post(format!("{}/{path}", access.url)).header("content-type", "application/json").body(body.to_string())
}

/// What went wrong, with whether the request itself was refused as malformed.
pub struct Refused {
    pub status: u16,
    text: String,
}

impl From<Refused> for String {
    fn from(r: Refused) -> String {
        r.text
    }
}

pub async fn send(access: &Access, request: reqwest::RequestBuilder, seconds: u64) -> Result<Value, Refused> {
    let request = match (access.id, access.key.as_str()) {
        ("claude", key) => request.header("x-api-key", key).header("anthropic-version", "2026-10-21"),
        (_, "") => request,
        ("deepl", key) => request.header("authorization", format!("DeepL-Auth-Key {key}")),
        // Google's native API (transcribe.rs) takes its own header, never a bearer.
        ("google", key) => request.header("x-goog-api-key", key),
        (_, key) => request.bearer_auth(key),
    };
    let failed = |e: reqwest::Error| Refused {
        status: 0,
        text: if e.is_connect() && LOCAL.contains(&access.id) {
            format!("{} bu bilgisayarda açık değil", if access.id == "ollama" { "Ollama" } else { "LM Studio'nun sunucusu" })
        } else if e.is_timeout() {
            "Yapay zeka zamanında cevap vermedi".into()
        } else {
            format!("Yapay zekaya ulaşılamadı: {}", e.without_url())
        },
    };
    let answer = request.timeout(Duration::from_secs(seconds)).send().await.map_err(failed)?;
    let mut status = answer.status().as_u16();
    let headers = if access.id == "groq" { answer.headers().clone() } else { Default::default() };
    let mut body: Value = serde_json::from_str(&answer.text().await.map_err(failed)?).unwrap_or(Value::Null);
    if let Some(code) = body["base_resp"]["status_code"].as_u64().filter(|c| *c != 0) {
        (status, body) = minimax(code, &body);
    }
    if access.id == "deepl" && status == 403 {
        status = 401;
    }
    if let Some(model) = body["model"].as_str().filter(|_| access.id == "groq") {
        crate::ai_usage::hear_groq(&headers, model);
    }
    // OpenRouter can report a failure inside a 200.
    if (200..300).contains(&status) && body["error"].is_null() {
        return Ok(body);
    }
    Err(Refused { status, text: explain(status, &body) })
}

/// MiniMax puts its own code into the answer, also into one that looks fine.
fn minimax(code: u64, body: &Value) -> (u16, Value) {
    let status = match code {
        1004 | 2049 => 401,
        1008 | 2053 | 2067 => 402,
        1002 | 1045 | 2056 => 429,
        1000 | 1001 | 1024 | 1033 => 500,
        2022 | 2069 => 404,
        _ => 400,
    };
    (status, json!({ "error": { "message": body["base_resp"]["status_msg"] } }))
}

/// A failure in words the user can act on. The service's own sentence is added, except for a refused key: some repeat part of it.
fn explain(status: u16, body: &Value) -> String {
    // Google wraps its errors in a list.
    let error = if body.is_array() { &body[0]["error"] } else { &body["error"] };
    let said: String = error["message"].as_str().or(error.as_str()).or(body["message"].as_str()).or(body["detail"].as_str()).unwrap_or("").split_whitespace().collect::<Vec<_>>().join(" ").chars().take(200).collect();
    let code = if (200..300).contains(&status) { error["code"].as_u64().unwrap_or(0) as u16 } else { status };
    let low = said.to_lowercase();
    let what = match code {
        401 => return "Anahtar kabul edilmedi. Ayarlar › Sor ve çeviri".into(),
        400 | 403 if low.contains("api key") => return "Anahtar kabul edilmedi. Ayarlar › Sor ve çeviri".into(),
        402 => "Hesapta bakiye yok",
        403 => "Bu anahtarın izni yok",
        404 => "Model ya da adres bulunamadı",
        410 => "Bu model kapatılmış, başka bir model seç",
        429 | 456 => "Kullanım sınırı ya da bakiye doldu",
        500..=599 => "Sağlayıcıda geçici bir sorun var",
        _ => "Sağlayıcı isteği kabul etmedi",
    };
    if said.is_empty() { format!("{what} ({code})") } else { format!("{what} ({code}): {said}") }
}

/// Dated copies of a model that is also listed by its plain name.
fn dated(id: &str) -> bool {
    let digits: String = id.chars().rev().take(10).filter(|c| c.is_ascii_digit()).collect();
    digits.len() == 8 && id.ends_with(|c: char| c.is_ascii_digit())
}

/// Leaves out what can't hold a conversation: most list their sound, picture and search models too.
fn talks(service: &str, id: &str) -> bool {
    let without = |words: &[&str]| !words.iter().any(|w| id.contains(w));
    match service {
        "openai" => {
            (id.starts_with("gpt-") || id.starts_with("o1") || id.starts_with("o3") || id.starts_with("o4"))
                && !dated(id)
                && without(&["audio", "realtime", "image", "transcribe", "tts", "instruct", "search", "codex", "-pro", "deep-research", "live"])
        }
        "gemini" => (id.starts_with("gemini-") || id.starts_with("gemma-")) && without(&["embedding", "image", "tts", "audio", "live", "robotics", "computer-use"]),
        // Safety checkers, sound, search and other helpers next to the models that talk.
        "groq" | "nvidia" | "mistral" => without(&["embed", "whisper", "orpheus", "guard", "safety", "gliner", "riva", "rerank", "parse", "reward", "detect", "nv-", "voxtral", "ocr", "moderation", "transcribe", "tts"]),
        // Ollama's cloud models answer on its servers, not on this computer.
        "ollama" => without(&["embed"]) && !id.ends_with("cloud"),
        _ => without(&["embed"]),
    }
}

fn read_models(service: &str, body: &Value) -> Vec<Model> {
    let mut list: Vec<Model> = body["data"].as_array().into_iter().flatten().filter_map(|m| {
        let id = m["id"].as_str()?.trim_start_matches("models/");
        let name = m["display_name"].as_str().or(m["name"].as_str()).unwrap_or(id);
        let images = m["architecture"]["input_modalities"].as_array().map(|kinds| kinds.iter().any(|k| k == "image"))
            .or(m["capabilities"]["image_input"]["supported"].as_bool())
            .or(m["capabilities"]["vision"].as_bool())
            .or(m["supports_image_in"].as_bool());
        (talks(service, id) && m["capabilities"]["completion_chat"] != false).then(|| Model { id: id.into(), name: name.trim_start_matches("models/").into(), images })
    }).collect();
    list.sort_by_key(|m| m.name.to_lowercase());
    list
}

/// Every model the key can use for a conversation.
pub async fn models(access: &Access) -> Result<Vec<Model>, String> {
    if access.id == "deepl" {
        return Ok(Vec::new());
    }
    let many = if access.id == "claude" { "?limit=1000" } else { "" };
    let listed = send(access, client().get(format!("{}/models{many}", access.url)), 30).await;
    if access.id != "zai" {
        return Ok(read_models(access.id, &listed?));
    }
    // Z.ai documents its models but not a list of them, so the documented ones are always offered.
    let mut list = listed.map(|body| read_models(access.id, &body)).unwrap_or_default();
    for id in ["glm-5.4", "glm-5.3", "glm-5.3-flash", "glm-5.2", "glm-5.1", "glm-5", "glm-4.7", "glm-4.7-flash", "glm-4.6"] {
        if !list.iter().any(|m| m.id == id) {
            list.push(Model { id: id.into(), name: id.into(), images: None });
        }
    }
    list.sort_by_key(|m| m.name.to_lowercase());
    Ok(list)
}

/// What was said, as plain text or, with pictures, as a list of parts: the pictures first, then the text.
fn content(service: &str, turn: &Turn) -> Value {
    if turn.pictures.is_empty() {
        return json!(turn.text);
    }
    let picture = |data: &String| match service {
        "claude" => json!({ "type": "image", "source": { "type": "base64", "media_type": "image/jpeg", "data": data } }),
        _ => json!({ "type": "image_url", "image_url": { "url": format!("data:image/jpeg;base64,{data}") } }),
    };
    turn.pictures.iter().map(picture).chain([json!({ "type": "text", "text": turn.text })]).collect()
}

/// The one place where our conversation becomes a service's request.
fn request_body(service: &str, model: &str, system: &str, turns: &[Turn]) -> Value {
    let said = turns.iter().map(|t| json!({ "role": if t.me { "user" } else { "assistant" }, "content": content(service, t) }));
    if service == "claude" {
        return json!({ "model": model, "max_tokens": 16000, "system": system, "messages": said.collect::<Vec<_>>() });
    }
    let messages: Vec<Value> = std::iter::once(json!({ "role": "system", "content": system })).chain(said).collect();
    json!({ "model": model, "messages": messages })
}

/// Asks for little thinking, so a translation comes quickly. Not every model knows the word; `chat` then leaves it out.
fn hurry(service: &str, model: &str) -> Option<(&'static str, Value)> {
    match service {
        "groq" | "nvidia" | "zai" => Some(("reasoning_effort", json!("low"))),
        "mistral" | "ollama" => Some(("reasoning_effort", json!("none"))),
        // Its older models can stop thinking, the newer ones only think less.
        "moonshot" if !model.starts_with("kimi-k2") => Some(("reasoning_effort", json!("low"))),
        "deepseek" | "minimax" | "moonshot" => Some(("thinking", json!({ "type": "disabled" }))),
        "openrouter" => Some(("reasoning", json!({ "effort": "none" }))),
        "gemini" => Some(("reasoning_effort", json!("low"))),
        "openai" => Some(("reasoning_effort", json!("none"))),
        "claude" => Some(("output_config", json!({ "effort": "low" }))),
        _ => None,
    }
}

/// Some open models write what they think in front of the answer.
fn without_thoughts(text: &str) -> &str {
    let text = text.trim();
    match text.strip_prefix("<think>") {
        Some(rest) => rest.split_once("</think>").map_or("", |(_, answer)| answer.trim()),
        None => text,
    }
}

fn read_answer(service: &str, body: &Value) -> Result<String, String> {
    let (content, refused) = if service == "claude" {
        (&body["content"], body["stop_reason"] == "refusal")
    } else {
        let choice = &body["choices"][0];
        (&choice["message"]["content"], choice["finish_reason"] == "content_filter" || choice["message"]["refusal"].is_string())
    };
    // Either one text or a list of parts, where only the text ones are the answer.
    let text = match content {
        Value::String(s) => s.clone(),
        Value::Array(parts) => parts.iter().filter(|p| p["type"] == "text").filter_map(|p| p["text"].as_str()).collect(),
        _ => String::new(),
    };
    match without_thoughts(&text) {
        _ if refused => Err("Model bu isteği yanıtlamayı reddetti".into()),
        "" => Err("Modelden boş cevap geldi; başka bir model dene".into()),
        text => Ok(text.to_string()),
    }
}

/// The newest part of a conversation that fits, starting with something the user said.
pub fn recent(turns: &[Turn]) -> &[Turn] {
    newest(turns, MAX_HISTORY)
}

pub fn newest(turns: &[Turn], max: usize) -> &[Turn] {
    let (mut from, mut size) = (turns.len(), 0);
    while from > 0 {
        size += turns[from - 1].text.len();
        if size > max && from < turns.len() {
            break;
        }
        from -= 1;
    }
    while from + 1 < turns.len() && !turns[from].me {
        from += 1;
    }
    &turns[from..]
}

/// A refusal that a model without eyes would explain.
pub fn maybe_blind(problem: &str) -> String {
    format!("Bu model resimleri görmüyor olabilir; resim gören bir model seç. Ayarlar › Sor ve çeviri · {problem}")
}

/// One answer. `quick` is for translations: little thinking and a shorter wait.
pub async fn chat(access: &Access, model: &str, system: &str, turns: &[Turn], quick: bool) -> Result<String, String> {
    if model.is_empty() {
        return Err("Model seçilmedi. Ayarlar › Sor ve çeviri".into());
    }
    let path = if access.id == "claude" { "messages" } else { "chat/completions" };
    // A model on this computer may have to be loaded first.
    let seconds = if quick && !LOCAL.contains(&access.id) { 60 } else { 180 };
    let ask = |body: Value| send(access, post(access, path, &body), seconds);
    let turns = recent(turns);
    let plain = request_body(access.id, model, system, turns);
    let answer = match hurry(access.id, model).filter(|_| quick) {
        Some((name, value)) => {
            let mut body = plain.clone();
            body[name] = value;
            match ask(body).await {
                Err(r) if r.status == 400 || r.status == 422 => ask(plain).await,
                other => other,
            }
        }
        None => ask(plain).await,
    };
    let answer = answer.map_err(|r| {
        // Services say this in many ways; the model is the likely reason.
        let blind = matches!(r.status, 400 | 404 | 415 | 422) && turns.iter().any(|t| !t.pictures.is_empty());
        if blind { maybe_blind(&r.text) } else { r.text }
    })?;
    crate::ai_usage::count(access.id, model, &answer);
    read_answer(access.id, &answer)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::io::{Read, Write};

    fn said(me: bool, text: &str) -> Turn {
        Turn { me, text: text.into(), pictures: vec![] }
    }

    /// A service that gives these answers in turn and hands back the requests it got.
    pub fn service(answers: Vec<(u16, &'static str)>) -> (String, std::thread::JoinHandle<Vec<String>>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let got = std::thread::spawn(move || {
            answers.into_iter().map(|(status, body)| {
                let (mut stream, _) = listener.accept().unwrap();
                let (mut text, mut part) = (Vec::new(), [0u8; 4096]);
                loop {
                    let n = stream.read(&mut part).unwrap();
                    text.extend_from_slice(&part[..n]);
                    let now = String::from_utf8_lossy(&text).into_owned();
                    let Some((head, rest)) = now.split_once("\r\n\r\n") else { continue };
                    let size = head.lines().find_map(|l| l.to_lowercase().strip_prefix("content-length: ").and_then(|n| n.parse::<usize>().ok())).unwrap_or(0);
                    if n == 0 || rest.len() >= size { break; }
                }
                write!(stream, "HTTP/1.1 {status} X\r\ncontent-length: {}\r\nlocation: http://127.0.0.1:1/\r\nconnection: close\r\n\r\n{body}", body.len()).unwrap();
                String::from_utf8_lossy(&text).into_owned()
            }).collect()
        });
        (url, got)
    }

    pub fn wait<T>(work: impl std::future::Future<Output = T>) -> T {
        tauri::async_runtime::block_on(work)
    }

    #[test]
    fn claude_gets_its_own_format_and_header() {
        let (url, got) = service(vec![(200, r#"{"content":[{"type":"thinking","thinking":""},{"type":"text","text":" merhaba "}],"stop_reason":"end_turn"}"#)]);
        let access = Access { id: "claude", url, key: "sk-x".into() };
        assert_eq!(wait(chat(&access, "m", "be brief", &[said(true, "hi")], false)).unwrap(), "merhaba");
        let request = &got.join().unwrap()[0];
        assert!(request.starts_with("POST /messages ") && request.contains("x-api-key: sk-x") && !request.to_lowercase().contains("authorization"));
        assert!(request.contains(r#""system":"be brief""#) && request.contains(r#""max_tokens":16000"#) && !request.contains("output_config"));
    }

    #[test]
    fn a_picture_goes_in_each_format() {
        let turn = Turn { pictures: vec!["/9j/".into()], ..said(true, "what is it") };
        let claude = request_body("claude", "m", "s", &[turn.clone()]);
        assert_eq!(claude["messages"][0]["content"][0]["source"], json!({ "type": "base64", "media_type": "image/jpeg", "data": "/9j/" }));
        assert_eq!(claude["messages"][0]["content"][1]["text"], "what is it");
        let other = request_body("gemini", "m", "s", &[turn.clone(), said(false, "a cat")]);
        assert_eq!(other["messages"][1]["content"][0]["image_url"]["url"], "data:image/jpeg;base64,/9j/");
        assert_eq!(other["messages"][2]["content"], "a cat");
        assert!(check_pictures(&[turn.clone()]).is_ok());
        assert!(check_pictures(&vec![turn.clone(); 5]).is_err());
        assert!(check_pictures(&[Turn { pictures: vec!["aGVsbG8=".into()], ..turn }]).is_err());
    }

    #[test]
    fn a_model_that_can_not_see_is_named_as_the_reason() {
        let (url, _got) = service(vec![(404, r#"{"error":{"message":"No endpoints found that support image input"}}"#)]);
        let access = Access { id: "openrouter", url, key: "k".into() };
        let turn = Turn { pictures: vec!["/9j/".into()], ..said(true, "hi") };
        assert!(wait(chat(&access, "m", "s", &[turn], false)).unwrap_err().starts_with("Bu model resimleri görmüyor"));
    }

    #[test]
    fn a_model_that_refuses_the_hurry_is_asked_plainly() {
        let (url, got) = service(vec![(400, r#"{"error":{"message":"unsupported reasoning_effort"}}"#), (200, r#"{"choices":[{"message":{"content":"done"}}]}"#)]);
        let access = Access { id: "openai", url, key: "k".into() };
        assert_eq!(wait(chat(&access, "m", "s", &[said(true, "hi")], true)).unwrap(), "done");
        let requests = got.join().unwrap();
        assert!(requests[0].contains("reasoning_effort") && !requests[1].contains("reasoning_effort"));
        assert!(requests[1].contains("Bearer k") && requests[1].contains(r#"{"role":"system","content":"s"}"#));
    }

    #[test]
    fn a_failure_inside_a_good_answer_is_seen() {
        let (url, got) = service(vec![(200, r#"{"base_resp":{"status_code":2013,"status_msg":"invalid params"}}"#), (200, r#"{"choices":[{"message":{"content":"<think>hm</think>\n\nok"}}],"base_resp":{"status_code":0}}"#), (200, r#"{"base_resp":{"status_code":1008,"status_msg":"insufficient balance"}}"#)]);
        let access = Access { id: "minimax", url, key: "k".into() };
        assert_eq!(wait(chat(&access, "m", "s", &[said(true, "hi")], true)).unwrap(), "ok");
        assert_eq!(wait(chat(&access, "m", "s", &[said(true, "hi")], false)).unwrap_err(), "Hesapta bakiye yok (402): insufficient balance");
        let requests = got.join().unwrap();
        assert!(requests[0].contains(r#""thinking":{"type":"disabled"}"#) && !requests[1].contains("thinking"));
    }

    #[test]
    fn a_key_is_tried_where_the_model_list_is_open() {
        let (url, got) = service(vec![(401, r#"{"error":{"code":"1000","message":"Authentication Failed"}}"#), (429, r#"{"error":{"code":"1113","message":"Please recharge"}}"#), (404, "")]);
        let access = Access { id: "zai", url, key: "k".into() };
        assert!(wait(check(&access)).unwrap_err().starts_with("Anahtar kabul edilmedi"));
        assert!(wait(check(&access)).unwrap().iter().any(|m| m.id == "glm-4.7-flash"));
        let requests = got.join().unwrap();
        assert!(requests[1].starts_with("POST /chat/completions ") && requests[1].contains(r#""max_tokens":1"#) && requests[2].starts_with("GET /models "));
    }

    #[test]
    fn a_retired_model_says_nothing_about_the_key() {
        let list = r#"{"data":[{"id":"a/old"},{"id":"b/good"},{"id":"google/gemma-4-31b-it"}]}"#;
        let (url, got) = service(vec![(200, list), (410, r#"{"detail":"end of life"}"#), (404, ""), (200, r#"{"choices":[]}"#), (200, list), (410, ""), (401, ""), (200, list), (410, ""), (404, ""), (404, "")]);
        let access = Access { id: "nvidia", url, key: "k".into() };
        assert_eq!(wait(check(&access)).unwrap()[0].id, "b/good");
        assert!(wait(check(&access)).unwrap_err().starts_with("Anahtar kabul edilmedi"));
        assert!(wait(check(&access)).unwrap_err().starts_with("Anahtar denenemedi"));
        assert!(got.join().unwrap()[1].contains("gemma-4"));
    }

    #[test]
    fn a_closed_local_program_is_named() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        drop(listener);
        let access = Access { id: "ollama", url, key: String::new() };
        assert_eq!(wait(models(&access)).unwrap_err(), "Ollama bu bilgisayarda açık değil");
    }

    #[test]
    fn every_service_has_an_address() {
        for id in IDS.into_iter().filter(|id| *id != "custom") {
            assert!(custom_url(base(id, "k")).is_ok(), "{id}");
            assert!(LOCAL.contains(&id) || id == "deepl" || id == "nvidia" || !default_model(id, false).is_empty() && !default_model(id, true).is_empty(), "{id}");
        }
        assert!(base("deepl", "a:fx").contains("api-free") && !base("deepl", "a").contains("api-free"));
    }

    #[test]
    fn a_redirect_is_not_followed() {
        let (url, got) = service(vec![(302, "")]);
        let access = Access { id: "custom", url, key: "k".into() };
        assert!(wait(chat(&access, "m", "s", &[said(true, "hi")], false)).unwrap_err().contains("302"));
        assert_eq!(got.join().unwrap().len(), 1);
    }

    #[test]
    fn failures_are_explained_without_the_key() {
        let google = json!([{ "error": { "code": 400, "message": "API key not valid. Please pass a valid API key." } }]);
        assert!(explain(400, &google).starts_with("Anahtar kabul edilmedi"));
        assert!(!explain(401, &json!({ "error": { "message": "Incorrect API key provided: sk-ab**yz" } })).contains("sk-ab"));
        assert_eq!(explain(429, &json!({ "error": { "message": "slow\ndown" } })), "Kullanım sınırı ya da bakiye doldu (429): slow down");
        assert_eq!(explain(200, &json!({ "error": { "code": 402, "message": "no credits" } })), "Hesapta bakiye yok (402): no credits");
        assert_eq!(explain(502, &Value::Null), "Sağlayıcıda geçici bir sorun var (502)");
    }

    #[test]
    fn empty_and_refused_answers_are_failures() {
        assert!(read_answer("openai", &json!({ "choices": [{ "message": { "content": null } }] })).is_err());
        assert!(read_answer("claude", &json!({ "content": [], "stop_reason": "refusal" })).unwrap_err().contains("reddetti"));
    }

    #[test]
    fn only_models_that_talk_are_listed() {
        let ids = |service: &str, ids: &[&str]| read_models(service, &json!({ "data": ids.iter().map(|id| json!({ "id": id })).collect::<Vec<_>>() })).into_iter().map(|m| m.id).collect::<Vec<_>>();
        assert_eq!(ids("openai", &["gpt-6-luna", "gpt-6-luna-2026-09-22", "gpt-6-luna-20260922", "gpt-audio-mini", "gpt-5.5-pro", "text-embedding-3-small", "gpt-5.4-mini"]), ["gpt-5.4-mini", "gpt-6-luna"]);
        assert_eq!(ids("gemini", &["models/gemini-3.8-flash", "models/gemini-embedding-001", "models/gemini-2.5-flash-image"]), ["gemini-3.8-flash"]);
        assert_eq!(ids("groq", &["whisper-large-v3", "openai/gpt-oss-120b", "openai/gpt-oss-safeguard-20b"]), ["openai/gpt-oss-120b"]);
        assert_eq!(ids("ollama", &["qwen3:8b", "gpt-oss:120b-cloud", "nomic-embed-text"]), ["qwen3:8b"]);
        assert!(read_models("mistral", &json!({ "data": [{ "id": "x", "capabilities": { "completion_chat": false } }] })).is_empty());
        let list = read_models("openrouter", &json!({ "data": [{ "id": "a/b", "name": "A: B", "architecture": { "input_modalities": ["text", "image"] } }] }));
        assert_eq!(list, [Model { id: "a/b".into(), name: "A: B".into(), images: Some(true) }]);
    }

    #[test]
    fn a_custom_address_is_encrypted_or_near() {
        assert_eq!(custom_url(" https://api.example.com/v1/chat/completions ").unwrap(), "https://api.example.com/v1");
        assert!(custom_url("http://localhost:11434/v1").is_ok() && custom_url("http://192.168.1.5:1234").is_ok() && custom_url("http://[::1]:1234").is_ok());
        for bad in ["http://api.example.com/v1", "ftp://localhost", "example.com", "https://me:pw@example.com", "http://localhost.example.com", "https://example.com/?key=1"] {
            assert!(custom_url(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_long_conversation_keeps_its_newest_part() {
        let long = "x".repeat(25_000);
        let turns = [said(true, &long), said(false, &long), said(true, &long), said(false, "ok"), said(true, "last")];
        let kept = recent(&turns);
        assert_eq!((kept.len(), kept[0].me), (3, true));
        assert_eq!(recent(&[said(true, &"x".repeat(MAX_HISTORY + 1))]).len(), 1);
    }
}
