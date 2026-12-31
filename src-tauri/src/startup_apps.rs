//! The programs that open with Windows, as Task Manager lists them. Turning one off leaves its entry where it is and only
//! writes the mark Windows keeps beside it, so it can always be turned on again.
use crate::registry::{wide, Key};
use crate::run_program;
use serde::Serialize;
use std::path::{Path, PathBuf};
use windows::core::PCWSTR;
use windows::Win32::System::Com::{CoTaskMemFree, COINIT_MULTITHREADED};
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_SET_VALUE, REG_BINARY, REG_DWORD,
    REG_OPTION_NON_VOLATILE, REG_VALUE_TYPE,
};
use windows::Win32::UI::Shell::{FOLDERID_CommonStartup, FOLDERID_Startup, SHGetKnownFolderPath, KF_FLAG_DEFAULT};

const APPROVED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved";
const STORE: &str = r"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\SystemAppData";

#[derive(Serialize, Clone, Debug)]
pub struct Item {
    id: String,
    name: String,
    /// Its program, or the whole command when that can't be told.
    path: String,
    icon: String,
    on: bool,
    /// For everyone on this computer: Windows asks for permission.
    admin: bool,
    /// Its program is no longer there.
    missing: bool,
    /// Set by a rule of the organisation.
    locked: bool,
}

enum From {
    Run(String),
    Folder(PathBuf),
}

/// One place Windows starts programs from, and where it keeps which of them are off.
struct Place {
    id: &'static str,
    root: HKEY,
    from: From,
    approved: String,
}

fn known_folder(id: *const windows::core::GUID) -> Option<PathBuf> {
    unsafe {
        let text = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let path = text.to_string().ok();
        CoTaskMemFree(Some(text.0 as *const _));
        path.map(PathBuf::from)
    }
}

