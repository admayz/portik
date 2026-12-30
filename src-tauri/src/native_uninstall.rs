
use std::os::windows::ffi::OsStrExt;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use windows::Win32::Foundation::{CloseHandle, HANDLE};
use windows::Win32::Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY};
use windows::Win32::System::Registry::{
    RegDeleteKeyValueW, RegDeleteTreeW, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE,
};
use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::{
    MessageBoxW, IDYES, MB_ICONINFORMATION, MB_ICONQUESTION, MB_OK, MB_TOPMOST, MB_YESNO, SW_SHOWNORMAL,
};
use windows::core::PCWSTR;

use crate::uninstall_registry::{
    desktop_dir, legacy_start_menu_dir, start_menu_programs_dir, wide, UNINSTALL_SUBKEY,
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const TITLE: &str = "Portik";

pub fn requested() -> bool {
    let by_arg = std::env::args().skip(1).any(|a| a == "--uninstall");
    let by_name = std::env::current_exe()
        .ok()
        .and_then(|p| p.file_name().map(|n| n.to_string_lossy().to_lowercase()))
        .is_some_and(|n| n == "uninstall.exe");
    by_arg || by_name
}

fn message(text: &str, flags: windows::Win32::UI::WindowsAndMessaging::MESSAGEBOX_STYLE) -> windows::Win32::UI::WindowsAndMessaging::MESSAGEBOX_RESULT {
    let text_w = wide(text);
    let title_w = wide(TITLE);
    unsafe { MessageBoxW(None, PCWSTR(text_w.as_ptr()), PCWSTR(title_w.as_ptr()), flags | MB_TOPMOST) }
}

pub fn is_elevated() -> bool {
    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION::default();
        let mut size = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            Some(&mut elevation as *mut _ as *mut _),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut size,
        )
        .is_ok();
        let _ = CloseHandle(token);
        ok && elevation.TokenIsElevated != 0
    }
}

fn relaunch_elevated(exe: &Path) -> bool {
    let exe_w: Vec<u16> = exe.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
    let verb_w = wide("runas");
    let args_w = wide("--uninstall");
    let result = unsafe {
        ShellExecuteW(None, PCWSTR(verb_w.as_ptr()), PCWSTR(exe_w.as_ptr()), PCWSTR(args_w.as_ptr()), None, SW_SHOWNORMAL)
    };
    (result.0 as isize) > 32
}

fn run_hidden(program: &str, args: &[&str]) -> Option<String> {
    std::process::Command::new(program)
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
}

fn remove_logon_task() {
    let _ = run_hidden("schtasks", &["/delete", "/tn", "Portik", "/f"]);
}

fn stop_running_portik() {
    let not_self = format!("PID ne {}", std::process::id());
    let filters = ["/FI", "IMAGENAME eq portik.exe", "/FI", not_self.as_str()];

    let still_running = || {
        run_hidden("tasklist", &filters).is_some_and(|out| out.to_lowercase().contains("portik.exe"))
    };

    let _ = run_hidden("taskkill", &filters);
    for _ in 0..16 {
        if !still_running() { return; }
        std::thread::sleep(std::time::Duration::from_millis(250));
    }

    let mut forced = vec!["/F"];
    forced.extend_from_slice(&filters);
    let _ = run_hidden("taskkill", &forced);
    for _ in 0..8 {
        if !still_running() { return; }
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
}

fn restore_taskbar_if_left_hidden() {
    crate::tray_promoted::restore();
    let Ok(appdata) = std::env::var("APPDATA") else { return };
    let flag: PathBuf = Path::new(&appdata).join("com.admayz.portik").join("taskbar_hidden.flag");
    if flag.exists() {
        crate::utils::set_taskbar_marker(flag.clone());
        crate::utils::restore_taskbar_after_crash();
        let _ = std::fs::remove_file(&flag);
    }
}

fn remove_shortcuts(all_users: bool) {
    let mut lnks = Vec::new();
    if let Some(d) = start_menu_programs_dir(all_users) { lnks.push(d.join("Portik.lnk")); }
    if let Some(d) = start_menu_programs_dir(all_users) { lnks.push(d.join("Portik.lnk")); }
    if let Some(d) = legacy_start_menu_dir(all_users) { lnks.push(d.join("Portik.lnk")); }
    if let Some(d) = desktop_dir(all_users) { lnks.push(d.join("Portik.lnk")); }
    for lnk in lnks {
        let _ = std::fs::remove_file(lnk);
    }
}

fn remove_registry(all_users: bool) {
    unsafe {
        let root = if all_users { HKEY_LOCAL_MACHINE } else { HKEY_CURRENT_USER };
        let subkey_w = wide(UNINSTALL_SUBKEY);
        let _ = RegDeleteTreeW(root, PCWSTR(subkey_w.as_ptr()));
        let install_key = wide(r"Software\admayz\portik");
        let _ = RegDeleteTreeW(root, PCWSTR(install_key.as_ptr()));

        let run_key = wide(r"Software\Microsoft\Windows\CurrentVersion\Run");
        let approved_key = wide(r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run");
        let value = wide("portik");
        let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, PCWSTR(run_key.as_ptr()), PCWSTR(value.as_ptr()));
        let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, PCWSTR(approved_key.as_ptr()), PCWSTR(value.as_ptr()));
    }
}

