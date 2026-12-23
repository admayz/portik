//! The toolbox window's system helpers: who listens on a port, who holds a file, staying awake, window layouts.
use std::collections::HashMap;
use std::sync::mpsc;
use std::sync::Mutex;

use windows::core::{BOOL, PCWSTR, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, RECT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::NetworkManagement::IpHelper::{GetExtendedTcpTable, MIB_TCP6ROW_OWNER_PID, MIB_TCPROW_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER};
use windows::Win32::Networking::WinSock::{AF_INET, AF_INET6};
use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_SYSTEM_REQUIRED};
use windows::Win32::System::RestartManager::{RmEndSession, RmGetList, RmRegisterResources, RmStartSession, RM_PROCESS_INFO};
use windows::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};
use windows::Win32::UI::WindowsAndMessaging::*;

fn wide(s: &[u16]) -> String {
    String::from_utf16_lossy(&s[..s.iter().position(|&c| c == 0).unwrap_or(s.len())])
}

fn process_names() -> HashMap<u32, String> {
    let mut names = HashMap::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return names };
        let mut entry = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(snap, &mut entry).is_ok();
        while more {
            names.insert(entry.th32ProcessID, wide(&entry.szExeFile));
            more = Process32NextW(snap, &mut entry).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    names
}

#[derive(serde::Serialize, Debug)]
pub struct Port {
    port: u16,
    pid: u32,
    name: String,
    /// Reachable from other computers, not just this one.
    open: bool,
}

/// The listener table of one address family, as raw rows.
fn listeners<Row: Copy>(family: u32) -> Vec<Row> {
    let mut size = 0u32;
    unsafe { GetExtendedTcpTable(None, &mut size, false, family, TCP_TABLE_OWNER_PID_LISTENER, 0) };
    // Room to spare: a listener can appear between the two calls.
    let mut buf = vec![0u32; size as usize / 4 + 256];
    size = (buf.len() * 4) as u32;
    if unsafe { GetExtendedTcpTable(Some(buf.as_mut_ptr().cast()), &mut size, false, family, TCP_TABLE_OWNER_PID_LISTENER, 0) } != 0 {
        return Vec::new();
    }
    // Both tables are a count followed by rows of 32-bit fields.
    let count = buf[0] as usize;
    let first = unsafe { buf.as_ptr().add(1) }.cast::<Row>();
    (0..count).map(|i| unsafe { std::ptr::read_unaligned(first.add(i)) }).collect()
}

#[tauri::command]
pub fn port_list() -> Vec<Port> {
    let names = process_names();
    let port = |raw: u32| u16::from_be(raw as u16);
    let v4 = listeners::<MIB_TCPROW_OWNER_PID>(AF_INET.0 as u32).into_iter().map(|r| (port(r.dwLocalPort), r.dwOwningPid, r.dwLocalAddr.to_le_bytes()[0] != 127));
    let v6 = listeners::<MIB_TCP6ROW_OWNER_PID>(AF_INET6.0 as u32).into_iter().map(|r| {
        let mut local = [0u8; 16];
        local[15] = 1;
        (port(r.dwLocalPort), r.dwOwningPid, r.ucLocalAddr != local)
    });
    let mut all: Vec<Port> = Vec::new();
    for (port, pid, open) in v4.chain(v6) {
        match all.iter_mut().find(|p| p.port == port && p.pid == pid) {
            Some(p) => p.open |= open,
            None => all.push(Port { port, pid, open, name: names.get(&pid).cloned().unwrap_or_default() }),
        }
    }
    all.sort_by_key(|p| p.port);
    all
}

/// Ends the program listening on `port`. Only a current listener can be named, never Windows itself or Portik.
#[tauri::command]
pub fn port_kill(port: u16, pid: u32) -> Result<(), String> {
    if pid <= 4 || pid == std::process::id() || !port_list().iter().any(|p| p.port == port && p.pid == pid) {
        return Err("Bu program kapatılamaz".into());
    }
    unsafe {
        let process = OpenProcess(PROCESS_TERMINATE, false, pid).map_err(|_| "Kapatmaya izin yok (yönetici olarak çalışıyor olabilir)".to_string())?;
        let done = TerminateProcess(process, 1);
        let _ = CloseHandle(process);
        done.map_err(|e| e.to_string())
    }
}

#[derive(serde::Serialize, Debug)]
pub struct Holder {
    pid: u32,
    name: String,
    exe: String,
}

/// The files of a folder, up to a limit that keeps the question quick.
fn files_under(path: std::path::PathBuf, out: &mut Vec<std::path::PathBuf>) {
    if out.len() >= 1000 {
        return;
    }
    if path.is_dir() {
        for entry in std::fs::read_dir(path).into_iter().flatten().flatten() {
            // A link could lead anywhere, or back to where we are.
            if entry.file_type().is_ok_and(|t| !t.is_symlink()) {
                files_under(entry.path(), out);
            }
        }
    } else {
        out.push(path);
    }
}

