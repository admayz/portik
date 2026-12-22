//! Asking questions from the notch's window: the user's own OpenCode answers, so no key lives in Portik.
//! It runs read-only (the "plan" agent) in an empty folder, so a question can never change a file.
//! With Argus installed, questions can also read its process and history data over MCP (read-only as well).
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

/// The answering model, through the user's own OpenRouter login in OpenCode.
const MODEL: &str = "openrouter/deepseek/deepseek-v4.1-flash";

#[derive(serde::Serialize, Debug)]
pub struct Answer {
    text: String,
    session: String,
}

/// opencode.exe from the PATH, from npm's shim folder, or from its own installer's folder.
fn find() -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    if let Some(home) = std::env::var_os("USERPROFILE") {
        dirs.push(PathBuf::from(home).join(".opencode").join("bin"));
    }
    if let Some(files) = std::env::var_os("ProgramFiles") {
        dirs.push(PathBuf::from(files).join("nodejs"));
    }
    if let Some(roaming) = std::env::var_os("APPDATA") {
        dirs.push(PathBuf::from(roaming).join("npm"));
    }
    dirs.iter()
        .flat_map(|d| [d.join("opencode.exe"), d.join("node_modules").join("opencode-ai").join("bin").join("opencode.exe")])
        .find(|p| p.is_file())
}

/// Any language pair, one-shot: the same model, no conversation kept.
pub fn translate(text: &str, from: &str, to: &str, model: Option<String>) -> Result<String, String> {
    let source = if from == "auto" { String::new() } else { format!(" from {from}") };
    // "auto": Turkish goes to English, anything else to Turkish.
    let target = if to == "auto" { "English if it is Turkish, otherwise Turkish".to_string() } else { to.to_string() };
    let prompt = format!("Translate the text between the <<< >>> marks{source} to {target}. Reply with the translation only, nothing else.\n<<<\n{text}\n>>>");
    run(prompt, None, model, false).map(|a| a.text.trim().to_string())
}

/// Song lyrics to Turkish line by line (numbered, so a skipped line does not shift the rest).
pub fn translate_lines(lines: &[String], model: Option<String>) -> Result<Vec<String>, String> {
    let numbered: Vec<String> = lines.iter().take(150).enumerate().map(|(i, l)| format!("{}: {}", i + 1, l)).collect();
    let prompt = format!("Translate each numbered song lyric line to Turkish. Reply with the same numbering, one line each, nothing else.\n{}", numbered.join("\n"));
    let out = run(prompt, None, model, false)?.text;
    let mut result = vec![String::new(); lines.len()];
    for line in out.lines() {
        if let Some((n, text)) = line.split_once(':') {
            if let Ok(n) = n.trim().parse::<usize>() {
                if n >= 1 && n <= result.len() {
                    result[n - 1] = text.trim().to_string();
                }
            }
        }
    }
    Ok(result)
}

/// The chosen model, or the built-in one when the chosen one is refused (an expired key, say).
fn run(prompt: String, session: Option<String>, model: Option<String>, question: bool) -> Result<Answer, String> {
    match run_with(prompt.clone(), session.clone(), model.clone(), question) {
        Err(_) if model.as_deref().is_some_and(|m| m != MODEL) => run_with(prompt, None, None, question),
        other => other,
    }
}

/// OpenCode reads this from the folder it runs in: Argus becomes a tool for questions asked in that folder only.
fn argus_config(exe: &str) -> String {
    serde_json::json!({ "mcp": { "argus": { "type": "local", "command": [exe, "--mcp"], "enabled": true } } }).to_string()
}

