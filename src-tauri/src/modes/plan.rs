//! What a work mode holds, which open window belongs to which of its programs and what to say afterwards, without
//! touching Windows, so it can be tested anywhere.
use serde::{Deserialize, Serialize};
use serde_json::Value;

// The same limits as in src/modes.ts.
pub const MODES_MAX: usize = 12;
const APPS_MAX: usize = 20;

#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
#[serde(default)]
pub struct App {
    pub name: String,
    pub path: String,
    pub args: Option<String>,
    pub exe: Option<String>,
}

#[derive(Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Output {
    pub id: String,
    pub name: String,
}

/// Every part but the name is optional: what is not set is left as it is.
#[derive(Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Mode {
    pub id: String,
    pub name: String,
    pub apps: Vec<App>,
    pub layout: Option<String>,
    pub volume: Option<f64>,
    pub output: Option<Output>,
    pub focus: Option<bool>,
    pub shortcut: String,
}

/// The saved list. A broken value is an empty list, a broken mode is left out.
pub fn parse(text: &str) -> Vec<Mode> {
    let list: Vec<Value> = serde_json::from_str(text).unwrap_or_default();
    list.into_iter()
        .filter_map(|v| serde_json::from_value::<Mode>(v).ok())
        .filter(|m| !m.id.is_empty())
        .take(MODES_MAX)
        .map(|mut m| {
            m.apps.retain(|a| !a.path.trim().is_empty());
            m.apps.truncate(APPS_MAX);
            m.layout = m.layout.filter(|l| !l.is_empty());
            m.output = m.output.filter(|o| !o.id.is_empty());
            m.volume = m.volume.map(|v| v.clamp(0.0, 100.0).round());
            m
        })
        .collect()
}

// ── Is it already open? (the sense of isSameApp and findRunningApp in src/Dock.tsx) ──

fn web_app(args: Option<&str>) -> Option<&str> {
    let id = args?.split("--app-id=").nth(1)?.get(..32)?;
    id.bytes().all(|b| (b'a'..=b'p').contains(&b)).then_some(id)
}

/// The shell app id, lowercase and without the folder it is opened through. None for a file path.
fn aumid(path: &str) -> Option<String> {
    let lower = path.trim().to_lowercase();
    let id = lower.strip_prefix("shell:appsfolder\\").unwrap_or(&lower);
    (!id.is_empty() && !id.contains(['\\', '/']) && !id.ends_with(".exe") && !id.ends_with(".lnk")).then(|| id.to_string())
}

/// `microsoft.windowsterminal_8wekyb3d8bbwe` of an app id or of a path under WindowsApps.
fn family(path: &str) -> Option<String> {
    let lower = path.to_lowercase().replace('/', "\\");
    let publisher = |p: &str| p.len() == 13 && p.bytes().all(|b| b.is_ascii_alphanumeric());
    if let Some(id) = aumid(path) {
        let (family, _) = id.split_once('!')?;
        return family.rsplit_once('_').filter(|(_, p)| publisher(p)).map(|_| family.to_string());
    }
    let folder = lower.split("\\windowsapps\\").nth(1)?.split('\\').next()?;
    let (before, hash) = folder.rsplit_once("__")?;
    publisher(hash).then(|| format!("{}_{hash}", before.split('_').next().unwrap_or_default()))
}

/// The program's file name, lowercase. Squirrel's `Update.exe --processStart X.exe` is X.exe.
pub fn exe_of(app: &App) -> String {
    let file = |p: &str| p.rsplit(['\\', '/']).next().unwrap_or_default().to_lowercase();
    let lower = app.args.as_deref().unwrap_or_default().to_lowercase();
    if file(&app.path) == "update.exe" {
        if let Some(rest) = lower.split_once("--processstart").map(|(_, r)| r.trim_start_matches(['=', ' '])) {
            let name = match rest.strip_prefix('"') {
                Some(quoted) => quoted.split('"').next(),
                None => rest.split_whitespace().next(),
            };
            if let Some(name) = name.filter(|n| !n.is_empty()) {
                return file(name);
            }
        }
    }
    if let Some(exe) = app.exe.as_deref().filter(|e| !e.is_empty()) {
        return file(exe);
    }
    let name = file(&app.path);
    match name.strip_suffix(".lnk") {
        Some(stem) => format!("{stem}.exe"),
        None if !app.path.contains(['\\', '/']) && !name.ends_with(".exe") => format!("{name}.exe"),
        None => name,
    }
}

