use serde::Serialize;
use std::path::PathBuf;
use windows::core::PCWSTR;
use windows::Win32::UI::Shell::{
    SHEmptyRecycleBinW, SHERB_NOCONFIRMATION, SHFileOperationW, SHGetKnownFolderPath, SHQueryRecycleBinW, FOLDERID_Downloads, FOF_ALLOWUNDO,
    FOF_NOCONFIRMATION, FOF_SILENT, FOF_WANTNUKEWARNING, FO_DELETE, KF_FLAG_DEFAULT, SHFILEOPSTRUCTW, SHQUERYRBINFO,
};

#[derive(Serialize)]
pub struct RecentFile {
    name: String,
    path: String,
    is_dir: bool,
    modified: u64,
}

fn downloads() -> Option<PathBuf> {
    unsafe {
        let p = SHGetKnownFolderPath(&FOLDERID_Downloads, KF_FLAG_DEFAULT, None).ok()?;
        let s = p.to_string().ok();
        windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as _));
        s.map(PathBuf::from)
    }
}

#[tauri::command]
pub fn downloads_dir() -> Option<String> {
    downloads().map(|p| p.to_string_lossy().into_owned())
}

/// Newest entries in Downloads, skipping in-progress browser downloads.
#[tauri::command]
pub fn recent_downloads() -> Vec<RecentFile> {
    let Some(dir) = downloads() else { return vec![] };
    let mut out: Vec<RecentFile> = std::fs::read_dir(dir)
        .map(|it| {
            it.flatten()
                .filter_map(|e| {
                    let name = e.file_name().to_string_lossy().into_owned();
                    let lower = name.to_lowercase();
                    if name.starts_with('.') || lower == "desktop.ini" || [".crdownload", ".part", ".tmp"].iter().any(|x| lower.ends_with(x)) {
                        return None;
                    }
                    let meta = e.metadata().ok()?;
                    let modified = meta.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as u64;
                    Some(RecentFile { name, path: e.path().to_string_lossy().into_owned(), is_dir: meta.is_dir(), modified })
                })
                .collect()
        })
        .unwrap_or_default();
    out.sort_by(|a, b| b.modified.cmp(&a.modified));
    out.truncate(12);
    out
}

/// Moves files to the Recycle Bin (undoable), never deletes outright.
#[tauri::command(async)]
pub fn recycle_paths(paths: Vec<String>) -> bool {
    if paths.is_empty() {
        return false;
    }
    // Relative paths bypass the bin, and an embedded NUL would add entries.
    if paths.iter().any(|p| p.contains('\0') || !std::path::Path::new(p).is_absolute()) {
        return false;
    }
    let mut from: Vec<u16> = Vec::new();
    for p in &paths {
        from.extend(p.encode_utf16());
        from.push(0);
    }
    from.push(0);
    let mut op = SHFILEOPSTRUCTW {
        wFunc: FO_DELETE,
        pFrom: PCWSTR(from.as_ptr()),
        fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_WANTNUKEWARNING).0 as u16,
        ..Default::default()
    };
    unsafe { SHFileOperationW(&mut op) == 0 && !op.fAnyOperationsAborted.as_bool() }
}

/// Item count in the Recycle Bin, for the full/empty icon.
#[tauri::command]
pub fn recycle_bin_count() -> i64 {
    let mut info = SHQUERYRBINFO { cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32, ..Default::default() };
    unsafe { SHQueryRecycleBinW(PCWSTR::null(), &mut info) }.map(|_| info.i64NumItems).unwrap_or(0)
}

/// Empties the bin. Windows shows its own "permanently delete?" confirmation, unless Portik already `asked`.
#[tauri::command]
pub fn empty_recycle_bin(asked: Option<bool>) {
    let flags = if asked == Some(true) { SHERB_NOCONFIRMATION } else { 0 };
    std::thread::spawn(move || unsafe {
        let _ = SHEmptyRecycleBinW(None, PCWSTR::null(), flags);
    });
}

fn reg_binary(key: &str, name: &str) -> Option<Vec<u8>> {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_BINARY};
    let key: Vec<u16> = key.encode_utf16().chain([0]).collect();
    let name: Vec<u16> = name.encode_utf16().chain([0]).collect();
    let mut len = 0u32;
    unsafe {
        RegGetValueW(HKEY_CURRENT_USER, PCWSTR(key.as_ptr()), PCWSTR(name.as_ptr()), RRF_RT_REG_BINARY, None, None, Some(&mut len)).ok().ok()?;
        let mut buf = vec![0u8; len as usize];
        RegGetValueW(HKEY_CURRENT_USER, PCWSTR(key.as_ptr()), PCWSTR(name.as_ptr()), RRF_RT_REG_BINARY, None, Some(buf.as_mut_ptr() as *mut _), Some(&mut len)).ok().ok()?;
        buf.truncate(len as usize);
        Some(buf)
    }
}

