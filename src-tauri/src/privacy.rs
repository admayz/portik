//! Who is using the camera or the location right now, from the record behind Windows' own privacy indicator
//! (CapabilityAccessManager\\ConsentStore): an app that is using one has a start time and a stop time of 0.
//! Reading it is a handful of registry calls and touches no device.
//! A program that crashes can leave its stop time at 0, so a desktop program also has to be running still.

use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, FILETIME};
use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
use windows::Win32::System::Threading::{GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
use windows::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_READ, RRF_RT_REG_QWORD,
};

const STORE: &str = r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore";

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

fn subkeys(path: &str) -> Vec<String> {
    let mut out = Vec::new();
    unsafe {
        let mut key = HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, PCWSTR(wide(path).as_ptr()), None, KEY_READ, &mut key).is_err() {
            return out;
        }
        // A key name is at most 255 characters.
        let mut name = [0u16; 256];
        for i in 0.. {
            let mut len = name.len() as u32;
            if RegEnumKeyExW(key, i, Some(PWSTR(name.as_mut_ptr())), &mut len, None, None, None, None).is_err() {
                break;
            }
            out.push(String::from_utf16_lossy(&name[..len as usize]));
        }
        let _ = RegCloseKey(key);
    }
    out
}

/// A FILETIME kept in the registry.
fn time(path: &str, value: &str) -> Option<u64> {
    let (mut out, mut len) = (0u64, 8u32);
    unsafe {
        RegGetValueW(HKEY_CURRENT_USER, PCWSTR(wide(path).as_ptr()), PCWSTR(wide(value).as_ptr()), RRF_RT_REG_QWORD, None, Some(&mut out as *mut u64 as *mut _), Some(&mut len))
    }
    .is_ok()
    .then_some(out)
}

/// A crash or power cut leaves the stop time at 0 for ever, so only uses since the last start of Windows count.
fn in_use(start: Option<u64>, stop: Option<u64>, boot: u64) -> bool {
    stop == Some(0) && start.is_some_and(|s| s > boot)
}

/// "C:#Program Files#Zoom#bin#Zoom.exe" -> "Zoom", "Microsoft.WindowsCamera_8wekyb3d8bbwe" -> "WindowsCamera".
fn app_name(key: &str) -> String {
    if key.contains('#') {
        let file = key.rsplit('#').next().unwrap_or(key);
        return file.rsplit_once('.').map_or(file, |(stem, _)| stem).to_string();
    }
    let family = key.split('_').next().unwrap_or(key);
    family.rsplit('.').next().unwrap_or(family).to_string()
}

fn boot_time() -> u64 {
    // FILETIME counts 100 ns steps from 1601.
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    let now = (now.as_secs() + 11_644_473_600) * 10_000_000;
    now.saturating_sub(unsafe { windows::Win32::System::SystemInformation::GetTickCount64() } * 10_000)
}

/// Is the desktop program of this record still the one that started the use: a process of its file name that is
/// not newer than `start`. One that can't be asked counts, so that a warning is never lost.
fn still_running(key: &str, start: u64) -> bool {
    let file = key.rsplit('#').next().unwrap_or(key);
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return true };
        let mut entry = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(snapshot, &mut entry).is_ok();
        let mut found = false;
        while more && !found {
            let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(entry.szExeFile.len());
            if String::from_utf16_lossy(&entry.szExeFile[..len]).to_lowercase() == file.to_lowercase() {
                found = created(entry.th32ProcessID).is_none_or(|at| at <= start);
            }
            more = Process32NextW(snapshot, &mut entry).is_ok();
        }
        let _ = CloseHandle(snapshot);
        found
    }
}

/// When a process started, as a FILETIME.
unsafe fn created(pid: u32) -> Option<u64> {
    let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
    let (mut start, mut a, mut b, mut c) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
    let ok = GetProcessTimes(process, &mut start, &mut a, &mut b, &mut c).is_ok();
    let _ = CloseHandle(process);
    ok.then_some(((start.dwHighDateTime as u64) << 32) | start.dwLowDateTime as u64)
}

/// Apps using "webcam" or "location" now, Portik itself left out.
pub fn users(capability: &str) -> Vec<String> {
    let base = format!("{STORE}\\{capability}");
    let boot = boot_time();
    let own = std::env::current_exe().ok().and_then(|p| p.file_stem().map(|n| n.to_string_lossy().into_owned())).unwrap_or_default();
    let packaged = subkeys(&base).into_iter().filter(|k| k != "NonPackaged").map(|k| (format!("{base}\\{k}"), k));
    let plain = format!("{base}\\NonPackaged");
    let desktop = subkeys(&plain).into_iter().map(|k| (format!("{plain}\\{k}"), k));
    let mut out = Vec::new();
    for (path, key) in packaged.chain(desktop) {
        let start = time(&path, "LastUsedTimeStart");
        if !in_use(start, time(&path, "LastUsedTimeStop"), boot) {
            continue;
        }
        if key.contains('#') && !still_running(&key, start.unwrap_or_default()) {
            continue;
        }
        let name = app_name(&key);
        if !name.eq_ignore_ascii_case(&own) && !out.contains(&name) {
            out.push(name);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::{app_name, in_use};

    #[test]
    fn reads_the_record() {
        assert!(in_use(Some(20), Some(0), 10));
        assert!(!in_use(Some(20), Some(30), 10)); // stopped
        assert!(!in_use(Some(5), Some(0), 10)); // left over from before a restart
        assert!(!in_use(None, None, 10));
        assert_eq!(app_name("C:#Program Files#Zoom#bin#Zoom.exe"), "Zoom");
        assert_eq!(app_name("Microsoft.WindowsCamera_8wekyb3d8bbwe"), "WindowsCamera");
    }
}