fn browser(exe: &str) -> bool {
    ["msedge.exe", "chrome.exe", "brave.exe", "vivaldi.exe", "firefox.exe", "chrome_proxy.exe", "msedge_proxy.exe", "applicationframehost.exe"].contains(&exe)
}

/// Whether the window of `open` is the program `want`. Shortcuts must already be followed to their targets.
pub fn same_program(want: &App, open: &App) -> bool {
    // A web app is only itself: never another one, never the browser it runs in.
    let (a, b) = (web_app(want.args.as_deref()), web_app(open.args.as_deref()));
    if a.is_some() || b.is_some() {
        // One side can lack the argument; the browser's own app id of a web app says the same.
        let crx = |p: &str| aumid(p).filter(|id| id.contains("_crx_"));
        return a == b || crx(&want.path).is_some_and(|id| crx(&open.path) == Some(id));
    }
    let same_family = || family(&want.path).is_some_and(|f| family(&open.path) == Some(f));
    match (aumid(&want.path), aumid(&open.path)) {
        (Some(x), Some(y)) => x == y || same_family(),
        (None, None) => {
            let (x, y) = (exe_of(want), exe_of(open));
            want.path.eq_ignore_ascii_case(&open.path) && !browser(&x) || x.ends_with(".exe") && x == y
        }
        (x, y) => {
            let (file, id) = match (x, y) {
                (Some(id), _) => (open, id),
                (_, y) => (want, y.unwrap_or_default()),
            };
            let exe = exe_of(file);
            // A bare name ("Chrome", "MSEdge"), and File Explorer pinned from Start.
            if same_family() || exe == format!("{id}.exe") || id == "microsoft.windows.explorer" && exe == "explorer.exe" {
                return true;
            }
            if browser(&exe) {
                return false;
            }
            let (na, nb) = (want.name.to_lowercase(), open.name.to_lowercase());
            let stem = exe.strip_suffix(".exe").unwrap_or(&exe);
            !na.is_empty() && !nb.is_empty() && (na.contains(&nb) || nb.contains(&na)) && stem.len() >= 3 && id.contains(stem)
        }
    }
}

// ── What is said afterwards ─────────────────────────────────────────────────────

#[derive(Default)]
pub struct Report {
    /// Programs on their way.
    pub starting: usize,
    /// Programs that were open already.
    pub open: usize,
    pub layout: bool,
    pub output: Option<String>,
    pub volume: Option<u8>,
    pub focus: Option<bool>,
    pub missing: Vec<String>,
    pub no_output: Option<String>,
    pub sound_failed: bool,
    pub no_layout: Option<String>,
}