// Portik's own files in the install folder: portik.exe and the download engine that 1.0.4 and 1.0.5 had in `mdm`
const APP_FILES: &[&str] = &[
    "portik.exe",
    "uninstall.exe",
    ".install-scope",
    r"mdm\misterdownloadmanager.exe",
    r"mdm\misterdownloadmanager-cli.exe",
    r"mdm\misterdownloadmanager-mcp.exe",
    r"mdm\misterdownloadmanager-nmhost.exe",
    r"mdm\ATTRIBUTION.txt",
    r"mdm\LICENSE.txt",
    r"mdm\SOURCE.txt",
    r"mdm\misterdownloadmanager.exe.old",
];
// The engine's own folders in `mdm`: its browser extension, ffmpeg, and the state it keeps when run by itself
const ENGINE_DIRS: &[&str] = &["extension", "ffmpeg", "data"];

/// Deletes only Portik's own files, then `mdm` and the folder itself if nothing else is left in them. The engine can
/// outlive Portik and hold its own file, so it is stopped first (only the one running from Portik's folders). Its
/// folders go only when the engine was really there, and never through a link to somewhere else. The folder arrives in
/// $env:PORTIK_DIR, so nothing in its name is ever read as script; the engine fetched later is in $env:PORTIK_ENGINE_DIR.
fn remove_app_files_command(pid: u32, run_once: &str) -> String {
    let names = APP_FILES.iter().map(|f| format!("'{f}'")).collect::<Vec<_>>().join(", ");
    let engine_dirs = ENGINE_DIRS.iter().map(|d| format!("'{d}'")).collect::<Vec<_>>().join(", ");
    format!(
        "Wait-Process -Id {pid} -ErrorAction SilentlyContinue; \
         $dir = $env:PORTIK_DIR; \
         $engine = Join-Path $dir 'mdm'; \
         $own = $env:PORTIK_ENGINE_DIR; \
         $had_engine = Test-Path -LiteralPath (Join-Path $engine 'misterdownloadmanager.exe'); \
         Get-Process -Name 'misterdownloadmanager*' -ErrorAction SilentlyContinue | \
           Where-Object {{ $_.Path -and (Split-Path -Parent $_.Path) -in $engine, $own }} | \
           Stop-Process -Force -PassThru -ErrorAction SilentlyContinue | Wait-Process -Timeout 10 -ErrorAction SilentlyContinue; \
         $files = @({names}) | ForEach-Object {{ Join-Path $dir $_ }}; \
         $left = {{ @($files | Where-Object {{ Test-Path -LiteralPath $_ }}) }}; \
         for ($i = 0; $i -lt 40 -and (& $left).Count; $i++) {{ \
           & $left | ForEach-Object {{ Remove-Item -LiteralPath $_ -Force -ErrorAction SilentlyContinue -ErrorVariable +failed }}; \
           if ((& $left).Count) {{ Start-Sleep -Milliseconds 500 }} \
         }}; \
         @(if ($had_engine) {{ @({engine_dirs}) | ForEach-Object {{ Join-Path $engine $_ }} }}; $own) | Where-Object {{ $_ -and (Test-Path -LiteralPath $_) }} | ForEach-Object {{ \
           if (-not (@(Get-Item -LiteralPath $_ -Force) + @(Get-ChildItem -LiteralPath $_ -Recurse -Force) | Where-Object {{ $_.Attributes -band [IO.FileAttributes]::ReparsePoint }})) {{ \
             Remove-Item -LiteralPath $_ -Recurse -Force -ErrorAction SilentlyContinue \
           }} \
         }}; \
         if ((Test-Path -LiteralPath $engine) -and -not (Get-ChildItem -LiteralPath $engine -Force)) {{ \
           Remove-Item -LiteralPath $engine -Force -ErrorAction SilentlyContinue \
         }}; \
         if ((& $left).Count) {{ \
           Add-Content (Join-Path $env:TEMP 'portik-uninstall.log') ('Could not remove Portik files from ' + $dir + ': ' + ($failed | Out-String)); \
           $q = [string][char]34; \
           $del = 'cmd /c del /f /q ' + (($files | ForEach-Object {{ $q + $_ + $q }}) -join ' '); \
           New-ItemProperty -Path '{run_once}' -Name 'PortikCleanup' -Value $del -Force -ErrorAction SilentlyContinue | Out-Null \
         }} elseif (-not (Get-ChildItem -LiteralPath $dir -Force)) {{ \
           Remove-Item -LiteralPath $dir -Force -ErrorAction SilentlyContinue \
         }}"
    )
}

