//! Icons the user lets Windows show on the taskbar itself are left out of the hidden icons flyout. With the taskbar
//! hidden by Portik they would be nowhere, so while Portik has the flyout open they are moved into it.
//! The ids are on disk while that lasts: a crash can't leave the user's choice changed.
use std::path::PathBuf;
use windows::core::{PCWSTR, PWSTR};
use windows::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ,
    KEY_SET_VALUE, REG_DWORD, REG_SAM_FLAGS,
};

const KEY: &str = r"Control Panel\NotifyIconSettings";
const NAME: PCWSTR = windows::core::w!("IsPromoted");

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn note() -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var("APPDATA").ok()?).join("com.admayz.portik").join("tray_promoted.txt"))
}

fn with_key<T>(path: &str, access: REG_SAM_FLAGS, work: impl FnOnce(HKEY) -> T) -> Option<T> {
    unsafe {
        let mut key = HKEY::default();
        RegOpenKeyExW(HKEY_CURRENT_USER, PCWSTR(wide(path).as_ptr()), Some(0), access, &mut key).ok().ok()?;
        let out = work(key);
        let _ = RegCloseKey(key);
        Some(out)
    }
}

fn is_promoted(root: &str, id: &str) -> bool {
    with_key(&format!(r"{root}\{id}"), KEY_READ, |key| unsafe {
        let mut value = [0u8; 4];
        let mut size = 4u32;
        RegQueryValueExW(key, NAME, None, None, Some(value.as_mut_ptr()), Some(&mut size)).is_ok() && u32::from_le_bytes(value) == 1
    })
    .unwrap_or(false)
}

fn set_promoted(root: &str, id: &str, on: bool) -> bool {
    with_key(&format!(r"{root}\{id}"), KEY_SET_VALUE, |key| unsafe {
        RegSetValueExW(key, NAME, Some(0), REG_DWORD, Some(&(on as u32).to_le_bytes())).is_ok()
    })
    .unwrap_or(false)
}

fn promoted_ids(root: &str) -> Vec<String> {
    let ids = with_key(root, KEY_READ, |key| {
        let mut ids = Vec::new();
        for i in 0.. {
            let mut name = [0u16; 256];
            let mut len = name.len() as u32;
            if unsafe { RegEnumKeyExW(key, i, Some(PWSTR(name.as_mut_ptr())), &mut len, None, None, None, None) }.is_err() { break; }
            ids.push(String::from_utf16_lossy(&name[..len as usize]));
        }
        ids
    });
    ids.unwrap_or_default().into_iter().filter(|id| is_promoted(root, id)).collect()
}

/// Puts back what a flyout, or a crash while one was open, left moved.
pub fn restore() {
    let Some(file) = note() else { return };
    let Ok(ids) = std::fs::read_to_string(&file) else { return };
    for id in ids.lines().filter(|l| !l.is_empty()) {
        set_promoted(KEY, id, true);
    }
    let _ = std::fs::remove_file(file);
}

/// Icons are back on the taskbar when this is dropped.
pub struct InFlyout(());

impl InFlyout {
    pub fn new() -> Option<Self> {
        restore();
        let ids = promoted_ids(KEY);
        if ids.is_empty() {
            return None;
        }
        let file = note()?;
        std::fs::create_dir_all(file.parent()?).ok()?;
        std::fs::write(file, ids.join("\n")).ok()?;
        let moved = ids.iter().filter(|id| set_promoted(KEY, id, false)).count();
        crate::diagnostics::log(&format!("tray: moved {moved} taskbar icons into the flyout"));
        Some(Self(()))
    }
}

impl Drop for InFlyout {
    fn drop(&mut self) {
        restore();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::System::Registry::{RegCreateKeyExW, RegDeleteTreeW, REG_OPTION_NON_VOLATILE};

    #[test]
    fn finds_and_flips_only_promoted_icons() {
        let root = format!(r"Software\PortikTests\Tray{}", std::process::id());
        for id in ["1", "2"] {
            let path = wide(&format!(r"{root}\{id}"));
            let mut key = HKEY::default();
            unsafe {
                RegCreateKeyExW(HKEY_CURRENT_USER, PCWSTR(path.as_ptr()), Some(0), PWSTR::null(), REG_OPTION_NON_VOLATILE, KEY_SET_VALUE, None, &mut key, None).ok().unwrap();
                let _ = RegCloseKey(key);
            }
        }
        assert!(promoted_ids(&root).is_empty());
        assert!(set_promoted(&root, "2", true));
        assert_eq!(promoted_ids(&root), ["2"]);
        assert!(set_promoted(&root, "2", false));
        assert!(promoted_ids(&root).is_empty());
        unsafe { let _ = RegDeleteTreeW(HKEY_CURRENT_USER, PCWSTR(wide(&root).as_ptr())); }
    }
}