fn holders(path: &str) -> Result<Vec<Holder>, String> {
    let mut files = Vec::new();
    files_under(path.into(), &mut files);
    if !std::path::Path::new(path).exists() {
        return Err("Dosya ya da klasör bulunamadı".into());
    }
    if files.is_empty() {
        return Ok(Vec::new());
    }
    let texts: Vec<Vec<u16>> = files.iter().map(|f| f.to_string_lossy().encode_utf16().chain(Some(0)).collect()).collect();
    let names: Vec<PCWSTR> = texts.iter().map(|t| PCWSTR(t.as_ptr())).collect();
    let fail = || "Windows bu dosyayı sorgulayamadı".to_string();
    let exes = process_names();
    unsafe {
        let (mut session, mut key) = (0u32, [0u16; 64]);
        if RmStartSession(&mut session, None, PWSTR(key.as_mut_ptr())).0 != 0 {
            return Err(fail());
        }
        let mut list = vec![RM_PROCESS_INFO::default(); 64];
        let (mut needed, mut count, mut reasons) = (0u32, list.len() as u32, 0u32);
        let ok = RmRegisterResources(session, Some(&names), None, None).0 == 0
            && RmGetList(session, &mut needed, &mut count, Some(list.as_mut_ptr()), &mut reasons).0 == 0;
        let _ = RmEndSession(session);
        if !ok {
            return Err(fail());
        }
        list.truncate(count as usize);
        Ok(list
            .iter()
            .map(|p| {
                let pid = p.Process.dwProcessId;
                Holder { pid, name: wide(&p.strAppName), exe: exes.get(&pid).cloned().unwrap_or_default() }
            })
            .collect())
    }
}

#[tauri::command]
pub async fn file_holders(path: String) -> Result<Vec<Holder>, String> {
    tauri::async_runtime::spawn_blocking(move || holders(&path)).await.map_err(|e| e.to_string())?
}

/// Held by a thread of its own: Windows forgets the request when the thread that made it ends.
static AWAKE: Mutex<Option<mpsc::Sender<()>>> = Mutex::new(None);

/// Sets it when `on` is given; always answers how it stands. Not kept across restarts.
#[tauri::command]
pub fn keep_awake(on: Option<bool>) -> bool {
    let Ok(mut held) = AWAKE.lock() else { return false };
    match on {
        Some(true) if held.is_none() => {
            let (tx, rx) = mpsc::channel::<()>();
            std::thread::spawn(move || unsafe {
                SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED);
                let _ = rx.recv(); // returns when the sender is dropped
                SetThreadExecutionState(ES_CONTINUOUS);
            });
            *held = Some(tx);
        }
        Some(false) => *held = None,
        _ => {}
    }
    held.is_some()
}

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct Placed {
    exe: String,
    title: String,
    rect: [i32; 4],
    max: bool,
}

#[derive(serde::Serialize, serde::Deserialize, Clone)]
struct Layout {
    name: String,
    windows: Vec<Placed>,
}

unsafe extern "system" fn collect(hwnd: HWND, out: LPARAM) -> BOOL {
    let out = &mut *(out.0 as *mut Vec<HWND>);
    out.push(hwnd);
    true.into()
}

/// The windows a person would call open: what Alt+Tab shows, without our own and without minimized ones.
fn open_windows() -> Vec<(HWND, Placed)> {
    let mut all: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut all as *mut _ as isize));
    }
    let exes = process_names();
    all.into_iter()
        .filter_map(|hwnd| unsafe {
            let tool = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0;
            let owned = GetWindow(hwnd, GW_OWNER).is_ok_and(|o| !o.is_invalid());
            let mut cloaked = 0u32;
            let _ = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, (&mut cloaked as *mut u32).cast(), 4);
            if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() || tool || owned || cloaked != 0 {
                return None;
            }
            let mut title = [0u16; 256];
            GetWindowTextW(hwnd, &mut title);
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            let mut r = RECT::default();
            if title[0] == 0 || pid == std::process::id() || GetWindowRect(hwnd, &mut r).is_err() {
                return None;
            }
            let exe = exes.get(&pid)?.clone();
            Some((hwnd, Placed { exe, title: wide(&title), rect: [r.left, r.top, r.right - r.left, r.bottom - r.top], max: IsZoomed(hwnd).as_bool() }))
        })
        .collect()
}

/// Which open window takes which saved place: same program, the same title first.
fn pair(saved: &[Placed], open: &[Placed]) -> Vec<(usize, usize)> {
    let mut taken = vec![false; open.len()];
    let mut done = vec![false; saved.len()];
    let mut out = Vec::new();
    for by_title in [true, false] {
        for (s, want) in saved.iter().enumerate() {
            if done[s] {
                continue;
            }
            let found = (0..open.len()).find(|&o| !taken[o] && open[o].exe.eq_ignore_ascii_case(&want.exe) && (!by_title || open[o].title == want.title));
            if let Some(o) = found {
                taken[o] = true;
                done[s] = true;
                out.push((s, o));
            }
        }
    }
    out
}

