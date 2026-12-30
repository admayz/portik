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

fn run_once_key(all_users: bool) -> &'static str {
    if all_users {
        r"HKLM:\Software\Microsoft\Windows\CurrentVersion\RunOnce"
    } else {
        r"HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce"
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

/// Where Portik puts the download engine when it is asked for (src-tauri/src/engine.rs).
fn engine_dir() -> PathBuf {
    std::env::var_os("LOCALAPPDATA").map(|d| Path::new(&d).join("com.admayz.portik").join("engine")).unwrap_or_default()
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
            .env("PORTIK_ENGINE_DIR", engine_dir())
            .current_dir(std::env::temp_dir())
            .creation_flags(flags)
            .spawn()
    };
    spawn(CREATE_NO_WINDOW | CREATE_BREAKAWAY_FROM_JOB)
        .or_else(|_| spawn(CREATE_NO_WINDOW))
        .map_err(|e| e.to_string())?;

    Ok(())
}
