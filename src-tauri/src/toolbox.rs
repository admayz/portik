//! The toolbox window's system helpers: who listens on a port, who holds a file, staying awake.
use std::collections::HashMap;
use std::sync::mpsc;
use std::sync::Mutex;

use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::NetworkManagement::IpHelper::{GetExtendedTcpTable, MIB_TCP6ROW_OWNER_PID, MIB_TCPROW_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER};
use windows::Win32::Networking::WinSock::{AF_INET, AF_INET6};
use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_SYSTEM_REQUIRED};
use windows::Win32::System::RestartManager::{RmEndSession, RmGetList, RmRegisterResources, RmStartSession, RM_PROCESS_INFO};
use windows::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};

pub fn wide(s: &[u16]) -> String {
    String::from_utf16_lossy(&s[..s.iter().position(|&c| c == 0).unwrap_or(s.len())])
}

pub fn process_names() -> HashMap<u32, String> {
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
}