impl Report {
    pub fn text(&self, turkish: bool) -> String {
        let say = |tr: String, en: String| if turkish { tr } else { en };
        let mut parts = Vec::new();
        // The card has room for two lines, so what went wrong comes first.
        if !self.missing.is_empty() {
            let names = self.missing.join(", ");
            parts.push(say(format!("Bulunamadı: {names}"), format!("Not found: {names}")));
        }
        if let Some(name) = &self.no_output {
            parts.push(say(format!("Ses aygıtı bağlı değil: {name} (ses değiştirilmedi)"), format!("Sound device not connected: {name} (sound left as it is)")));
        }
        if self.sound_failed {
            parts.push(say("Ses ayarlanamadı".into(), "Could not set the sound".into()));
        }
        if let Some(name) = &self.no_layout {
            parts.push(say(format!("Pencere düzeni bulunamadı: {name}"), format!("Window layout not found: {name}")));
        }
        match (self.starting, self.open) {
            (0, 0) => {}
            (0, _) => parts.push(say("programlar zaten açık".into(), "programs are already open".into())),
            (n, _) => parts.push(say(format!("{n} program açılıyor"), format!("opening {n} program{}", if n == 1 { "" } else { "s" }))),
        }
        if self.layout {
            parts.push(say("pencereler yerleşiyor".into(), "placing windows".into()));
        }
        if let Some(name) = &self.output {
            parts.push(say(format!("ses çıkışı: {name}"), format!("sound output: {name}")));
        }
        if let Some(v) = self.volume {
            parts.push(say(format!("ses %{v}"), format!("volume {v}%")));
        }
        if let Some(on) = self.focus {
            parts.push(if on { say("odak açık".into(), "focus on".into()) } else { say("odak kapalı".into(), "focus off".into()) });
        }
        if parts.is_empty() {
            return say("Ayarlanacak bir şey yok".into(), "Nothing to set".into());
        }
        parts.join(" · ")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn app(name: &str, path: &str, args: &str) -> App {
        App { name: name.into(), path: path.into(), args: (!args.is_empty()).then(|| args.into()), exe: None }
    }

    #[test]
    fn a_broken_value_is_an_empty_list() {
        assert!(parse("").is_empty() && parse("{}").is_empty() && parse("broken").is_empty());
        let got = parse(r#"[{"id":"a","name":"İş","volume":130,"layout":"","apps":[{"path":""},{"path":"x.exe"}]},{"name":"no id"},5,{"id":"b","apps":"no"}]"#);
        assert_eq!(got.len(), 1);
        assert_eq!((got[0].volume, got[0].layout.clone(), got[0].apps.len(), got[0].focus), (Some(100.0), None, 1, None));
    }

    #[test]
    fn programs_match_their_windows() {
        let code = app("Visual Studio Code", r"C:\Apps\Code\Code.exe", "");
        assert!(same_program(&code, &app("Code", r"c:\apps\code\code.exe", "")));
        assert!(same_program(&code, &app("Code", r"D:\other\Code.exe", "")));
        assert!(same_program(&app("Visual Studio Code", "Microsoft.VisualStudioCode", ""), &code));
        assert!(!same_program(&app("Notepad", "Microsoft.VisualStudioCode", ""), &code));
        let discord = app("Discord", r"C:\u\Discord\Update.exe", "--processStart Discord.exe");
        assert!(same_program(&discord, &app("Discord", r"C:\u\Discord\app-1.0\Discord.exe", "")));
        assert!(!same_program(&discord, &app("Slack", r"C:\u\slack\Update.exe", "--processStart \"slack.exe\"")));
    }

    #[test]
    fn store_apps_match_by_id_or_family() {
        let pin = app("Terminal", r"shell:AppsFolder\Microsoft.WindowsTerminal_8wekyb3d8bbwe!App", "");
        assert!(same_program(&pin, &app("Terminal", "microsoft.windowsterminal_8wekyb3d8bbwe!app", "")));
        assert!(same_program(&pin, &app("Terminal", r"C:\Program Files\WindowsApps\Microsoft.WindowsTerminal_1.2.3.0_x64__8wekyb3d8bbwe\WindowsTerminal.exe", "")));
        assert!(!same_program(&pin, &app("Calculator", "Microsoft.WindowsCalculator_8wekyb3d8bbwe!App", "")));
    }

    #[test]
    fn web_apps_and_their_browser_stay_apart() {
        let chrome = r"C:\g\chrome.exe";
        let (one, two) = (format!("--app-id={}", "a".repeat(32)), format!("--profile-directory=Default --app-id={}", "b".repeat(32)));
        let (mail, chat, browser) = (app("Mail", chrome, &one), app("Chat", chrome, &two), app("Google Chrome", chrome, ""));
        assert!(same_program(&mail, &mail) && same_program(&browser, &browser));
        assert!(!same_program(&mail, &chat) && !same_program(&browser, &mail) && !same_program(&mail, &browser));
        assert!(same_program(&app("Google Chrome", "Chrome", ""), &browser));
        assert!(same_program(&app("Mail", "Chrome._crx_aaaa", ""), &app("Mail", "Chrome._crx_aaaa", &one)));
        assert!(!same_program(&app("Mail", "Chrome._crx_aaaa", ""), &app("Chat", "Chrome._crx_bbbb", &two)));
        assert!(!same_program(&browser, &app("Google Chrome Remote", "chrome.example_abcdefghijklm!App", "")));
    }

    #[test]
    fn says_what_happened_in_both_languages() {
        let r = Report { starting: 3, layout: true, volume: Some(40), focus: Some(true), missing: vec!["Figma".into()], ..Default::default() };
        assert_eq!(r.text(true), "Bulunamadı: Figma · 3 program açılıyor · pencereler yerleşiyor · ses %40 · odak açık");
        assert_eq!(r.text(false), "Not found: Figma · opening 3 programs · placing windows · volume 40% · focus on");
        assert_eq!(Report::default().text(true), "Ayarlanacak bir şey yok");
    }
}
