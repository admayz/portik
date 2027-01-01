//! The speech of a recording, or of any video or sound file, as text: its sound goes to a service the user has a key for,
//! only after Başlat in a window that names it; the picture never does. Sor's AI can then sum it up. One file at a time,
//! and nothing runs unless it was asked for.
mod sound;

use crate::ai::Access;
use crate::on_demand_windows::TRANSCRIPT;
use serde_json::{json, Value};
use std::future::Future;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Emitter, Manager};

/// The services that can hear, with the model asked. This is also the order in which one is offered.
const SERVICES: [(&str, &str); 5] = [
    ("gemini", "gemini-3.5-transcribe"),
    ("groq", "whisper-large-v3-turbo"),
    ("mistral", "voxtral-small-transcribe-3"),
    ("openai", "gpt-transcribe"),
    ("openrouter", "openai/whisper-large-v3-turbo"),
];
/// Google's own API: its OpenAI-like one is not used for sound.
const GOOGLE: &str = "https://generativelanguage.googleapis.com/v1beta";
/// Asked when the transcription model is refused.
const FLASH: &str = "gemini-3.8-flash";
const VERBATIM: &str = "Transcribe this recording verbatim, in the language that is spoken. Reply with the transcript only. Reply with nothing if there is no speech.";
const MAX_SECONDS: u64 = 3 * 3600;
const TOO_LONG: &str = "En çok 3 saatlik dosya yazıya dökülür";
const KEY_SETTING: &str = "portik-transcribe-provider";

#[derive(serde::Serialize, Default, Clone)]
struct Summary {
    busy: bool,
    text: String,
    error: String,
}

#[derive(serde::Serialize, Default, Clone)]
struct Job {
    /// Another for every file.
    id: u64,
    /// Another for every start and stop, so that work that was left behind writes nothing.
    #[serde(skip)]
    run: u64,
    #[serde(skip)]
    path: PathBuf,
    #[serde(skip)]
    stamp: (u64, Option<SystemTime>),
    name: String,
    seconds: f64,
    provider: String,
    /// idle, busy, done, failed or stopped.
    state: &'static str,
    percent: u32,
    text: String,
    error: String,
    /// The first sample that is not written yet: "Devam et" starts here and nothing is paid twice.
    #[serde(skip)]
    next: u64,
    summary: Summary,
    #[serde(skip)]
    saved: Option<PathBuf>,
}

impl Job {
    /// Starts, or goes on. A summary of the unfinished text goes, and one still on its way finds another `run`.
    fn begin(&mut self, provider: &str) {
        (self.run, self.provider, self.state, self.error) = (fresh(), provider.into(), "busy", String::new());
        self.summary = Summary::default();
    }

    fn summed(&mut self, run: u64, done: Result<String, String>) {
        if self.run != run {
            return;
        }
        self.summary.busy = false;
        match done {
            Ok(text) => self.summary.text = text,
            Err(e) => self.summary.error = e,
        }
    }

    /// What was said in the part that ends at sample `end`.
    fn add(&mut self, end: u64, said: &str) {
        let said = said.trim();
        if !said.is_empty() {
            if !self.text.is_empty() {
                self.text.push_str("\n\n");
            }
            self.text.push_str(said);
        }
        self.next = end;
        if self.seconds > 0.0 {
            self.percent = ((end as f64 / sound::RATE as f64 / self.seconds * 100.0) as u32).min(99);
        }
    }
}

static JOB: Mutex<Option<Job>> = Mutex::new(None);

fn job() -> MutexGuard<'static, Option<Job>> {
    JOB.lock().unwrap_or_else(|e| e.into_inner())
}

fn fresh() -> u64 {
    static NEXT: AtomicU64 = AtomicU64::new(1);
    NEXT.fetch_add(1, Ordering::Relaxed)
}

fn access(id: &str) -> Option<Access> {
    let saved = crate::ai::access(id)?;
    Some(if id == "gemini" { Access { id: "google", url: GOOGLE.into(), key: saved.key } } else { saved })
}

/// The one used last, else Sor's, else the first with a key.
fn default_provider(saved: Option<&str>, asker: Option<&str>, has: impl Fn(&str) -> bool) -> Option<&'static str> {
    saved.into_iter().chain(asker).chain(SERVICES.iter().map(|s| s.0)).find_map(|id| SERVICES.iter().map(|s| s.0).find(|known| *known == id && has(known)))
}