const VD_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\VirtualDesktops";

/// Index of `current` among the 16-byte desktop GUIDs in `ids`.
fn desktop_index(ids: &[u8], current: &[u8]) -> Option<usize> {
    ids.chunks_exact(16).position(|c| c == current)
}

#[derive(Serialize)]
pub struct Desktops {
    count: usize,
    current: usize,
}

/// Virtual desktops from Explorer's registry state (there is no public API to enumerate them).
#[tauri::command]
pub fn get_virtual_desktops() -> Desktops {
    let ids = reg_binary(VD_KEY, "VirtualDesktopIDs").unwrap_or_default();
    let count = (ids.len() / 16).max(1);
    let current = reg_binary(VD_KEY, "CurrentVirtualDesktop").and_then(|c| desktop_index(&ids, &c)).unwrap_or(0);
    Desktops { count, current }
}

pub fn send_combo(keys: &[windows::Win32::UI::Input::KeyboardAndMouse::VIRTUAL_KEY]) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, KEYBD_EVENT_FLAGS};
    let ev = |vk, up: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, wScan: 0, dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) }, time: 0, dwExtraInfo: 0 } },
    };
    let mut inputs: Vec<INPUT> = keys.iter().map(|&k| ev(k, false)).collect();
    inputs.extend(keys.iter().rev().map(|&k| ev(k, true)));
    unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };
}

/// Switches by sending Ctrl+Win+Left/Right, the same as the keyboard shortcut.
#[tauri::command]
pub fn switch_virtual_desktop(target: usize) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{VK_CONTROL, VK_LEFT, VK_LWIN, VK_RIGHT};
    let now = get_virtual_desktops();
    let target = target.min(now.count - 1);
    let (arrow, steps) = if target > now.current { (VK_RIGHT, target - now.current) } else { (VK_LEFT, now.current - target) };
    std::thread::spawn(move || {
        for _ in 0..steps {
            send_combo(&[VK_CONTROL, VK_LWIN, arrow]);
            std::thread::sleep(std::time::Duration::from_millis(120));
        }
    });
}

#[tauri::command]
pub fn new_virtual_desktop() {
    use windows::Win32::UI::Input::KeyboardAndMouse::{VK_CONTROL, VK_D, VK_LWIN};
    send_combo(&[VK_CONTROL, VK_LWIN, VK_D]);
}

/// Raw byte counters of all interfaces; the dock computes its own rate so it doesn't share state with the notch.
#[tauri::command]
pub fn get_network_totals() -> (u64, u64) {
    use windows::Win32::NetworkManagement::IpHelper::{FreeMibTable, GetIfTable2, MIB_IF_TABLE2};
    let (mut rx, mut tx) = (0u64, 0u64);
    unsafe {
        let mut t: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
        if GetIfTable2(&mut t).is_ok() && !t.is_null() {
            let rows = std::slice::from_raw_parts((*t).Table.as_ptr(), (*t).NumEntries as usize);
            // Bit 0 = real hardware; filter layers repeat the same bytes.
            for r in rows.iter().filter(|r| r.InterfaceAndOperStatusFlags._bitfield & 0b11 == 0b01) {
                rx += r.InOctets;
                tx += r.OutOctets;
            }
            FreeMibTable(t as *const _);
        }
    }
    (rx, tx)
}

/// Windows' notification banners on/off (the master switch in Settings > Notifications).
#[tauri::command]
pub fn set_toasts_enabled(app: tauri::AppHandle, enabled: bool) {
    crate::game_boost::banners_chosen(&app);
    set_toasts(enabled);
}

const PUSH_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\PushNotifications";

pub fn toasts_enabled() -> bool {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    let key: Vec<u16> = PUSH_KEY.encode_utf16().chain([0]).collect();
    let (mut v, mut len) = (1u32, 4u32);
    let read = unsafe { RegGetValueW(HKEY_CURRENT_USER, PCWSTR(key.as_ptr()), windows::core::w!("ToastEnabled"), RRF_RT_REG_DWORD, None, Some(&mut v as *mut u32 as *mut _), Some(&mut len)) };
    read.is_err() || v != 0 // a missing value means on
}