fn run_with(prompt: String, session: Option<String>, model: Option<String>, question: bool) -> Result<Answer, String> {
    let exe = find().ok_or("OpenCode kurulu değil (npm i -g opencode-ai) ya da PATH'te yok")?;
    // Translations get their own folder: no tools to start, nothing extra to send.
    let dir = std::env::temp_dir().join(if question { "portik-ask" } else { "portik-translate" });
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    if question {
        let argus = std::env::var_os("ProgramFiles").map(|p| PathBuf::from(p).join("Argus").join("argus.exe")).filter(|p| p.is_file());
        let config = dir.join("opencode.json");
        match argus {
            Some(p) => std::fs::write(config, argus_config(&p.to_string_lossy())).map_err(|e| e.to_string())?,
            None => drop(std::fs::remove_file(config)),
        }
    }
    // Only a plain "provider/model" id is passed on.
    let model = model.filter(|m| m.contains('/') && !m.starts_with('-') && !m.contains(char::is_whitespace));
    let mut cmd = Command::new(exe);
    cmd.args(["run", "--format", "json", "--agent", "plan", "-m", model.as_deref().unwrap_or(MODEL), "--dir"]).arg(&dir);
    if let Some(id) = session.filter(|s| s.starts_with("ses_")) {
        cmd.args(["-s", &id]);
    }
    // After "--" so a question that starts with a dash is still a question.
    let mut child = cmd.arg("--").arg(prompt).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).creation_flags(0x0800_0000).spawn().map_err(|e| e.to_string())?;
    let mut out = child.stdout.take().ok_or("OpenCode açılmadı")?;
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut s = String::new();
        let _ = out.read_to_string(&mut s);
        let _ = tx.send(s);
    });
    let Ok(raw) = rx.recv_timeout(Duration::from_secs(180)) else {
        let _ = child.kill();
        return Err("OpenCode 3 dakikada cevap vermedi".into());
    };
    let _ = child.wait();
    parse(&raw)
}

/// One JSON event per line: the answer is in the "text" ones, the conversation's id in all of them.
fn parse(raw: &str) -> Result<Answer, String> {
    let (mut text, mut session, mut problem) = (Vec::new(), String::new(), None);
    for line in raw.lines() {
        let Ok(event) = serde_json::from_str::<serde_json::Value>(line) else { continue };
        if let Some(id) = event["sessionID"].as_str() {
            session = id.to_string();
        }
        match event["type"].as_str() {
            Some("text") => text.extend(event["part"]["text"].as_str().map(str::to_string)),
            Some("error") => problem = event["error"]["data"]["message"].as_str().or(event["error"]["message"].as_str()).map(str::to_string),
            _ => {}
        }
    }
    let text = text.join("\n\n");
    if text.trim().is_empty() {
        return Err(problem.unwrap_or_else(|| "Cevap gelmedi: OpenCode'a bir model bağlı mı? (opencode auth login)".into()));
    }
    Ok(Answer { text, session })
}

#[tauri::command]
pub async fn ask_opencode(prompt: String, session: Option<String>, model: Option<String>) -> Result<Answer, String> {
    if prompt.trim().is_empty() || prompt.chars().count() > 8000 {
        return Err("Soru boş ya da 8000 harften uzun".into());
    }
    tauri::async_runtime::spawn_blocking(move || run(prompt, session, model, true)).await.map_err(|e| e.to_string())?
}

/// Every "provider/model" the user's OpenCode can reach.
#[tauri::command]
pub async fn ask_models() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let exe = find().ok_or("OpenCode kurulu değil")?;
        let out = Command::new(exe).arg("models").stdin(Stdio::null()).creation_flags(0x0800_0000).output().map_err(|e| e.to_string())?;
        Ok(String::from_utf8_lossy(&out.stdout).lines().map(str::trim).filter(|l| l.contains('/') && !l.contains(char::is_whitespace)).map(String::from).collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    #[test]
    fn argus_is_offered_as_a_local_tool() {
        let v: serde_json::Value = serde_json::from_str(&super::argus_config(r"C:\Argus\argus.exe")).unwrap();
        assert_eq!(v["mcp"]["argus"]["command"][0], r"C:\Argus\argus.exe");
        assert_eq!(v["mcp"]["argus"]["command"][1], "--mcp");
    }

    #[test]
    fn answer_and_session_come_out_of_the_events() {
        let raw = "{\"type\":\"step_start\",\"sessionID\":\"ses_a\"}\nnot json\n{\"type\":\"text\",\"sessionID\":\"ses_a\",\"part\":{\"text\":\"pong\"}}\n";
        let a = super::parse(raw).unwrap();
        assert_eq!((a.text.as_str(), a.session.as_str()), ("pong", "ses_a"));
        assert!(super::parse("{\"type\":\"error\",\"error\":{\"data\":{\"message\":\"no model\"}}}").unwrap_err().contains("no model"));
    }
}
