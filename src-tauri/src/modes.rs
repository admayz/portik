//! Work modes: one press opens programs, puts the windows in their places and sets the sound and focus. A mode never
//! closes a program or a window, so nothing unsaved can be lost.
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::HWND;
use windows::Win32::System::Com::{COINIT_APARTMENTTHREADED, COINIT_MULTITHREADED};
use windows::Win32::UI::WindowsAndMessaging::{IsIconic, ShowWindowAsync, SW_RESTORE};

mod plan;
use plan::{App, Mode, Report};

use crate::run_program::with_com;
use crate::types::AppInfo;

/// A second press while a program is still loading must not start it twice.
const STARTING: Duration = Duration::from_secs(20);
/// How long the layout waits for the windows of programs just started, or of one just brought back.
const START_WAIT: Duration = Duration::from_secs(45);
const RESTORE_WAIT: Duration = Duration::from_secs(10);

/// What modes started lately. Held while programs are opened, so two presses can't both start one.
static STARTED: Mutex<Vec<(String, Instant)>> = Mutex::new(Vec::new());

fn list(app: &AppHandle) -> Vec<Mode> {
    crate::utils::get_setting_str(app, "portik-modes").map(|text| plan::parse(&text)).unwrap_or_default()
}

/// The shortcut of every mode that has one, as (mode id, shortcut).
pub fn shortcuts(app: &AppHandle) -> Vec<(String, String)> {
    list(app).into_iter().filter(|m| !m.shortcut.trim().is_empty()).map(|m| (m.id, m.shortcut)).collect()
}

#[tauri::command]
pub fn mode_apply(app: AppHandle, id: String) -> Result<(), String> {
    apply(&app, &id)
}

/// Returns at once: the work is done off the main and hotkey threads.
pub fn apply(app: &AppHandle, id: &str) -> Result<(), String> {
    let mode = list(app).into_iter().find(|m| m.id == id).ok_or("Mod bulunamadı")?;
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || run(&app, &mode));
    Ok(())
}

fn run(app: &AppHandle, mode: &Mode) {
    let mut report = Report { focus: mode.focus, ..Default::default() };
    if let Some(on) = mode.focus {
        let _ = app.emit_to("main", "mode-focus", on);
    }
    sound(mode, &mut report);
    let restored = programs(app, &mode.apps, &mut report);
    if let Some(name) = &mode.layout {
        report.layout = crate::window_layouts::layout_list(app.clone()).is_ok_and(|all| all.iter().any(|l| &l.name == name));
        report.no_layout = (!report.layout).then(|| name.clone());
    }
    // Said before the layout waits for the windows, or the answer to a press would come up to 45 seconds late.
    // Every language but English gets the Turkish line: the card translates it like the other notices.
    let body = report.text(crate::i18n::language(app) != "en");
    let _ = app.emit("notification-toast", serde_json::json!({ "app": "Çalışma modu", "title": mode.name, "body": body, "icon": null, "aumid": "", "asked": true }));
    if let (Some(name), true) = (&mode.layout, report.layout) {
        let wait = if report.starting > 0 { START_WAIT } else if restored { RESTORE_WAIT } else { Duration::ZERO };
        if let Err(e) = crate::window_layouts::bring(app, name, wait) {
            crate::diagnostics::log(&format!("work mode: window layout: {e}"));
        }
    }
}

fn sound(mode: &Mode, report: &mut Report) {
    if let Some(output) = &mode.output {
        if !crate::audio_devices::is_active(&output.id) {
            // A volume meant for headphones must not blast from the speakers.
            report.no_output = Some(output.name.clone());
            return;
        }
        if let Err(e) = crate::audio_devices::set_default(&output.id) {
            crate::diagnostics::log(&format!("work mode: sound output: {e}"));
            report.sound_failed = true;
            return;
        }
        report.output = Some(output.name.clone());
    }
    if let Some(volume) = mode.volume {
        match crate::audio_devices::set_volume(volume as f32 / 100.0) {
            Ok(()) => report.volume = Some(volume as u8),
            Err(e) => {
                crate::diagnostics::log(&format!("work mode: volume: {e}"));
                report.sound_failed = true;
            }
        }
    }
}

