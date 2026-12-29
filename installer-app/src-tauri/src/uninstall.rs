use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const CREATE_BREAKAWAY_FROM_JOB: u32 = 0x0100_0000;

fn portik_running() -> bool {
    std::process::Command::new(crate::elevate::system_exe("tasklist.exe"))
        .args(["/FI", "IMAGENAME eq portik.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .is_ok_and(|o| String::from_utf8_lossy(&o.stdout).contains("portik.exe"))
}

/// Windows does not let a running program's file be replaced or deleted.
pub fn stop_running_portik() {
    if !portik_running() {
        return;
    }
    let _ = std::process::Command::new(crate::elevate::system_exe("taskkill.exe"))
        .args(["/IM", "portik.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    for _ in 0..12 {
        if !portik_running() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(250));
    }

    let _ = std::process::Command::new(crate::elevate::system_exe("taskkill.exe"))
        .args(["/F", "/T", "/IM", "portik.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    for _ in 0..12 {
        if !portik_running() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
}

/// The download engine outlives Portik and holds its own file. It is asked to save and leave first, then ended (only the
/// one running from this folder). The folder arrives in $env:PORTIK_DIR, so nothing in its name is ever read as script.
pub fn stop_engine(install_dir: &Path) {
    let folder = install_dir.join("mdm");
    let exe = folder.join("misterdownloadmanager.exe");
    if !exe.is_file() {
        return;
    }
    if let Some(data) = std::env::var_os("APPDATA") {
        let asked = std::process::Command::new(&exe)
            .arg("/exit")
            .env("MDM_DATA_DIR", Path::new(&data).join("com.admayz.portik").join("mdm"))
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
        if let Ok(mut asked) = asked {
            for _ in 0..20 {
                if !matches!(asked.try_wait(), Ok(None)) {
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(250));
            }
            let _ = asked.kill();
        }
    }
    let _ = std::process::Command::new(crate::elevate::system_exe("powershell.exe"))
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", STOP_ENGINE])
        .env("PORTIK_DIR", &folder)
        .creation_flags(CREATE_NO_WINDOW)
        .output();
}

// Gives it five seconds to finish saving
const STOP_ENGINE: &str = "$find = { Get-Process -Name 'misterdownloadmanager*' -ErrorAction SilentlyContinue | \
    Where-Object { $_.Path -and (Split-Path -Parent $_.Path) -eq $env:PORTIK_DIR } }; \
    for ($i = 0; $i -lt 20 -and (& $find); $i++) { Start-Sleep -Milliseconds 250 }; \
    & $find | Stop-Process -Force -ErrorAction SilentlyContinue";

fn run_once_key(all_users: bool) -> &'static str {
    if all_users {
        r"HKLM:\Software\Microsoft\Windows\CurrentVersion\RunOnce"
    } else {
        r"HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce"
    }
}

// Portik's own files in the install folder: the payload (portik.exe) and the download engine in `mdm`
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
/// outlive Portik and hold its own file, so it is stopped first (only the one running from this folder). Its
/// folders go only when the engine was really there, and never through a link to somewhere else. The folder arrives in
/// $env:PORTIK_DIR, so nothing in its name is ever read as script.
fn remove_app_files_command(pid: u32, run_once: &str) -> String {
    let names = APP_FILES.iter().map(|f| format!("'{f}'")).collect::<Vec<_>>().join(", ");
    let engine_dirs = ENGINE_DIRS.iter().map(|d| format!("'{d}'")).collect::<Vec<_>>().join(", ");
    format!(
        "Wait-Process -Id {pid} -ErrorAction SilentlyContinue; \
         $dir = $env:PORTIK_DIR; \
         $engine = Join-Path $dir 'mdm'; \
         $had_engine = Test-Path -LiteralPath (Join-Path $engine 'misterdownloadmanager.exe'); \
         Get-Process -Name 'misterdownloadmanager*' -ErrorAction SilentlyContinue | \
           Where-Object {{ $_.Path -and (Split-Path -Parent $_.Path) -eq $engine }} | Stop-Process -Force -ErrorAction SilentlyContinue; \
         $files = @({names}) | ForEach-Object {{ Join-Path $dir $_ }}; \
         $left = {{ @($files | Where-Object {{ Test-Path -LiteralPath $_ }}) }}; \
         for ($i = 0; $i -lt 40 -and (& $left).Count; $i++) {{ \
           & $left | ForEach-Object {{ Remove-Item -LiteralPath $_ -Force -ErrorAction SilentlyContinue -ErrorVariable +failed }}; \
           if ((& $left).Count) {{ Start-Sleep -Milliseconds 500 }} \
         }}; \
         if ($had_engine) {{ @({engine_dirs}) | ForEach-Object {{ Join-Path $engine $_ }} | Where-Object {{ Test-Path -LiteralPath $_ }} | ForEach-Object {{ \
           if (-not (@(Get-Item -LiteralPath $_ -Force) + @(Get-ChildItem -LiteralPath $_ -Recurse -Force) | Where-Object {{ $_.Attributes -band [IO.FileAttributes]::ReparsePoint }})) {{ \
             Remove-Item -LiteralPath $_ -Recurse -Force -ErrorAction SilentlyContinue \
           }} \
         }} }}; \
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

fn remove_logon_task() {
    let _ = std::process::Command::new(crate::elevate::system_exe("schtasks.exe"))
        .args(["/delete", "/tn", "Portik", "/f"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
}

pub fn uninstall(install_dir: &Path, all_users: bool, shortcuts: &[PathBuf]) -> Result<(), String> {
    stop_running_portik();
    crate::registry::restore_tray_icons();
    remove_logon_task();

    let exe = crate::payload::app_exe_path(install_dir);
    if exe.is_file() {
        crate::commands::run_agent_hooks(&exe, "remove-hooks");
    }

    for s in shortcuts {
        let _ = std::fs::remove_file(s);
    }

    let _ = crate::registry::remove_uninstall_entry(all_users);

    let ps_command = remove_app_files_command(std::process::id(), run_once_key(all_users));

    let spawn = |flags: u32| {
        std::process::Command::new(crate::elevate::system_exe("powershell.exe"))
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_command])
            .env("PORTIK_DIR", install_dir)
            .current_dir(std::env::temp_dir())
            .creation_flags(flags)
            .spawn()
    };
    spawn(CREATE_NO_WINDOW | CREATE_BREAKAWAY_FROM_JOB)
        .or_else(|_| spawn(CREATE_NO_WINDOW))
        .map_err(|e| e.to_string())?;

    Ok(())
}
