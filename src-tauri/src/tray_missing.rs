//! Tray icons that Explorer has and Portik was never told about: their programs were running before Portik and don't
//! answer the call to add their icon again. Windows keeps a note and a picture of every icon it has ever shown, and
//! says for a window and a number whether that icon is there now, so they can at least be listed.
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::Mutex;
use windows::core::{BOOL, GUID, PCWSTR, PWSTR};
use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_READ, RRF_RT_REG_BINARY, RRF_RT_REG_DWORD,
    RRF_RT_REG_SZ,
};
use windows::Win32::UI::Shell::{SHGetKnownFolderPath, Shell_NotifyIconGetRect, KF_FLAG_DEFAULT, NOTIFYICONIDENTIFIER};
use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, FindWindowExW, GetWindowThreadProcessId, HWND_MESSAGE};

const KEY: &str = r"Control Panel\NotifyIconSettings";

/// Windows' note about an icon. It has a number or a GUID, never both.
#[derive(Debug, Clone, Default, PartialEq)]
struct Note {
    exe: String,
    uid: u32,
    guid: Option<GUID>,
    tip: String,
    picture: Vec<u8>,
}

#[derive(Clone)]
pub struct Missing {
    pub hwnd: isize,
    pub uid: u32,
    pub guid: Option<[u8; 16]>,
    pub tip: String,
    pub picture: String,
}

static FOUND: Mutex<Vec<Missing>> = Mutex::new(Vec::new());
static ASKED: Mutex<Option<HashMap<isize, u8>>> = Mutex::new(None);
static LOOKING: AtomicBool = AtomicBool::new(false);
static LOOKED_AT: AtomicI64 = AtomicI64::new(0);

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// The bytes of a GUID as they travel in the tray messages.
pub fn guid_bytes(g: &GUID) -> [u8; 16] {
    let mut out = [0; 16];
    out[..4].copy_from_slice(&g.data1.to_le_bytes());
    out[4..6].copy_from_slice(&g.data2.to_le_bytes());
    out[6..8].copy_from_slice(&g.data3.to_le_bytes());
    out[8..].copy_from_slice(&g.data4);
    out
}

fn parse_guid(text: &str) -> Option<GUID> {
    let hex: String = text.strip_prefix('{')?.strip_suffix('}')?.chars().filter(|c| *c != '-').collect();
    (hex.len() == 32).then(|| u128::from_str_radix(&hex, 16).ok()).flatten().map(GUID::from_u128)
}

/// Paths in the notes can start with a known folder's id: `{1AC14E77-…}\WindowsPowerShell\…`.
fn full_path(path: &str, folder: impl Fn(&GUID) -> Option<String>) -> Option<String> {
    let Some((id, rest)) = path.split_once('\\').filter(|(id, _)| id.starts_with('{')) else { return Some(path.to_lowercase()) };
    Some(format!("{}\\{rest}", folder(&parse_guid(id)?)?).to_lowercase())
}

fn known_folder(id: &GUID) -> Option<String> {
    unsafe {
        let path = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let text = path.to_string().ok();
        windows::Win32::System::Com::CoTaskMemFree(Some(path.0 as *const _));
        text
    }
}

unsafe fn value(key: HKEY, id: &str, name: &str, kind: windows::Win32::System::Registry::REG_ROUTINE_FLAGS) -> Option<Vec<u8>> {
    let (id, name) = (wide(id), wide(name));
    let mut size = 0u32;
    RegGetValueW(key, PCWSTR(id.as_ptr()), PCWSTR(name.as_ptr()), kind, None, None, Some(&mut size)).ok().ok()?;
    let mut data = vec![0u8; size as usize];
    RegGetValueW(key, PCWSTR(id.as_ptr()), PCWSTR(name.as_ptr()), kind, None, Some(data.as_mut_ptr() as *mut _), Some(&mut size)).ok().ok()?;
    data.truncate(size as usize);
    Some(data)
}

fn text(data: Vec<u8>) -> String {
    let units: Vec<u16> = data.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|&c| c != 0).collect();
    String::from_utf16_lossy(&units)
}

fn notes(root: &str) -> Vec<Note> {
    let mut notes = Vec::new();
    unsafe {
        let mut key = HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, PCWSTR(wide(root).as_ptr()), Some(0), KEY_READ, &mut key).is_err() {
            return notes;
        }
        for i in 0.. {
            let mut name = [0u16; 256];
            let mut len = name.len() as u32;
            if RegEnumKeyExW(key, i, Some(PWSTR(name.as_mut_ptr())), &mut len, None, None, None, None).is_err() { break; }
            let id = String::from_utf16_lossy(&name[..len as usize]);
            let Some(exe) = value(key, &id, "ExecutablePath", RRF_RT_REG_SZ).and_then(|v| full_path(&text(v), known_folder)) else { continue };
            let guid = value(key, &id, "IconGuid", RRF_RT_REG_SZ).and_then(|v| parse_guid(&text(v)));
            let uid = value(key, &id, "UID", RRF_RT_REG_DWORD).and_then(|v| Some(u32::from_le_bytes(v.try_into().ok()?)));
            if guid.is_none() && uid.is_none() { continue; }
            notes.push(Note {
                exe, guid, uid: uid.unwrap_or(0),
                tip: value(key, &id, "InitialTooltip", RRF_RT_REG_SZ).map(text).unwrap_or_default(),
                picture: value(key, &id, "IconSnapshot", RRF_RT_REG_BINARY).unwrap_or_default(),
            });
        }
        let _ = RegCloseKey(key);
    }
    notes
}