/// A multipart form with the part's sound. The file name is fixed: the user's own stays here.
fn multipart(boundary: &str, fields: &[(&str, &str)], mp3: bool, sound: &[u8]) -> Vec<u8> {
    let (name, kind) = if mp3 { ("part.mp3", "audio/mpeg") } else { ("part.wav", "audio/wav") };
    let mut body = Vec::new();
    for (field, value) in fields {
        body.extend(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{field}\"\r\n\r\n{value}\r\n").into_bytes());
    }
    body.extend(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{name}\"\r\nContent-Type: {kind}\r\n\r\n").into_bytes());
    body.extend(sound);
    body.extend(format!("\r\n--{boundary}--\r\n").into_bytes());
    body
}

/// A failed request: the status and the words for it.
type Failure = (u16, String);

async fn send(access: &Access, request: reqwest::RequestBuilder) -> Result<Value, Failure> {
    crate::ai::send(access, request, 180).await.map_err(|r| (r.status, r.into()))
}

const UNEXPECTED: &str = "Hizmet beklenmedik bir cevap verdi";

/// The transcript in a generateContent answer. Its parts carry plain text, or a transcription with text or words.
fn gemini_text(body: &Value) -> Result<String, String> {
    let first = body["candidates"].get(0).ok_or(UNEXPECTED)?;
    let parts = first["content"]["parts"].as_array().into_iter().flatten().filter(|p| p["thought"] != true);
    let text = parts.filter_map(|p| {
        let heard = &p["audioTranscription"];
        if let Some(text) = p["text"].as_str().or(heard["text"].as_str()) {
            return Some(text.trim().to_string());
        }
        let words = heard["words"].as_array().or(p["words"].as_array())?;
        Some(words.iter().filter_map(|w| w["word"].as_str()).collect::<Vec<_>>().join(" "))
    });
    let text = text.filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" ");
    if text.is_empty() && first["finishReason"].as_str().is_some_and(|why| why != "STOP") {
        return Err("Model bu isteği yanıtlamayı reddetti".into());
    }
    Ok(text)
}

async fn gemini(access: &Access, model: &str, sound: &[u8], mp3: bool) -> Result<String, Failure> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let mut parts = vec![json!({ "inlineData": { "mimeType": if mp3 { "audio/mp3" } else { "audio/wav" }, "data": STANDARD.encode(sound) } })];
    if model == FLASH {
        parts.push(json!({ "text": VERBATIM }));
    }
    let request = crate::ai::post(access, &format!("models/{model}:generateContent"), &json!({ "contents": [{ "parts": parts }] }));
    gemini_text(&send(access, request).await?).map_err(|e| (200, e))
}

/// One request for one part. `flash`: Google does not have the transcription model for this key.
async fn request(access: &Access, model: &str, sound: &[u8], mp3: bool, flash: &mut bool) -> Result<String, Failure> {
    if access.id == "google" {
        let first = gemini(access, if *flash { FLASH } else { model }, sound, mp3).await;
        return match first {
            Err((400 | 404, why)) if !*flash && !why.starts_with("Anahtar kabul edilmedi") => {
                let second = gemini(access, FLASH, sound, mp3).await;
                *flash = second.is_ok();
                second
            }
            other => other,
        };
    }
    let boundary = format!("portik-{:x}", chrono::Utc::now().timestamp_micros());
    let mut fields = vec![("model", model)];
    if access.id != "mistral" {
        fields.push(("response_format", "json"));
    }
    let request = crate::ai::client()
        .post(format!("{}/audio/transcriptions", access.url))
        .header("content-type", format!("multipart/form-data; boundary={boundary}"))
        .body(multipart(&boundary, &fields, mp3, sound));
    let answer = send(access, request).await?;
    answer["text"].as_str().map(str::to_string).ok_or_else(|| (200, UNEXPECTED.into()))
}

/// What was said in one part; a passing problem gets one more try. A reached limit (429) does not.
async fn hear(access: &Access, model: &str, sound: &[u8], mp3: bool, flash: &mut bool) -> Result<String, Failure> {
    match request(access, model, sound, mp3, flash).await {
        Err((status, _)) if status == 0 || status >= 500 => {
            tokio::time::sleep(Duration::from_secs(2)).await;
            request(access, model, sound, mp3, flash).await
        }
        other => other,
    }
}

/// None, and the request is dropped, soon after `go` turns false.
async fn unless_stopped<T>(go: impl Fn() -> bool, work: impl Future<Output = T>) -> Option<T> {
    let mut work = std::pin::pin!(work);
    while go() {
        if let Ok(done) = tokio::time::timeout(Duration::from_millis(200), work.as_mut()).await {
            return Some(done);
        }
    }
    None
}

