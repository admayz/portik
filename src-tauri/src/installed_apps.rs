//! The installed programs, as Windows' own Settings lists them, and removing one with its own uninstaller.
//! Portik deletes nothing itself.
use crate::registry::Key;
use crate::run_program;
use serde::Serialize;
use windows::core::HSTRING;
use windows::ApplicationModel::{Package, PackageSignatureKind};
use windows::Management::Deployment::PackageManager;
use windows::Win32::System::Com::COINIT_MULTITHREADED;
use windows::Win32::System::Registry::{HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};

const PLACES: [(&str, HKEY, &str); 3] = [
    ("all", HKEY_LOCAL_MACHINE, r"Software\Microsoft\Windows\CurrentVersion\Uninstall"),
    ("all32", HKEY_LOCAL_MACHINE, r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"),
    ("user", HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Uninstall"),
];

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Program {
    id: String,
    pub name: String,
    publisher: String,
    version: String,
    /// As its installer noted it; 0 when it did not.
    bytes: u64,
    /// YYYY-MM-DD, or empty
    date: String,
    pub icon: String,
    store: bool,
}

/// Portik can't remove itself while it runs, and its windows are drawn by WebView2.
fn is_needed(key: &str, title: &str) -> bool {
    key.eq_ignore_ascii_case("portik") || key.to_lowercase().contains("edgewebview") || title.to_lowercase().contains("webview2 runtime")
}

fn is_msi(key: &str) -> bool {
    key.len() == 38 && key.starts_with('{') && key.ends_with('}') && key[1..37].bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
}

/// "20270318" as 2027-03-18; installers write other things there too.
fn date(text: &str) -> String {
    chrono::NaiveDate::parse_from_str(text, "%Y%m%d").ok().filter(|_| text.len() == 8).map(|d| d.to_string()).unwrap_or_default()
}

fn read(place: &str, name: &str, key: &Key) -> Option<Program> {
    let title = key.text("DisplayName")?;
    let hidden = key.number("SystemComponent") == Some(1) || key.number("NoRemove") == Some(1) || key.text("ParentKeyName").is_some() || is_needed(name, &title);
    let update = key.text("ReleaseType").is_some_and(|r| ["security update", "update rollup", "update", "hotfix", "service pack"].contains(&r.to_lowercase().as_str()));
    if hidden || update {
        return None;
    }
    command(name, key)?;
    Some(Program {
        id: format!("{place}|{name}"),
        name: title,
        publisher: key.text("Publisher").unwrap_or_default(),
        version: key.text("DisplayVersion").unwrap_or_default(),
        bytes: key.number("EstimatedSize").unwrap_or(0) as u64 * 1024,
        date: key.text("InstallDate").map(|d| date(&d)).unwrap_or_default(),
        icon: key.text("DisplayIcon").unwrap_or_default(),
        store: false,
    })
}

/// What removes it: program and arguments.
fn command(name: &str, key: &Key) -> Option<(String, String)> {
    if key.number("WindowsInstaller") == Some(1) && is_msi(name) {
        return Some((run_program::system32("msiexec.exe"), format!("/X{name}")));
    }
    let (exe, args) = run_program::split_real(&key.text("UninstallString")?);
    let file = exe.to_lowercase();
    if file == "msiexec" || file == "msiexec.exe" || file.ends_with(r"\msiexec.exe") {
        // Many write /I, which would open the installer's "change" page.
        let args = if args.get(..2).is_some_and(|a| a.eq_ignore_ascii_case("/i")) { format!("/X{}", &args[2..]) } else { args };
        return Some((run_program::system32("msiexec.exe"), args));
    }
    Some((exe, args))
}

fn desktop() -> Vec<Program> {
    let mut out = Vec::new();
    for (place, root, path) in PLACES {
        let Some(all) = Key::open(root, path) else { continue };
        out.extend(all.children().iter().filter_map(|name| read(place, name, &all.child(name)?)));
    }
    out
}

/// A Store app the user can open; the parts other apps are built on have nothing to open.
fn store_program(package: &Package) -> Option<Program> {
    if package.IsFramework().unwrap_or(true) || package.IsResourcePackage().unwrap_or(false) || package.SignatureKind().ok()? == PackageSignatureKind::System {
        return None;
    }
    let id = package.Id().ok()?;
    let family = id.FamilyName().ok()?.to_string();
    // Without these the Store can't bring anything back.
    if ["Microsoft.WindowsStore_", "Microsoft.StorePurchaseApp_", "Microsoft.DesktopAppInstaller_"].iter().any(|p| family.starts_with(p)) {
        return None;
    }
    let entry = package.GetAppListEntries().ok()?.into_iter().next()?;
    let name = package.DisplayName().ok()?.to_string();
    let version = id.Version().map(|v| format!("{}.{}.{}.{}", v.Major, v.Minor, v.Build, v.Revision)).unwrap_or_default();
    let installed = package.InstalledDate().ok().and_then(|d| chrono::DateTime::from_timestamp(d.UniversalTime / 10_000_000 - 11_644_473_600, 0));
    (!name.is_empty()).then(|| Program {
        id: format!("store|{}", id.FullName().map(|n| n.to_string()).unwrap_or_default()),
        name,
        publisher: package.PublisherDisplayName().map(|p| p.to_string()).unwrap_or_default(),
        version,
        bytes: 0,
        date: installed.map(|d| d.with_timezone(&chrono::Local).date_naive().to_string()).unwrap_or_default(),
        icon: entry.AppUserModelId().map(|a| format!(r"shell:AppsFolder\{a}")).unwrap_or_default(),
        store: true,
    })
}

fn store() -> windows::core::Result<Vec<Program>> {
    Ok(PackageManager::new()?.FindPackagesByUserSecurityId(&HSTRING::new())?.into_iter().filter_map(|p| store_program(&p)).collect())
}

/// Name and icon of a package, for the list of startup programs.
pub fn store_app(family: &str) -> Option<Program> {
    let package = PackageManager::new().ok()?.FindPackagesByUserSecurityIdPackageFamilyName(&HSTRING::new(), &HSTRING::from(family)).ok()?.into_iter().next()?;
    let entry = package.GetAppListEntries().ok().and_then(|all| all.into_iter().next());
    Some(Program {
        name: package.DisplayName().ok().map(|n| n.to_string()).filter(|n| !n.is_empty())?,
        icon: entry.and_then(|e| e.AppUserModelId().ok()).map(|a| format!(r"shell:AppsFolder\{a}")).unwrap_or_default(),
        ..Default::default()
    })
}

#[tauri::command]
pub async fn programs_list() -> Vec<Program> {
    tauri::async_runtime::spawn_blocking(|| {
        run_program::with_com(COINIT_MULTITHREADED, || {
            let mut all = desktop();
            match store() {
                Ok(apps) => all.extend(apps),
                Err(e) => crate::diagnostics::log(&format!("programs: store apps can't be read: {e}")),
            }
            all.sort_by_key(|p| p.name.to_lowercase());
            all
        })
    })
    .await
    .unwrap_or_default()
}

/// Whether a program is still installed, while its uninstaller is open.
#[tauri::command]
pub async fn program_present(id: String) -> bool {
    tauri::async_runtime::spawn_blocking(move || find(&id).is_some()).await.unwrap_or(true)
}

fn find(id: &str) -> Option<(String, Key)> {
    let (place, name) = id.split_once('|')?;
    let (_, root, path) = PLACES.into_iter().find(|p| p.0 == place)?;
    let key = Key::open(root, path)?.child(Some(name).filter(|n| !n.is_empty() && !n.contains('\\'))?)?;
    read(place, name, &key)?;
    Some((name.to_string(), key))
}

/// Opens a program's own uninstaller; a Store app is removed right here. True when it is already gone.
#[tauri::command]
pub async fn program_uninstall(window: tauri::WebviewWindow, id: String) -> Result<bool, String> {
    let owner = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
    tauri::async_runtime::spawn_blocking(move || {
        if id.starts_with("store|") {
            return run_program::with_com(COINIT_MULTITHREADED, || remove_store(&id)).map(|_| true);
        }
        let (name, key) = find(&id).ok_or("Bu program artık kurulu değil.")?;
        let (exe, args) = command(&name, &key).ok_or("Bu programın kaldırıcısı yok.")?;
        if exe.contains('\\') && !std::path::Path::new(&exe).is_file() {
            return Err("Bu programın kaldırıcısı bulunamadı; dosyaları elle silinmiş olabilir.".into());
        }
        run_program::start(owner, &exe, &args, false).map(|_| false)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn remove_store(id: &str) -> Result<(), String> {
    let failed = |e: windows::core::Error| format!("Kaldırılamadı: {}", e.message());
    if !store().map_err(failed)?.iter().any(|p| p.id == id) {
        return Err("Bu program artık kurulu değil.".into());
    }
    let name = HSTRING::from(&id["store|".len()..]);
    let result = PackageManager::new().and_then(|m| m.RemovePackageAsync(&name)).and_then(|work| work.get()).map_err(failed)?;
    match result.ExtendedErrorCode() {
        Ok(code) if code.is_err() => Err(format!("Kaldırılamadı: {}", code.message())),
        _ => Ok(()),
    }
}

/// `"C:\x\a.exe",0` as a file and the number of the icon in it.
fn icon_place(text: &str) -> (String, i32) {
    let (file, index) = match text.rsplit_once(',') {
        Some((file, index)) if index.trim().parse::<i32>().is_ok() => (file, index.trim().parse().unwrap_or(0)),
        _ => (text, 0),
    };
    (file.trim().trim_matches('"').to_string(), index)
}

/// A small icon for a row. Not kept: the dock's icon cache stays in memory for as long as Portik runs.
#[tauri::command]
pub async fn program_icon(icon: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        run_program::with_com(COINIT_MULTITHREADED, || {
            if icon.starts_with(r"shell:AppsFolder\") {
                return crate::commands::icon_from_aumid(&icon, 48);
            }
            let (file, index) = icon_place(&icon);
            crate::commands::icon_from_resource(&format!("{file},{index}"))
        })
    })
    .await
    .ok()
    .flatten()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::registry::wide;
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{RegDeleteTreeW, RegSetKeyValueW, REG_DWORD, REG_SZ};

    #[test]
    fn dates_icons_and_ids() {
        assert_eq!(date("20270318"), "2027-03-18");
        assert_eq!((date("3/18/2027"), date("20271399"), date("")), Default::default());
        assert_eq!(icon_place(r#""C:\a, b\x.exe",-3"#), (r"C:\a, b\x.exe".into(), -3));
        assert_eq!(icon_place(r"C:\a, b\x.ico"), (r"C:\a, b\x.ico".into(), 0));
        assert!(is_msi("{90160000-008C-0000-1000-0000000FF1CE}") && !is_msi("{90160000}") && !is_msi("Portik"));
        assert!(is_needed("Portik", "Portik") && is_needed("Microsoft EdgeWebView", "") && !is_needed("Microsoft Edge", "Microsoft Edge"));
        assert!(is_needed("{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}", "Microsoft Edge WebView2 Runtime"));
        assert!(find(r"user|..\Run").is_none() && find("user|").is_none() && find("nowhere|x").is_none());
    }

    fn put(path: &str, name: &str, text: &str) {
        let data = wide(text);
        unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, PCWSTR(wide(path).as_ptr()), PCWSTR(wide(name).as_ptr()), REG_SZ.0, Some(data.as_ptr().cast()), data.len() as u32 * 2) }.ok().unwrap();
    }

    fn put_number(path: &str, name: &str, n: u32) {
        unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, PCWSTR(wide(path).as_ptr()), PCWSTR(wide(name).as_ptr()), REG_DWORD.0, Some((&n as *const u32).cast()), 4) }.ok().unwrap();
    }

    /// Against the real registry, in a key of its own.
    #[test]
    fn entries_are_read_and_the_right_command_removes_them() {
        let root = format!(r"Software\PortikTest\programs-{}", std::process::id());
        let entry = |name: &str| format!(r"{root}\{name}");
        put(&entry("A"), "DisplayName", "Örnek");
        put(&entry("A"), "UninstallString", r"C:\Program Files\Ornek\unins000.exe /LOG");
        put(&entry("A"), "InstallDate", "20270318");
        put_number(&entry("A"), "EstimatedSize", 2048);
        let msi = "{90160000-008C-0000-1000-0000000FF1CE}";
        put(&entry(msi), "DisplayName", "Msi");
        put_number(&entry(msi), "WindowsInstaller", 1);
        put(&entry("B"), "DisplayName", "Change");
        put(&entry("B"), "UninstallString", "MsiExec.exe /I{12}");
        put(&entry("Hidden"), "DisplayName", "Hidden");
        put(&entry("Hidden"), "UninstallString", "x.exe");
        put_number(&entry("Hidden"), "SystemComponent", 1);
        put(&entry("NoWayOut"), "DisplayName", "No uninstaller");

        let all = Key::open(HKEY_CURRENT_USER, &root).unwrap();
        let get = |name: &str| read("user", name, &all.child(name).unwrap());
        let a = get("A").unwrap();
        assert_eq!((a.name.as_str(), a.bytes, a.date.as_str()), ("Örnek", 2 * 1024 * 1024, "2027-03-18"));
        assert!(get("Hidden").is_none() && get("NoWayOut").is_none());
        let runs = |name: &str| command(name, &all.child(name).unwrap()).unwrap();
        assert_eq!(runs("A"), (r"C:\Program Files\Ornek\unins000.exe".into(), "/LOG".into()));
        assert_eq!(runs(msi), (run_program::system32("msiexec.exe"), format!("/X{msi}")));
        assert_eq!(runs("B"), (run_program::system32("msiexec.exe"), "/X{12}".into()));
        let _ = unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, PCWSTR(wide(&root).as_ptr())) };
    }

    #[test]
    fn this_computers_programs_can_be_read() {
        let all = desktop();
        assert!(all.iter().all(|p| !p.name.is_empty() && find(&p.id).is_some()));
        run_program::with_com(COINIT_MULTITHREADED, || store().unwrap());
    }
}
