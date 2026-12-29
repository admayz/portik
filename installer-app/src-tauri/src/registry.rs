use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteTreeW, RegGetValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
    HKEY_LOCAL_MACHINE, KEY_WRITE, REG_DWORD, REG_OPTION_NON_VOLATILE, REG_SZ, RRF_RT_REG_SZ,
};
use windows::core::PCWSTR;

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

const UNINSTALL_SUBKEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Portik";

pub struct UninstallInfo<'a> {
    pub display_name: &'a str,
    pub display_icon: &'a str,
    pub display_version: &'a str,
    pub publisher: &'a str,
    pub install_location: &'a str,
    pub uninstall_string: &'a str,
    pub estimated_size_kb: u32,
}

pub fn write_uninstall_entry(all_users: bool, info: &UninstallInfo) -> windows::core::Result<()> {
    unsafe {
        let root = if all_users { HKEY_LOCAL_MACHINE } else { HKEY_CURRENT_USER };
        let subkey_w = wide(UNINSTALL_SUBKEY);
        let mut hkey = HKEY::default();

        RegCreateKeyExW(
            root,
            PCWSTR(subkey_w.as_ptr()),
            Some(0),
            PCWSTR::null(),
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            None,
            &mut hkey,
            None,
        )
        .ok()?;

        set_string(hkey, "DisplayName", info.display_name)?;
        set_string(hkey, "DisplayIcon", info.display_icon)?;
        set_string(hkey, "DisplayVersion", info.display_version)?;
        set_string(hkey, "Publisher", info.publisher)?;
        set_string(hkey, "InstallLocation", info.install_location)?;
        set_string(hkey, "UninstallString", info.uninstall_string)?;
        set_dword(hkey, "NoModify", 1)?;
        set_dword(hkey, "NoRepair", 1)?;
        set_dword(hkey, "EstimatedSize", info.estimated_size_kb)?;

        RegCloseKey(hkey).ok()?;
    }
    Ok(())
}

unsafe fn set_string(hkey: HKEY, name: &str, value: &str) -> windows::core::Result<()> {
    let name_w = wide(name);
    let value_w = wide(value);
    let bytes = std::slice::from_raw_parts(value_w.as_ptr() as *const u8, value_w.len() * 2);
    RegSetValueExW(hkey, PCWSTR(name_w.as_ptr()), Some(0), REG_SZ, Some(bytes)).ok()
}

unsafe fn set_dword(hkey: HKEY, name: &str, value: u32) -> windows::core::Result<()> {
    let name_w = wide(name);
    let bytes = value.to_le_bytes();
    RegSetValueExW(hkey, PCWSTR(name_w.as_ptr()), Some(0), REG_DWORD, Some(&bytes)).ok()
}

/// The folder of the Portik already on this computer, and whether it is there for all users.
pub fn existing_install() -> Option<(String, bool)> {
    let subkey_w = wide(UNINSTALL_SUBKEY);
    let name_w = wide("InstallLocation");
    [(HKEY_CURRENT_USER, false), (HKEY_LOCAL_MACHINE, true)].into_iter().find_map(|(root, all_users)| {
        let mut buf = [0u16; 1024];
        let mut bytes = std::mem::size_of_val(&buf) as u32;
        unsafe {
            RegGetValueW(
                root,
                PCWSTR(subkey_w.as_ptr()),
                PCWSTR(name_w.as_ptr()),
                RRF_RT_REG_SZ,
                None,
                Some(buf.as_mut_ptr() as *mut _),
                Some(&mut bytes),
            )
            .ok()
            .ok()?;
        }
        let text = String::from_utf16_lossy(&buf[..bytes as usize / 2]);
        // The update installer writes the folder in quotes
        let dir = text.trim_end_matches('\0').trim_matches('"').to_string();
        crate::payload::app_exe_path(std::path::Path::new(&dir)).is_file().then_some((dir, all_users))
    })
}

/// Portik moves the taskbar's tray icons into the hidden icons list while that is open (src-tauri/src/tray_promoted.rs).
/// Closed in that moment, it leaves their ids in a file; put them back as the user had them.
pub fn restore_tray_icons() {
    let Ok(appdata) = std::env::var("APPDATA") else { return };
    let file = std::path::Path::new(&appdata).join("com.admayz.portik").join("tray_promoted.txt");
    let Ok(ids) = std::fs::read_to_string(&file) else { return };
    for id in ids.lines().filter(|l| !l.is_empty()) {
        unsafe {
            let path: Vec<u16> = format!(r"Control Panel\NotifyIconSettings\{id}").encode_utf16().chain(std::iter::once(0)).collect();
            let mut key = HKEY::default();
            if RegOpenKeyExW(HKEY_CURRENT_USER, PCWSTR(path.as_ptr()), Some(0), KEY_WRITE, &mut key).is_ok() {
                let _ = set_dword(key, "IsPromoted", 1);
                let _ = RegCloseKey(key);
            }
        }
    }
    let _ = std::fs::remove_file(file);
}

pub fn remove_uninstall_entry(all_users: bool) -> windows::core::Result<()> {
    unsafe {
        let root = if all_users { HKEY_LOCAL_MACHINE } else { HKEY_CURRENT_USER };
        let subkey_w = wide(UNINSTALL_SUBKEY);
        let install_key = wide(r"Software\admayz\portik");
        let _ = RegDeleteTreeW(root, PCWSTR(install_key.as_ptr()));
        RegDeleteTreeW(root, PCWSTR(subkey_w.as_ptr())).ok()
    }
}