fn work(run: u64, path: &Path, from: u64, access: &Access, model: &str) -> Result<(), String> {
    let _media = sound::Media::start()?;
    let go = || job().as_ref().is_some_and(|j| j.run == run);
    let mut flash = false;
    sound::parts(path, from, &go, &mut |samples, end| {
        let mut said = String::new();
        if sound::speech(samples) {
            let (sound, mp3) = sound::encode(samples);
            said = match tauri::async_runtime::block_on(unless_stopped(&go, hear(access, model, &sound, mp3, &mut flash))) {
                Some(Ok(said)) => said,
                Some(Err((status, why))) => {
                    crate::diagnostics::log(&format!("transcript: {} failed ({status})", access.id));
                    return Err(why);
                }
                None => return Err(String::new()), // stopped: nothing more is written
            };
        }
        if let Some(j) = job().as_mut().filter(|j| j.run == run) {
            j.add(end, &said);
        }
        Ok(())
    })
}

/// Makes `path` the file of the window, unless one is being written. The same file again keeps its text, except when `again`
/// asks for a finished one anew, with another service say.
fn take(path: PathBuf, again: bool) {
    let Some(info) = std::fs::metadata(&path).ok().filter(|m| m.is_file()) else { return };
    let stamp = (info.len(), info.modified().ok());
    if job().as_ref().is_some_and(|j| j.state == "busy" || (j.path == path && j.stamp == stamp && !(again && j.state == "done"))) {
        return;
    }
    let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let new = Job { id: fresh(), run: fresh(), seconds: sound::seconds(&path).unwrap_or(0.0), path, stamp, name, state: "idle", ..Default::default() };
    let mut now = job();
    if !now.as_ref().is_some_and(|j| j.state == "busy") {
        *now = Some(new);
    }
}

/// Opens the window, with a file if one is given.
pub async fn open(app: AppHandle, path: Option<PathBuf>, again: bool) {
    if let Some(path) = path {
        let _ = tauri::async_runtime::spawn_blocking(move || take(path, again)).await;
    }
    crate::on_demand_windows::open(&app, TRANSCRIPT);
    let _ = app.emit_to(TRANSCRIPT, "transcript", ());
}

/// Only the transcript window says which file.
#[tauri::command]
pub async fn transcript_open(window: tauri::Window, app: AppHandle, path: Option<String>) {
    open(app, path.filter(|_| window.label() == TRANSCRIPT).map(PathBuf::from), true).await;
}

/// The job, with the services that have a key, the one offered, and who writes a summary.
#[tauri::command]
pub async fn transcript_state(app: AppHandle) -> Value {
    let services: Vec<&str> = SERVICES.iter().map(|s| s.0).filter(|id| crate::ai::access(id).is_some()).collect();
    let asker = crate::ask::chosen(&app).map(|c| c.provider);
    let saved = crate::utils::get_setting_str(&app, KEY_SETTING);
    let now = job().clone().unwrap_or_default();
    let busy = now.state == "busy";
    let mut view = json!(now);
    if !busy {
        view["provider"] = json!(default_provider(saved.as_deref(), asker.as_deref(), |id| services.contains(&id)));
    }
    view["services"] = json!(services);
    view["asker"] = json!(asker);
    view
}

/// Starts, or goes on after a stop or a failure.
#[tauri::command]
pub async fn transcript_start(app: AppHandle, provider: String) -> Result<(), String> {
    let (id, model) = SERVICES.into_iter().find(|s| s.0 == provider).ok_or("Bilinmeyen sağlayıcı")?;
    let access = access(id).ok_or("Bu sağlayıcının anahtarı girilmedi. Ayarlar › Sor ve çeviri")?;
    let (run, path, from) = {
        let mut now = job();
        let Some(j) = now.as_mut().filter(|j| j.state != "busy" && j.state != "done") else { return Ok(()) };
        if j.seconds > MAX_SECONDS as f64 {
            (j.state, j.error) = ("failed", TOO_LONG.into());
            return Ok(());
        }
        j.begin(id);
        (j.run, j.path.clone(), j.next)
    };
    let _ = crate::commands::save_setting(app, KEY_SETTING.into(), json!(id));
    std::thread::spawn(move || {
        let done = work(run, &path, from, &access, model);
        if let Some(j) = job().as_mut().filter(|j| j.run == run) {
            match done {
                Ok(()) if j.text.is_empty() => (j.state, j.error, j.next, j.percent) = ("failed", "Kayıtta konuşma duyulmadı".into(), 0, 0),
                Ok(()) => (j.state, j.percent) = ("done", 100),
                Err(e) => (j.state, j.error) = ("failed", e),
            }
        }
    });
    Ok(())
}