fn places() -> Vec<Place> {
    let run = |id, root, path: &str, approved: &str| Place { id, root, from: From::Run(path.into()), approved: format!(r"{APPROVED}\{approved}") };
    let mut all = vec![
        run("user", HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", "Run"),
        run("all", HKEY_LOCAL_MACHINE, r"Software\Microsoft\Windows\CurrentVersion\Run", "Run"),
        run("all32", HKEY_LOCAL_MACHINE, r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run", "Run32"),
    ];
    for (id, root, folder) in [("folder", HKEY_CURRENT_USER, &FOLDERID_Startup), ("allfolder", HKEY_LOCAL_MACHINE, &FOLDERID_CommonStartup)] {
        if let Some(dir) = known_folder(folder) {
            all.push(Place { id, root, from: From::Folder(dir), approved: format!(r"{APPROVED}\StartupFolder") });
        }
    }
    all
}

/// Windows' mark: an odd first byte means off, no mark means on.
fn is_on(mark: Option<&[u8]>) -> bool {
    mark.and_then(|m| m.first()).is_none_or(|b| b & 1 == 0)
}

/// `now` is Windows' own time, 100 ns steps since 1601; Windows notes when a program was turned off.
fn mark(on: bool, now: u64) -> [u8; 12] {
    let mut out = [0u8; 12];
    out[0] = if on { 2 } else { 3 };
    if !on {
        out[4..].copy_from_slice(&now.to_le_bytes());
    }
    out
}

fn now() -> u64 {
    let t = unsafe { windows::Win32::System::SystemInformation::GetSystemTimeAsFileTime() };
    (t.dwHighDateTime as u64) << 32 | t.dwLowDateTime as u64
}

/// These run something else, so their own description says nothing.
fn is_host(exe: &str) -> bool {
    let stem = Path::new(exe).file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
    ["rundll32", "cmd", "powershell", "pwsh", "wscript", "cscript", "mshta", "explorer", "conhost", "msiexec", "update", "java", "javaw", "python", "pythonw", "node"]
        .contains(&stem.as_str())
}

fn is_missing(exe: &str) -> bool {
    exe.as_bytes().get(1) == Some(&b':') && !Path::new(exe).exists()
}

impl Place {
    fn admin(&self) -> bool {
        self.root == HKEY_LOCAL_MACHINE
    }

    /// The names Windows knows the entries by.
    fn names(&self) -> Vec<String> {
        match &self.from {
            From::Run(path) => Key::open(self.root, path).map(|k| k.values()).unwrap_or_default().into_iter().filter(|n| !n.is_empty()).collect(),
            From::Folder(dir) => std::fs::read_dir(dir)
                .map(|all| all.flatten().filter(|e| e.path().is_file()).map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| !n.eq_ignore_ascii_case("desktop.ini")).collect())
                .unwrap_or_default(),
        }
    }

    fn on(&self, name: &str) -> bool {
        is_on(Key::open(self.root, &self.approved).and_then(|k| k.bytes(name)).as_deref())
    }

    fn items(&self) -> Vec<Item> {
        let key = match &self.from {
            From::Run(path) => Key::open(self.root, path),
            From::Folder(_) => None,
        };
        let read = |name: String| {
            let (title, path) = match &self.from {
                From::Run(_) => {
                    let command = key.as_ref()?.text(&name)?;
                    let exe = run_program::split_real(&command).0;
                    let described = if is_host(&exe) { None } else { crate::utils::exe_description(&exe) };
                    (described.unwrap_or_else(|| name.clone()), exe)
                }
                From::Folder(dir) => {
                    let file = dir.join(&name);
                    let path = file.to_string_lossy().into_owned();
                    let target = if name.to_lowercase().ends_with(".lnk") { crate::utils::resolve_shortcut(&path).map(|t| t.0) } else { None };
                    (file.file_stem()?.to_string_lossy().into_owned(), target.unwrap_or(path))
                }
            };
            Some(Item { id: format!("{}|{name}", self.id), name: title, icon: path.clone(), missing: is_missing(&path), path, on: self.on(&name), admin: self.admin(), locked: false })
        };
        self.names().into_iter().filter_map(read).collect()
    }

    fn set(&self, owner: isize, name: &str, on: bool) -> Result<(), String> {
        if !self.names().iter().any(|n| n == name) {
            return Err("Bu program artık listede yok.".into());
        }
        let mark = mark(on, now());
        if !write(self.root, &self.approved, name, REG_BINARY, &mark) && self.admin() {
            let hex: String = mark.iter().map(|b| format!("{b:02x}")).collect();
            let args = format!("add {} /v {} /t REG_BINARY /d {hex} /f /reg:64", run_program::quote(&format!(r"HKLM\{}", self.approved)), run_program::quote(name));
            run_program::start(owner, &run_program::system32("reg.exe"), &args, true)?;
        }
        if self.on(name) == on { Ok(()) } else { Err("Windows bu değişikliği kaydetmedi.".into()) }
    }
}

fn write(root: HKEY, path: &str, name: &str, kind: REG_VALUE_TYPE, data: &[u8]) -> bool {
    unsafe {
        let mut key = HKEY::default();
        if RegCreateKeyExW(root, PCWSTR(wide(path).as_ptr()), None, None, REG_OPTION_NON_VOLATILE, KEY_SET_VALUE, None, &mut key, None).is_err() {
            return false;
        }
        let ok = RegSetValueExW(key, PCWSTR(wide(name).as_ptr()), None, kind, Some(data)).is_ok();
        let _ = RegCloseKey(key);
        ok
    }
}

/// Store apps keep theirs per package: 0 and 1 are off, 2 is on, 3 and 4 are decided by the organisation.
fn store_items() -> Vec<Item> {
    let Some(root) = Key::open(HKEY_CURRENT_USER, STORE) else { return vec![] };
    let mut out = Vec::new();
    for family in root.children() {
        let Some(package) = root.child(&family) else { continue };
        let tasks: Vec<(String, u32)> = package.children().into_iter().filter_map(|t| Some((t.clone(), package.child(&t)?.number("State")?))).filter(|t| t.1 <= 4).collect();
        if tasks.is_empty() {
            continue;
        }
        // An app that was removed can leave its key behind.
        let Some(app) = crate::installed_apps::store_app(&family) else { continue };
        out.extend(tasks.into_iter().map(|(task, state)| Item {
            id: format!("store|{family}|{task}"),
            name: app.name.clone(),
            path: "Microsoft Store".into(),
            icon: app.icon.clone(),
            on: state == 2 || state == 4,
            admin: false,
            missing: false,
            locked: state >= 3,
        }));
    }
    out
}

fn set_store(family: &str, task: &str, on: bool) -> Result<(), String> {
    let state = Key::open(HKEY_CURRENT_USER, STORE).and_then(|k| k.child(family)?.child(task)?.number("State")).ok_or("Bu program artık listede yok.")?;
    if state >= 3 {
        return Err("Bunu kuruluşunun bir kuralı belirliyor.".into());
    }
    let path = format!(r"{STORE}\{family}\{task}");
    if on {
        write(HKEY_CURRENT_USER, &path, "UserEnabledStartupOnce", REG_DWORD, &1u32.to_le_bytes());
    }
    let value: u32 = if on { 2 } else { 1 };
    if write(HKEY_CURRENT_USER, &path, "State", REG_DWORD, &value.to_le_bytes()) { Ok(()) } else { Err("Windows bu değişikliği kaydetmedi.".into()) }
}

#[tauri::command]
pub async fn startup_list() -> Vec<Item> {
    tauri::async_runtime::spawn_blocking(|| {
        run_program::with_com(COINIT_MULTITHREADED, || {
            let mut all: Vec<Item> = places().iter().flat_map(Place::items).collect();
            all.extend(store_items());
            all.sort_by_key(|i| i.name.to_lowercase());
            all
        })
    })
    .await
    .unwrap_or_default()
}

/// The window names an entry by its id only; what to change is looked up again here.
#[tauri::command]
pub async fn startup_set(window: tauri::WebviewWindow, id: String, on: bool) -> Result<(), String> {
    let owner = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
    tauri::async_runtime::spawn_blocking(move || {
        let (place, name) = id.split_once('|').ok_or("Bu program artık listede yok.")?;
        if place == "store" {
            let (family, task) = name.split_once('|').filter(|(f, t)| !f.contains('\\') && !t.contains('\\')).ok_or("Bu program artık listede yok.")?;
            return set_store(family, task, on);
        }
        places().iter().find(|p| p.id == place).ok_or("Bu program artık listede yok.")?.set(owner, name, on)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::System::Registry::{RegDeleteTreeW, REG_SZ};

    #[test]
    fn marks_are_the_ones_windows_reads() {
        assert!(is_on(None));
        assert!(is_on(Some(&[2, 0, 0, 0])) && is_on(Some(&[6, 0, 0, 0])));
        assert!(!is_on(Some(&[3, 0, 0, 0])) && !is_on(Some(&[7, 0, 0, 0])));
        assert_eq!(mark(true, 9), [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        assert_eq!(mark(false, 0x0102), [3, 0, 0, 0, 2, 1, 0, 0, 0, 0, 0, 0]);
    }

    /// Against the real registry, in a key of its own.
    #[test]
    fn an_entry_is_turned_off_and_on_and_its_command_stays() {
        let root = format!(r"Software\PortikTest\startup-{}", std::process::id());
        let run = format!(r"{root}\Run");
        let command: Vec<u8> = wide(r#""%SystemRoot%\System32\cmd.exe" /c exit"#).iter().flat_map(|u| u.to_le_bytes()).collect();
        assert!(write(HKEY_CURRENT_USER, &run, "Örnek program", windows::Win32::System::Registry::REG_EXPAND_SZ, &command));
        let gone: Vec<u8> = wide(r"C:\portik yok\yok.exe -a").iter().flat_map(|u| u.to_le_bytes()).collect();
        assert!(write(HKEY_CURRENT_USER, &run, "Gone", REG_SZ, &gone));

        let place = Place { id: "user", root: HKEY_CURRENT_USER, from: From::Run(run.clone()), approved: format!(r"{root}\Approved") };
        let find = |name: &str| place.items().into_iter().find(|i| i.id == format!("user|{name}")).unwrap();
        let first = find("Örnek program");
        assert!(first.on && !first.missing && !first.admin);
        assert_eq!(first.name, "Örnek program");
        assert!(first.path.to_lowercase().ends_with(r"\system32\cmd.exe") && !first.path.contains('%'));
        assert!(find("Gone").missing);

        place.set(0, "Örnek program", false).unwrap();
        assert!(!find("Örnek program").on && find("Gone").on);
        assert_eq!(find("Örnek program").path, first.path);
        place.set(0, "Örnek program", true).unwrap();
        assert!(find("Örnek program").on);
        assert!(place.set(0, "Unknown", false).is_err());
        let _ = unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, PCWSTR(wide(&root).as_ptr())) };
    }

    #[test]
    fn this_computers_list_can_be_read() {
        run_program::with_com(COINIT_MULTITHREADED, || {
            for item in places().iter().flat_map(Place::items).chain(store_items()) {
                assert!(!item.name.is_empty() && item.id.contains('|'), "{item:?}");
            }
        });
    }
}