static LAYOUTS: Mutex<()> = Mutex::new(());

fn file(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("layouts.json"))
}

/// A missing file is an empty list; an unreadable one is an error, so saving never wipes it.
fn read(path: &std::path::Path) -> Result<Vec<Layout>, String> {
    match std::fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| "Kayıtlı düzenler okunamadı".to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(e.to_string()),
    }
}

fn write(path: &std::path::Path, all: &[Layout]) -> Result<(), String> {
    crate::utils::write_atomic(path, &serde_json::to_string_pretty(all).map_err(|e| e.to_string())?)
}

fn summary(all: &[Layout]) -> Vec<(String, usize)> {
    all.iter().map(|l| (l.name.clone(), l.windows.len())).collect()
}

/// Every layout as (name, number of windows).
#[tauri::command]
pub fn layout_list(app: tauri::AppHandle) -> Result<Vec<(String, usize)>, String> {
    let _held = LAYOUTS.lock().map_err(|e| e.to_string())?;
    Ok(summary(&read(&file(&app)?)?))
}

#[tauri::command]
pub fn layout_save(app: tauri::AppHandle, name: String) -> Result<Vec<(String, usize)>, String> {
    let name = name.trim().to_string();
    if name.is_empty() || name.chars().count() > 40 {
        return Err("Düzene 1-40 harflik bir ad ver".into());
    }
    let _held = LAYOUTS.lock().map_err(|e| e.to_string())?;
    let path = file(&app)?;
    let mut all = read(&path)?;
    let windows = open_windows().into_iter().map(|(_, p)| p).collect();
    all.retain(|l| l.name != name);
    all.push(Layout { name, windows });
    write(&path, &all)?;
    Ok(summary(&all))
}

#[tauri::command]
pub fn layout_delete(app: tauri::AppHandle, name: String) -> Result<Vec<(String, usize)>, String> {
    let _held = LAYOUTS.lock().map_err(|e| e.to_string())?;
    let path = file(&app)?;
    let mut all = read(&path)?;
    all.retain(|l| l.name != name);
    write(&path, &all)?;
    Ok(summary(&all))
}

/// Moves the programs that are open back to their saved places; answers (moved, saved). Starts nothing.
#[tauri::command(async)]
pub fn layout_apply(app: tauri::AppHandle, name: String) -> Result<(usize, usize), String> {
    let saved = {
        let _held = LAYOUTS.lock().map_err(|e| e.to_string())?;
        read(&file(&app)?)?.into_iter().find(|l| l.name == name).ok_or("Düzen bulunamadı")?.windows
    };
    let open = open_windows();
    let placed: Vec<Placed> = open.iter().map(|(_, p)| p.clone()).collect();
    let mut moved = 0;
    for (s, o) in pair(&saved, &placed) {
        let (hwnd, want) = (open[o].0, &saved[s]);
        let [x, y, w, h] = want.rect;
        unsafe {
            if windows::Win32::UI::WindowsAndMessaging::IsHungAppWindow(hwnd).as_bool() {
                continue;
            }
            // A maximized window has to be let go before it can change screens.
            let _ = ShowWindow(hwnd, SW_RESTORE);
            // Fails for a program running as administrator.
            if SetWindowPos(hwnd, None, x, y, w, h, SWP_NOZORDER | SWP_NOACTIVATE).is_ok() {
                moved += 1;
            }
            if want.max {
                let _ = ShowWindow(hwnd, SW_MAXIMIZE);
            }
        }
    }
    Ok((moved, saved.len()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_listening_port_is_found_with_its_program() {
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = server.local_addr().unwrap().port();
        let found = port_list().into_iter().find(|p| p.port == port).unwrap();
        assert_eq!(found.pid, std::process::id());
        assert!(!found.open && !found.name.is_empty());
        assert!(port_kill(port, found.pid).is_err(), "never ourselves");
    }

    #[test]
    fn an_open_file_names_who_holds_it() {
        let path = std::env::temp_dir().join(format!("portik-lock-{}.txt", std::process::id()));
        let held = std::fs::File::create(&path).unwrap();
        let found = holders(&path.to_string_lossy()).unwrap();
        drop(held);
        let _ = std::fs::remove_file(&path);
        assert!(found.iter().any(|h| h.pid == std::process::id()), "{found:?}");
        assert!(holders("Z:\\no\\such\\file").is_err());
    }

    #[test]
    fn saved_places_go_to_the_same_program_title_first() {
        let w = |exe: &str, title: &str| Placed { exe: exe.into(), title: title.into(), rect: [0; 4], max: false };
        let saved = [w("code.exe", "a"), w("code.exe", "b"), w("zen.exe", "x")];
        let open = [w("Code.exe", "b"), w("code.exe", "c")];
        assert_eq!(pair(&saved, &open), vec![(1, 0), (0, 1)]);
    }
}