pub fn run() {
    let Ok(exe) = std::env::current_exe() else { return };
    let Some(install_dir) = exe.parent().map(Path::to_path_buf) else { return };

    let all_users = crate::uninstall_registry::install_scope(&install_dir).unwrap_or(false);

    if all_users && !is_elevated() {
        if !relaunch_elevated(&exe) {
            message("Portik was installed for all users, so uninstalling it needs administrator permission.", MB_OK | MB_ICONINFORMATION);
        }
        return;
    }

    if message(
        "Uninstall Portik?\n\nThis removes the app and its shortcuts. Your settings are kept in case you reinstall.",
        MB_YESNO | MB_ICONQUESTION,
    ) != IDYES
    {
        return;
    }

    stop_running_portik();
    restore_taskbar_if_left_hidden();
    remove_logon_task();
    remove_shortcuts(all_users);
    remove_registry(all_users);

    let run_once = if all_users {
        r"HKLM:\Software\Microsoft\Windows\CurrentVersion\RunOnce"
    } else {
        r"HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce"
    };
    let ps_command = remove_app_files_command(std::process::id(), run_once);
    let spawn = |flags: u32| {
        std::process::Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_command])
            .env("PORTIK_DIR", &install_dir)
            .env("PORTIK_ENGINE_DIR", crate::engine::folder().unwrap_or_default())
            .current_dir(std::env::temp_dir())
            .creation_flags(flags)
            .spawn()
    };
    let spawned = spawn(CREATE_NO_WINDOW | 0x0100_0000).or_else(|_| spawn(CREATE_NO_WINDOW));

    if spawned.is_err() {
        let text = format!("Portik was unregistered, but its files couldn't be removed automatically. You can delete {} yourself from:\n\n{}", APP_FILES.join(", "), install_dir.display());
        message(&text, MB_OK | MB_ICONINFORMATION);
        return;
    }
    message("Portik has been uninstalled.", MB_OK | MB_ICONINFORMATION);
}

#[cfg(test)]
mod tests {
    use std::os::windows::process::CommandExt;

    fn run(dir: &std::path::Path) {
        let script = super::remove_app_files_command(u32::MAX - 1, r"HKCU:\Software\PortikTestUnused");
        let ok = std::process::Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .env("PORTIK_DIR", dir)
            .env("PORTIK_ENGINE_DIR", dir.with_file_name("engine"))
            .creation_flags(0x0800_0000)
            .status()
            .unwrap();
        assert!(ok.success());
    }

    #[test]
    fn uninstall_leaves_everything_that_is_not_portiks() {
        let base = std::env::temp_dir().join(format!("portik-uninstall-test-{}", std::process::id()));
        let dir = base.join("Adem\u{2019}s $(throw) 'portik'");
        std::fs::create_dir_all(dir.join(r"mdm\data")).unwrap();
        std::fs::create_dir_all(dir.join(r"mdm\extension\chromium")).unwrap();
        for f in ["portik.exe", "uninstall.exe", "mine.txt", r"mdm\misterdownloadmanager.exe", r"mdm\misterdownloadmanager-cli.exe", r"mdm\mine.txt", r"mdm\data\downloads.json", r"mdm\extension\chromium\page.js"] {
            std::fs::write(dir.join(f), b"x").unwrap();
        }
        std::fs::create_dir_all(base.join(r"engine\ffmpeg")).unwrap();
        std::fs::write(base.join(r"engine\misterdownloadmanager.exe"), b"x").unwrap();
        run(&dir);
        assert!(!base.join("engine").exists(), "the engine fetched later goes too");
        assert!(!dir.join("portik.exe").exists() && !dir.join("uninstall.exe").exists());
        assert!(dir.join("mine.txt").exists());
        assert!(!dir.join("mdm").join("misterdownloadmanager.exe").exists() && !dir.join("mdm").join("misterdownloadmanager-cli.exe").exists());
        assert!(dir.join("mdm").join("mine.txt").exists());
        assert!(!dir.join("mdm").join("data").exists() && !dir.join("mdm").join("extension").exists());
        std::fs::remove_file(dir.join("mine.txt")).unwrap();
        std::fs::remove_file(dir.join("mdm").join("mine.txt")).unwrap();
        // No engine there: a folder that only shares a name with its own is somebody else's.
        std::fs::create_dir_all(dir.join(r"mdm\data")).unwrap();
        std::fs::write(dir.join(r"mdm\data\mine.txt"), b"x").unwrap();
        run(&dir);
        assert!(dir.join(r"mdm\data\mine.txt").exists());
        std::fs::remove_dir_all(dir.join("mdm")).unwrap();
        run(&dir);
        assert!(!dir.exists(), "an empty folder goes too");
        let _ = std::fs::remove_dir_all(&base);
    }
}