pub fn set_toasts(enabled: bool) {
    use windows::Win32::System::Registry::{RegSetKeyValueW, HKEY_CURRENT_USER, REG_DWORD};
    let key: Vec<u16> = PUSH_KEY.encode_utf16().chain([0]).collect();
    let name: Vec<u16> = "ToastEnabled".encode_utf16().chain([0]).collect();
    let v: u32 = enabled as u32;
    unsafe {
        let _ = RegSetKeyValueW(HKEY_CURRENT_USER, PCWSTR(key.as_ptr()), PCWSTR(name.as_ptr()), REG_DWORD.0, Some(&v as *const u32 as *const _), 4);
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn desktop_index_finds_guid() {
        let ids: Vec<u8> = (0..48).collect();
        assert_eq!(super::desktop_index(&ids, &ids[16..32]), Some(1));
        assert_eq!(super::desktop_index(&ids, &[9u8; 16]), None);
    }
}

/// Round-trip ms to the first reachable of several hosts, None only when all fail. One blocked host (some ISPs block
/// 1.1.1.1) must not read as "offline", so the notch's connectivity alert uses this instead of a single ping.
#[tauri::command]
pub async fn check_internet() -> Option<u32> {
    tauri::async_runtime::spawn_blocking(|| {
        use std::net::{TcpStream, ToSocketAddrs};
        let (tx, rx) = std::sync::mpsc::channel();
        for target in ["1.1.1.1:443", "8.8.8.8:443", "www.msftconnecttest.com:80"] {
            let tx = tx.clone();
            std::thread::spawn(move || {
                let start = std::time::Instant::now();
                let ok = target
                    .to_socket_addrs()
                    .ok()
                    .and_then(|mut a| a.next())
                    .and_then(|addr| TcpStream::connect_timeout(&addr, std::time::Duration::from_millis(2500)).ok())
                    .is_some();
                let _ = tx.send(ok.then(|| start.elapsed().as_millis() as u32));
            });
        }
        drop(tx);
        // First success wins; all failures end the loop once every sender is done.
        rx.iter().flatten().next()
    })
    .await
    .ok()
    .flatten()
}

/// Lowercase exe names of every running process.
pub fn process_names() -> Vec<String> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    let mut out = Vec::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return out };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut ok = Process32FirstW(snap, &mut e).is_ok();
        while ok {
            let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
            out.push(String::from_utf16_lossy(&e.szExeFile[..len]).to_lowercase());
            ok = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    out
}

/// Firefox-based browsers register media sessions under a 16-hex-digit id instead of a name; this turns it into the browser that is running.
pub fn browser_for_hash_id() -> String {
    let running = process_names();
    for (exe, name) in [("zen.exe", "Zen"), ("firefox.exe", "Firefox"), ("librewolf.exe", "LibreWolf"), ("waterfox.exe", "Waterfox"), ("floorp.exe", "Floorp")] {
        if running.iter().any(|r| r == exe) {
            return name.to_string();
        }
    }
    "Tarayıcı".to_string()
}

/// True for ids like "F0DC299D809B9700".
pub fn looks_like_hash_id(name: &str) -> bool {
    name.len() >= 12 && name.chars().all(|c| c.is_ascii_hexdigit())
}

#[cfg(test)]
mod hash_tests {
    #[test]
    fn detects_hash_ids() {
        assert!(super::looks_like_hash_id("F0DC299D809B9700"));
        assert!(!super::looks_like_hash_id("Spotify"));
        assert!(!super::looks_like_hash_id("deadbeef"));
    }
}

#[derive(Serialize)]
pub struct Proc {
    name: String,
    cpu: f32,
    mem_mb: u64,
    path: Option<String>,
}

static PREV_CPU: std::sync::Mutex<Option<(std::time::Instant, std::collections::HashMap<u32, u64>)>> = std::sync::Mutex::new(None);