fn as_app(window: AppInfo) -> App {
    App { name: window.name, path: window.path, args: window.args, exe: window.executable }
}

/// Every open window but Portik's own.
fn open_windows() -> Vec<(isize, App)> {
    with_com(COINIT_MULTITHREADED, crate::commands::window_list)
        .into_iter()
        .filter_map(|w| Some((w.hwnd?, as_app(w))))
        .filter(|(_, a)| !plan::exe_of(a).eq_ignore_ascii_case("portik.exe") && !a.path.to_lowercase().ends_with("\\portik.exe"))
        .collect()
}

/// A shortcut as what it starts, which is what its window will be.
fn followed(app: &App) -> App {
    if !app.path.to_lowercase().ends_with(".lnk") {
        return app.clone();
    }
    match with_com(COINIT_APARTMENTTHREADED, || crate::utils::resolve_shortcut(&app.path)) {
        Some((target, args)) => App { name: app.name.clone(), path: target, args: Some(format!("{args} {}", app.args.as_deref().unwrap_or_default())), exe: None },
        None => app.clone(),
    }
}

/// An absolute path with nothing there. Store apps update into new folders and are opened by id, so those don't count.
fn missing(path: &str) -> bool {
    let absolute = path.get(1..3).is_some_and(|s| s == ":\\" || s == ":/") || path.starts_with("\\\\");
    absolute && !path.to_lowercase().contains("\\windowsapps\\") && !Path::new(path).exists() && crate::taskbar_pins::resolve_stale_exe(path).is_none()
}

/// Opens what is not open. Answers whether a minimized window was brought back.
fn programs(app: &AppHandle, wanted: &[App], report: &mut Report) -> bool {
    if wanted.is_empty() {
        return false;
    }
    let mut started = STARTED.lock().unwrap_or_else(|e| e.into_inner());
    started.retain(|(_, at)| at.elapsed() < STARTING);
    let open = open_windows();
    let (mut restored, mut fronted) = (false, false);
    // The same program twice in a mode, as a shortcut and as its file, is opened once.
    let mut seen: Vec<App> = Vec::new();
    for want in wanted {
        let known = followed(want);
        if seen.iter().any(|s| plan::same_program(s, &known)) {
            continue;
        }
        let windows: Vec<HWND> = open.iter().filter(|(_, w)| plan::same_program(&known, w)).map(|(h, _)| HWND(*h as *mut _)).collect();
        // A shortcut can outlive its program; Windows would then open a box asking about it.
        let gone = missing(&want.path) || missing(&known.path);
        seen.push(known);
        let key = format!("{}\n{}", want.path.to_lowercase(), want.args.as_deref().unwrap_or_default());
        if !windows.is_empty() {
            // It has arrived; closed after this, it may be started at once.
            started.retain(|(k, _)| *k != key);
            report.open += 1;
            if windows.iter().all(|&h| unsafe { IsIconic(h) }.as_bool()) {
                restored |= unsafe { ShowWindowAsync(windows[0], SW_RESTORE) }.0 != 0;
            }
            continue;
        }
        if gone {
            report.missing.push(want.name.clone());
            continue;
        }
        report.starting += 1;
        if started.iter().any(|(k, _)| *k == key) {
            continue;
        }
        if !fronted {
            fronted = true;
            if let Some(main) = app.get_webview_window("main") {
                crate::commands::take_foreground(&main.as_ref().window());
            }
        }
        with_com(COINIT_APARTMENTTHREADED, || crate::commands::launch_path(&want.path, want.args.as_deref()));
        started.push((key, Instant::now()));
    }
    restored
}

/// The programs with an open window, for "add the open programs".
#[tauri::command(async)]
pub fn mode_open_apps() -> Vec<App> {
    let mut out: Vec<App> = Vec::new();
    for (_, mut app) in open_windows() {
        let exe = plan::exe_of(&app);
        let id = !app.path.contains('\\');
        // Without an app id these say nothing about which program to start.
        if !id && (exe == "applicationframehost.exe" || exe == "conhost.exe") {
            continue;
        }
        if id {
            app.exe = None;
        }
        let twin = |a: &App| a.path.eq_ignore_ascii_case(&app.path) && a.args == app.args;
        if !out.iter().any(twin) {
            out.push(app);
        }
    }
    out
}