#[tauri::command]
pub fn transcript_stop() {
    if let Some(j) = job().as_mut().filter(|j| j.state == "busy") {
        (j.run, j.state) = (fresh(), "stopped");
    }
}

/// `text` is what the window shows, with the user's own corrections.
#[tauri::command]
pub async fn transcript_summary(app: AppHandle, text: String, language: String) {
    let run = {
        let mut now = job();
        let Some(j) = now.as_mut().filter(|j| !j.summary.busy && j.state != "busy") else { return };
        (j.summary.busy, j.summary.error) = (true, String::new());
        j.run
    };
    let done = crate::ask::summarise(&app, &text, &language).await;
    if let Some(j) = job().as_mut() {
        j.summed(run, done);
    }
}

/// A new text file in `dir`, or in `fallback` when that folder can't be written to. Nothing is overwritten.
fn write_text(dir: &Path, fallback: Option<&Path>, stem: &str, text: &str) -> std::io::Result<PathBuf> {
    let write = |dir: &Path| {
        let path = crate::shelf_convert::reserve(dir, stem, "txt")?;
        std::fs::write(&path, format!("\u{feff}{}", text.replace("\r\n", "\n").replace('\n', "\r\n")))
            .inspect_err(|_| drop(std::fs::remove_file(&path)))?;
        Ok(path)
    };
    write(dir).or_else(|e| {
        let other = fallback.ok_or(e)?;
        std::fs::create_dir_all(other)?;
        write(other)
    })
}

#[tauri::command]
pub async fn transcript_save(app: AppHandle, text: String, summary: String) -> Result<String, String> {
    let (id, source) = job().as_ref().map(|j| (j.id, j.path.clone())).ok_or("Dosya seçilmedi")?;
    let all = if summary.is_empty() { text } else { format!("{summary}\n\n----------\n\n{text}") };
    let fallback = app.path().video_dir().ok().map(|d| d.join("Portik"));
    let stem = source.file_stem().unwrap_or_default().to_string_lossy();
    let path = write_text(source.parent().unwrap_or(Path::new(".")), fallback.as_deref(), &stem, &all).map_err(|e| e.to_string())?;
    if let Some(j) = job().as_mut().filter(|j| j.id == id) {
        j.saved = Some(path.clone());
    }
    Ok(path.to_string_lossy().into_owned())
}