/// Busiest apps by CPU then memory, one row per exe name (browsers run many processes). CPU is measured between two calls.
#[tauri::command]
pub fn top_processes() -> Vec<Proc> {
    use std::collections::HashMap;
    use windows::Win32::Foundation::{CloseHandle, FILETIME};
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use windows::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
    use windows::Win32::System::Threading::{GetProcessTimes, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    let ncpu = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1) as f64;
    let now = std::time::Instant::now();
    let mut times: HashMap<u32, u64> = HashMap::new();
    let mut rows: Vec<(u32, String, u64, Option<String>)> = Vec::new(); // pid, name, working set bytes, exe path
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return vec![] };
        let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut ok = Process32FirstW(snap, &mut e).is_ok();
        while ok {
            let pid = e.th32ProcessID;
            let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
            let name = String::from_utf16_lossy(&e.szExeFile[..len]);
            if pid != 0 {
                if let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                    let (mut c, mut x, mut k, mut u) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
                    if GetProcessTimes(h, &mut c, &mut x, &mut k, &mut u).is_ok() {
                        let t = |f: FILETIME| ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64;
                        times.insert(pid, t(k) + t(u));
                    }
                    let mut mc = PROCESS_MEMORY_COUNTERS { cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32, ..Default::default() };
                    let ws = if GetProcessMemoryInfo(h, &mut mc, mc.cb).is_ok() { mc.WorkingSetSize as u64 } else { 0 };
                    let mut buf = [0u16; 520];
                    let mut len = buf.len() as u32;
                    let path = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut len)
                        .ok()
                        .map(|_| String::from_utf16_lossy(&buf[..len as usize]));
                    rows.push((pid, name, ws, path));
                    let _ = CloseHandle(h);
                }
            }
            ok = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    let prev = PREV_CPU.lock().ok().and_then(|mut g| g.replace((now, times.clone())));
    let mut by_name: HashMap<String, (f64, u64, Option<String>)> = HashMap::new();
    for (pid, name, ws, path) in rows {
        let cpu = match (&prev, times.get(&pid)) {
            (Some((then, old)), Some(t)) => {
                let secs = now.duration_since(*then).as_secs_f64().max(0.001);
                old.get(&pid).map(|o| (t.saturating_sub(*o) as f64 / 1e7) / secs / ncpu * 100.0).unwrap_or(0.0)
            }
            _ => 0.0,
        };
        let entry = by_name.entry(name).or_insert((0.0, 0, None));
        entry.0 += cpu;
        entry.1 += ws;
        if entry.2.is_none() {
            entry.2 = path;
        }
    }
    let mut out: Vec<Proc> = by_name
        .into_iter()
        .filter(|(n, _)| !n.eq_ignore_ascii_case("system idle process") && !n.eq_ignore_ascii_case("system"))
        .map(|(name, (cpu, ws, path))| Proc { name: name.trim_end_matches(".exe").to_string(), cpu: cpu as f32, mem_mb: ws / 1048576, path })
        .collect();
    out.sort_by(|a, b| b.cpu.partial_cmp(&a.cpu).unwrap_or(std::cmp::Ordering::Equal).then(b.mem_mb.cmp(&a.mem_mb)));
    out.truncate(6);
    out
}

#[derive(Serialize)]
pub struct Container {
    name: String,
    image: String,
    status: String,
    running: bool,
}

/// Containers from `docker ps -a` (or podman). None when neither CLI answers, e.g. Docker Desktop is closed.
#[tauri::command]
pub async fn docker_containers() -> Option<Vec<Container>> {
    tauri::async_runtime::spawn_blocking(|| {
        use std::os::windows::process::CommandExt;
        for exe in ["docker", "podman"] {
            let out = std::process::Command::new(exe)
                .args(["ps", "-a", "--format", "{{.Names}}\t{{.Image}}\t{{.Status}}"])
                .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
                .output();
            let Ok(out) = out else { continue };
            if !out.status.success() {
                continue;
            }
            return Some(parse_containers(&String::from_utf8_lossy(&out.stdout)));
        }
        None
    })
    .await
    .ok()
    .flatten()
}

fn parse_containers(text: &str) -> Vec<Container> {
    text.lines()
        .filter_map(|l| {
            let mut p = l.split('\t');
            let (name, image, status) = (p.next()?, p.next()?, p.next()?);
            Some(Container { name: name.into(), image: image.into(), status: status.into(), running: status.starts_with("Up") })
        })
        .take(8)
        .collect()
}

#[cfg(test)]
mod container_tests {
    #[test]
    fn parses_docker_ps_lines() {
        let list = super::parse_containers("web\tnginx:latest\tUp 2 hours\ndb\tpostgres\tExited (0) 3 days ago\n");
        assert_eq!(list.len(), 2);
        assert!(list[0].running && !list[1].running);
        assert_eq!(list[1].image, "postgres");
    }
}

/// Lock, sleep, shut down or restart. Shut down and restart go through shutdown.exe without /f, so a program
/// with unsaved work can still stop it, like the Start menu's power button.
#[tauri::command]
pub fn power_action(kind: String) -> bool {
    use std::os::windows::process::CommandExt;
    let run = |arg: &str| std::process::Command::new("shutdown").args([arg, "/t", "0"]).creation_flags(0x0800_0000).spawn().is_ok();
    match kind.as_str() {
        "lock" => unsafe { windows::Win32::System::Shutdown::LockWorkStation() }.is_ok(),
        "sleep" => {
            // Returns only after the PC wakes up, so it must not block the command.
            std::thread::spawn(|| unsafe {
                let _ = windows::Win32::System::Power::SetSuspendState(false, false, false);
            });
            true
        }
        "shutdown" => run("/s"),
        "restart" => run("/r"),
        _ => false,
    }
}