/// Every window by its process, also the ones that only take messages.
fn windows_by_process() -> HashMap<u32, Vec<isize>> {
    unsafe extern "system" fn each(hwnd: HWND, list: LPARAM) -> BOOL {
        (*(list.0 as *mut Vec<HWND>)).push(hwnd);
        true.into()
    }
    let mut all: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(each), LPARAM(&mut all as *mut _ as isize));
        let mut previous = None;
        while let Some(next) = FindWindowExW(Some(HWND_MESSAGE), previous, None, None).ok().filter(|h| !h.0.is_null()) {
            all.push(next);
            previous = Some(next);
        }
    }
    let mut by_process: HashMap<u32, Vec<isize>> = HashMap::new();
    for hwnd in all {
        let mut pid = 0u32;
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        by_process.entry(pid).or_default().push(hwnd.0 as isize);
    }
    by_process
}

fn explorer_has(hwnd: isize, uid: u32, guid: Option<GUID>) -> bool {
    let icon = NOTIFYICONIDENTIFIER {
        cbSize: std::mem::size_of::<NOTIFYICONIDENTIFIER>() as u32,
        hWnd: HWND(hwnd as *mut _), uID: uid, guidItem: guid.unwrap_or_default(),
    };
    unsafe { Shell_NotifyIconGetRect(&icon) }.is_ok()
}

fn look() {
    let notes = notes(KEY);
    let mut by_exe: HashMap<String, Vec<isize>> = HashMap::new();
    for (pid, windows) in windows_by_process() {
        if pid == std::process::id() { continue; }
        if let Some(exe) = crate::commands::process_path(pid) { by_exe.entry(exe.to_lowercase()).or_default().extend(windows); }
    }
    let mut found = Vec::new();
    for note in notes {
        let guid = note.guid.as_ref().map(guid_bytes);
        for &hwnd in by_exe.get(&note.exe).into_iter().flatten() {
            if crate::tray_host::has(hwnd, note.uid, guid) || !explorer_has(hwnd, note.uid, note.guid) { continue; }
            found.push(Missing { hwnd, uid: note.uid, guid, tip: note.tip.trim().to_string(), picture: crate::utils::png_data_url(&note.picture) });
            // With a GUID any window of the program finds the icon.
            if guid.is_some() { break; }
        }
    }
    // Asked by themselves: the call to everyone may have come while Explorer's taskbar was in front.
    let ask: Vec<isize> = {
        let mut asked = ASKED.lock().unwrap_or_else(|e| e.into_inner());
        let asked = asked.get_or_insert_with(HashMap::new);
        asked.retain(|hwnd, _| found.iter().any(|m: &Missing| m.hwnd == *hwnd));
        found.iter().map(|m| m.hwnd).filter(|hwnd| {
            let times = asked.entry(*hwnd).or_insert(0);
            *times += 1;
            *times <= 2
        }).collect()
    };
    if !ask.is_empty() {
        crate::diagnostics::log(&format!("tray host: Explorer has {} more icons, asking for {} of them", found.len(), ask.len()));
        crate::tray_host::ask_again(&ask);
    }
    *FOUND.lock().unwrap_or_else(|e| e.into_inner()) = found;
}

/// Looks for missing icons in the background, at most every few seconds.
pub fn refresh() {
    let now = crate::utils::get_now_ms();
    if now - LOOKED_AT.load(Ordering::Relaxed) < 5000 || LOOKING.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(|| {
        look();
        LOOKED_AT.store(crate::utils::get_now_ms(), Ordering::Relaxed);
        LOOKING.store(false, Ordering::SeqCst);
    });
}

pub fn found() -> Vec<Missing> {
    FOUND.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_with_a_known_folder() {
        let folder = |g: &GUID| (*g == GUID::from_u128(0x1AC14E77_02E7_4E5D_B744_2EB1AE5198B7)).then(|| r"C:\Windows\System32".to_string());
        assert_eq!(full_path(r"C:\Apps\Slack.exe", folder).as_deref(), Some(r"c:\apps\slack.exe"));
        assert_eq!(full_path(r"{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\a\b.exe", folder).as_deref(), Some(r"c:\windows\system32\a\b.exe"));
        assert_eq!(full_path(r"{00000000-02E7-4E5D-B744-2EB1AE5198B7}\b.exe", folder), None);
        assert_eq!(full_path(r"{bad}\b.exe", folder), None);
    }

    #[test]
    fn guids_as_in_the_messages() {
        let g = parse_guid("{A3F1C2D4-1111-4222-8333-944455556661}").unwrap();
        assert_eq!(guid_bytes(&g), [0xD4, 0xC2, 0xF1, 0xA3, 0x11, 0x11, 0x22, 0x42, 0x83, 0x33, 0x94, 0x44, 0x55, 0x55, 0x66, 0x61]);
        assert_eq!(parse_guid("A3F1"), None);
    }

    #[test]
    fn looking_on_this_computer_works() {
        look();
    }
}