/// Shows the file that was saved last.
#[tauri::command]
pub async fn transcript_reveal() -> Result<(), String> {
    let saved = job().as_ref().and_then(|j| j.saved.clone()).ok_or("Dosya artık yerinde değil")?;
    tauri_plugin_opener::reveal_item_in_dir(saved).map_err(|_| "Dosya artık yerinde değil".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::tests::{service, wait};

    fn at(id: &'static str, url: String) -> Access {
        Access { id, url, key: "k".into() }
    }

    #[test]
    fn a_form_has_the_sound_under_a_fixed_name() {
        let body = String::from_utf8(multipart("b0", &[("model", "m")], true, b"SOUND")).unwrap();
        assert_eq!(body, "--b0\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\nm\r\n--b0\r\nContent-Disposition: form-data; name=\"file\"; filename=\"part.mp3\"\r\nContent-Type: audio/mpeg\r\n\r\nSOUND\r\n--b0--\r\n");
        assert!(String::from_utf8(multipart("b0", &[], false, b"")).unwrap().contains("filename=\"part.wav\""));
    }

    #[test]
    fn mistral_gets_only_the_file_and_the_model() {
        let (url, got) = service(vec![(200, r#"{"text":"bir"}"#), (200, r#"{"text":"iki"}"#)]);
        assert_eq!(wait(hear(&at("mistral", url.clone()), "m", b"x", true, &mut false)).unwrap(), "bir");
        assert_eq!(wait(hear(&at("groq", url), "m", b"x", true, &mut false)).unwrap(), "iki");
        let requests = got.join().unwrap();
        assert!(requests[0].starts_with("POST /audio/transcriptions ") && requests[0].contains("Bearer k") && !requests[0].contains("response_format"));
        assert!(requests[1].contains("response_format"));
    }

    #[test]
    fn gemini_answers_come_in_several_shapes() {
        let body = json!({ "candidates": [{ "content": { "parts": [
            { "thought": true, "text": "hm" }, { "text": " bir " }, { "audioTranscription": { "text": "iki" } },
            { "audioTranscription": { "words": [{ "word": "üç" }, { "word": "dört" }] } },
        ] } }] });
        assert_eq!(gemini_text(&body).unwrap(), "bir iki üç dört");
        assert_eq!(gemini_text(&json!({ "candidates": [{ "finishReason": "STOP" }] })).unwrap(), "");
        assert!(gemini_text(&json!({ "candidates": [{ "finishReason": "SAFETY" }] })).is_err());
        assert!(gemini_text(&json!({ "promptFeedback": { "blockReason": "OTHER" } })).is_err());
    }

    #[test]
    fn a_missing_gemini_model_has_a_stand_in_and_the_key_goes_in_googles_header() {
        let heard = r#"{"candidates":[{"content":{"parts":[{"text":"tamam"}]}}]}"#;
        let (url, got) = service(vec![(404, r#"{"error":{"message":"not found"}}"#), (200, heard), (200, heard), (400, r#"{"error":{"message":"API key not valid"}}"#)]);
        let access = at("google", url);
        let mut flash = false;
        assert_eq!(wait(hear(&access, "gemini-3.5-transcribe", b"x", true, &mut flash)).unwrap(), "tamam");
        assert_eq!(wait(hear(&access, "gemini-3.5-transcribe", b"x", true, &mut flash)).unwrap(), "tamam");
        assert!(wait(hear(&access, "gemini-3.5-transcribe", b"x", true, &mut false)).unwrap_err().1.starts_with("Anahtar kabul edilmedi"));
        let requests = got.join().unwrap();
        assert!(requests[0].starts_with("POST /models/gemini-3.5-transcribe:generateContent ") && !requests[0].contains("verbatim"));
        assert!(requests[1].starts_with("POST /models/gemini-3.8-flash:generateContent ") && requests[1].contains("verbatim"));
        assert!(requests[2].contains("gemini-3.8-flash"));
        assert!(requests.iter().all(|r| r.contains("x-goog-api-key: k") && !r.to_lowercase().contains("authorization")));
    }

    #[test]
    fn a_failure_keeps_what_was_written_and_where_to_go_on() {
        let (url, got) = service(vec![(200, r#"{"text":"ilk"}"#), (500, ""), (429, r#"{"error":{"message":"slow down"}}"#)]);
        let access = at("groq", url);
        let mut job = Job { seconds: 600.0, ..Default::default() };
        job.add(300 * sound::RATE, &wait(hear(&access, "m", b"x", true, &mut false)).unwrap());
        // The second part fails: once more after a 500, not after a 429.
        assert_eq!(wait(hear(&access, "m", b"x", true, &mut false)).unwrap_err().0, 429);
        assert_eq!((job.text.as_str(), job.next, job.percent), ("ilk", 300 * sound::RATE, 50));
        assert_eq!(got.join().unwrap().len(), 3);
    }

    #[test]
    fn going_on_drops_the_summary_of_the_unfinished_text() {
        let mut job = Job { run: fresh(), state: "stopped", text: "yarım".into(), ..Default::default() };
        let old = job.run;
        job.summed(old, Ok("yarım özet".into()));
        assert_eq!(job.summary.text, "yarım özet");
        job.begin("groq");
        job.summed(old, Ok("geç gelen özet".into()));
        assert_eq!((job.summary.text.as_str(), job.text.as_str(), job.state), ("", "yarım", "busy"));
        job.summed(job.run, Err("olmadı".into()));
        assert_eq!(job.summary.error, "olmadı");
    }

    #[test]
    fn the_last_service_then_sors_then_the_first() {
        let all = |_: &str| true;
        assert_eq!(default_provider(Some("openai"), Some("groq"), all), Some("openai"));
        assert_eq!(default_provider(None, Some("groq"), all), Some("groq"));
        assert_eq!(default_provider(Some("openai"), Some("claude"), |id| id != "openai"), Some("gemini"));
        assert_eq!(default_provider(None, None, |id| id == "openrouter" || id == "mistral"), Some("mistral"));
        assert_eq!(default_provider(Some("gemini"), None, |_| false), None);
    }

    #[test]
    fn a_saved_text_never_replaces_a_file() {
        let dir = std::env::temp_dir().join(format!("portik-transcript-save-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let first = write_text(&dir, None, "kayıt", "bir\niki").unwrap();
        let second = write_text(&dir.join("yok"), Some(&dir), "kayıt", "üç").unwrap();
        assert_eq!(std::fs::read_to_string(&first).unwrap(), "\u{feff}bir\r\niki");
        assert_eq!(second, dir.join("kayıt (2).txt"));
        let _ = std::fs::remove_dir_all(dir);
    }
}
