//! The list Windows shows when an app's taskbar button is right-clicked: recent files, the app's own groups and tasks.
//! Recent files come from IApplicationDocumentLists. Apps write their own groups with ICustomDestinationList, which
//! has no public way to read them back, so that file is parsed here.
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::ffi::c_void;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use windows::core::{Interface, BOOL, GUID, HRESULT, PCWSTR, PWSTR};
use windows::Win32::Foundation::{HWND, PROPERTYKEY};
use windows::Win32::System::Com::StructuredStorage::{PropVariantClear, PropVariantToStringAlloc};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, IPersistStream, IStream, CLSCTX_INPROC_SERVER,
    COINIT_APARTMENTTHREADED, STREAM_SEEK_CUR, STREAM_SEEK_SET,
};
use windows::Win32::UI::Shell::Common::IObjectArray;
use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
use windows::Win32::UI::Shell::{
    ApplicationDocumentLists, IApplicationDocumentLists, IShellItem, IShellLinkW, SHCreateItemFromParsingName,
    SHCreateMemStream, SHGetNameFromIDList, SHLoadIndirectString, ShellExecuteW, ShellLink, ADLT_FREQUENT, ADLT_RECENT,
    SIGDN, SIGDN_DESKTOPABSOLUTEPARSING, SIGDN_NORMALDISPLAY,
};

const MAX_ITEMS: usize = 10;
const EXPLORER: &str = "Microsoft.Windows.Explorer";
const PKEY_TITLE: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0xF29F85E0_4FF9_1068_AB91_08002B27B3D9), pid: 2 };
const PKEY_SEPARATOR: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0x9F4C2855_9F79_4B39_A8D0_E1D42DE1D5F3), pid: 6 };

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct JumpItem {
    name: String,
    path: String,
    args: String,
    dir: String,
    /// A file for the app to open, rather than a command of its own.
    document: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct JumpGroup {
    /// "recent", "frequent", "tasks", or "custom" with the app's own title.
    kind: &'static str,
    title: String,
    items: Vec<JumpItem>,
}

/// Undocumented, but the same since Windows 8: the app id the taskbar itself uses for a window or a shortcut.
#[windows::core::interface("de25675a-72de-44b4-9373-05170450c140")]
unsafe trait IApplicationResolver: windows::core::IUnknown {
    unsafe fn app_id_for_shortcut(&self, item: *mut c_void, id: *mut PWSTR) -> HRESULT;
    unsafe fn app_id_for_shortcut_object(&self, link: *mut c_void, item: *mut c_void, id: *mut PWSTR) -> HRESULT;
    unsafe fn app_id_for_window(&self, hwnd: HWND, id: *mut PWSTR, no_pin: *mut BOOL, explicit: *mut BOOL, embedded: *mut BOOL) -> HRESULT;
}

const RESOLVER: GUID = GUID::from_u128(0x660b90c8_73a9_4b58_8cae_355b7f55341b);

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn until_nul(buf: &[u16]) -> String {
    String::from_utf16_lossy(&buf[..buf.iter().position(|&c| c == 0).unwrap_or(buf.len())])
}

unsafe fn take(text: PWSTR) -> Option<String> {
    if text.is_null() {
        return None;
    }
    let s = String::from_utf16_lossy(text.as_wide());
    CoTaskMemFree(Some(text.0 as *const _));
    (!s.trim().is_empty()).then_some(s)
}

unsafe fn resolver() -> Option<IApplicationResolver> {
    CoCreateInstance(&RESOLVER, None, CLSCTX_INPROC_SERVER).ok()
}

unsafe fn window_app_id(hwnd: HWND) -> Option<String> {
    let mut id = PWSTR::null();
    let (mut a, mut b, mut c) = (BOOL(0), BOOL(0), BOOL(0));
    let found = resolver().and_then(|r| {
        r.app_id_for_window(hwnd, &mut id, &mut a, &mut b, &mut c).is_ok().then(|| take(id)).flatten()
    });
    found.or_else(|| crate::utils::get_window_app_user_model_id(hwnd))
}

unsafe fn shortcut_app_id(lnk: &str) -> Option<String> {
    let item: IShellItem = SHCreateItemFromParsingName(PCWSTR(wide(lnk).as_ptr()), None).ok()?;
    let mut id = PWSTR::null();
    resolver()?.app_id_for_shortcut(item.as_raw(), &mut id).is_ok().then(|| take(id)).flatten()
}

/// A Start menu or taskbar shortcut that starts this program: it carries the app id that a bare exe path doesn't.
fn shortcut_to(exe: &str) -> Option<String> {
    let mut dirs: Vec<(PathBuf, u32)> = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        dirs.push((Path::new(&appdata).join(r"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"), 0));
        dirs.push((Path::new(&appdata).join(r"Microsoft\Windows\Start Menu\Programs"), 0));
    }
    if let Ok(data) = std::env::var("ProgramData") {
        dirs.push((Path::new(&data).join(r"Microsoft\Windows\Start Menu\Programs"), 0));
    }
    while let Some((dir, depth)) = dirs.pop() {
        for entry in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            let p = entry.path();
            if entry.file_type().is_ok_and(|t| t.is_dir()) {
                if depth < 3 { dirs.push((p, depth + 1)); }
            } else if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk")) {
                let lnk = p.to_string_lossy().into_owned();
                if crate::utils::resolve_shortcut(&lnk).is_some_and(|(target, args)| args.trim().is_empty() && target.eq_ignore_ascii_case(exe)) {
                    return Some(lnk);
                }
            }
        }
    }
    None
}

/// For a pinned app that isn't running. Remembered, because it can mean reading every shortcut.
unsafe fn pinned_app_id(path: &str, args: &str) -> Option<String> {
    static KNOWN: Mutex<Option<HashMap<String, Option<String>>>> = Mutex::new(None);
    if path.contains('!') || path.eq_ignore_ascii_case(EXPLORER) {
        let id = path.trim();
        return Some(id.rsplit_once('\\').map_or(id, |(_, id)| id).to_string());
    }
    let key = format!("{}|{args}", path.to_lowercase());
    if let Some(hit) = KNOWN.lock().ok().and_then(|g| g.as_ref().and_then(|m| m.get(&key).cloned())) {
        return hit;
    }
    let web_app = args.split_whitespace().find_map(|a| a.strip_prefix("--app-id="));
    let lnk = if let Some(app) = web_app {
        crate::taskbar_pins::shortcut_for_web_app(app)
    } else if path.to_lowercase().ends_with(".lnk") {
        Some(path.to_string())
    } else if path.to_lowercase().ends_with("\\explorer.exe") {
        return Some(EXPLORER.into());
    } else {
        shortcut_to(path)
    };
    let id = lnk.and_then(|l| shortcut_app_id(&l));
    if let Ok(mut g) = KNOWN.lock() {
        g.get_or_insert_with(Default::default).insert(key, id.clone());
    }
    id
}

/// Windows names an app's list file after the CRC-64 of its upper-case id.
fn list_file_name(app_id: &str) -> String {
    let mut crc = u64::MAX;
    for byte in app_id.to_uppercase().encode_utf16().flat_map(u16::to_le_bytes) {
        crc ^= byte as u64;
        for _ in 0..8 {
            crc = if crc & 1 == 1 { (crc >> 1) ^ 0x92C6_4265_D321_39A4 } else { crc >> 1 };
        }
    }
    format!("{crc:x}.customDestinations-ms")
}

unsafe fn text_property(store: &IPropertyStore, key: &PROPERTYKEY) -> Option<String> {
    let mut value = store.GetValue(key).ok()?;
    let text = PropVariantToStringAlloc(&value).ok().and_then(|t| take(t));
    let _ = PropVariantClear(&mut value);
    text
}

/// Titles can be references into a program's resources ("@app.dll,-123").
unsafe fn readable(text: String) -> String {
    if !text.starts_with('@') {
        return text;
    }
    let mut buf = [0u16; 512];
    match SHLoadIndirectString(PCWSTR(wide(&text).as_ptr()), &mut buf, None) {
        Ok(()) => until_nul(&buf),
        Err(_) => String::new(),
    }
}

unsafe fn from_link(link: &IShellLinkW) -> Option<JumpItem> {
    let store: Option<IPropertyStore> = link.cast().ok();
    // A line between tasks, not a task.
    if store.as_ref().is_some_and(|s| text_property(s, &PKEY_SEPARATOR).is_some_and(|v| v != "0" && !v.eq_ignore_ascii_case("false"))) {
        return None;
    }
    let shell_name = |form: SIGDN| {
        let pidl = link.GetIDList().ok().filter(|p| !p.is_null())?;
        let name = SHGetNameFromIDList(pidl, form).ok().and_then(|n| take(n));
        CoTaskMemFree(Some(pidl as *const _));
        name
    };
    let mut buf = [0u16; 1024];
    let mut path = if link.GetPath(&mut buf, std::ptr::null_mut(), 0).is_ok() { until_nul(&buf) } else { String::new() };
    if path.is_empty() {
        path = shell_name(SIGDN_DESKTOPABSOLUTEPARSING)?;
    }
    let mut buf = vec![0u16; 8192];
    let args = if link.GetArguments(&mut buf).is_ok() { until_nul(&buf) } else { String::new() };
    let mut buf = [0u16; 1024];
    let dir = if link.GetWorkingDirectory(&mut buf).is_ok() { until_nul(&buf) } else { String::new() };
    let name = store.and_then(|s| text_property(&s, &PKEY_TITLE)).map(|t| readable(t)).filter(|t| !t.trim().is_empty())
        .or_else(|| shell_name(SIGDN_NORMALDISPLAY))?;
    Some(JumpItem { name, path, args, dir, document: false })
}

unsafe fn known_items(app_id: &str, frequent: bool) -> Vec<JumpItem> {
    let read = || -> windows::core::Result<Vec<JumpItem>> {
        let lists: IApplicationDocumentLists = CoCreateInstance(&ApplicationDocumentLists, None, CLSCTX_INPROC_SERVER)?;
        lists.SetAppID(PCWSTR(wide(app_id).as_ptr()))?;
        let found: IObjectArray = lists.GetList(if frequent { ADLT_FREQUENT } else { ADLT_RECENT }, MAX_ITEMS as u32)?;
        let mut items = Vec::new();
        for i in 0..found.GetCount()? {
            if let Ok(item) = found.GetAt::<IShellItem>(i) {
                let name = item.GetDisplayName(SIGDN_NORMALDISPLAY).ok().and_then(|n| take(n));
                let path = item.GetDisplayName(SIGDN_DESKTOPABSOLUTEPARSING).ok().and_then(|n| take(n));
                if let (Some(name), Some(path)) = (name, path) {
                    items.push(JumpItem { name, path, args: String::new(), dir: String::new(), document: true });
                }
            } else if let Some(item) = found.GetAt::<IShellLinkW>(i).ok().and_then(|l| from_link(&l)) {
                items.push(item);
            }
        }
        Ok(items)
    };
    read().unwrap_or_default()
}

fn u32_at(data: &[u8], pos: &mut usize) -> Option<u32> {
    let v = u32::from_le_bytes(data.get(*pos..*pos + 4)?.try_into().ok()?);
    *pos += 4;
    Some(v)
}

const GROUP_END: [u8; 4] = 0xBABF_FBABu32.to_le_bytes();

/// Reads `count` saved shortcuts and leaves `pos` behind them, or None when something else is stored there.
unsafe fn saved_links(data: &[u8], stream: &IStream, pos: &mut usize, count: u32) -> Option<Vec<JumpItem>> {
    let mut items = Vec::new();
    for _ in 0..count {
        let class = GUID {
            data1: u32::from_le_bytes(data.get(*pos..*pos + 4)?.try_into().ok()?),
            data2: u16::from_le_bytes(data.get(*pos + 4..*pos + 6)?.try_into().ok()?),
            data3: u16::from_le_bytes(data.get(*pos + 6..*pos + 8)?.try_into().ok()?),
            data4: data.get(*pos + 8..*pos + 16)?.try_into().ok()?,
        };
        if class != ShellLink {
            return None;
        }
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        stream.Seek(*pos as i64 + 16, STREAM_SEEK_SET, None).ok()?;
        link.cast::<IPersistStream>().ok()?.Load(stream).ok()?;
        let mut now = 0u64;
        stream.Seek(0, STREAM_SEEK_CUR, Some(&mut now)).ok()?;
        *pos = now as usize;
        items.extend(from_link(&link));
    }
    Some(items)
}

unsafe fn custom_groups(data: &[u8], app_id: &str) -> Vec<JumpGroup> {
    let mut groups = Vec::new();
    let Some(stream) = SHCreateMemStream(Some(data)) else { return groups };
    let mut pos = 4;
    let Some(count) = u32_at(data, &mut pos) else { return groups };
    pos += 4;
    for _ in 0..count {
        let Some(kind) = u32_at(data, &mut pos) else { break };
        let mut title = String::new();
        let (kind, items) = match kind {
            1 => {
                let Some(known) = u32_at(data, &mut pos) else { break };
                let frequent = known == 1;
                (if frequent { "frequent" } else { "recent" }, Some(known_items(app_id, frequent)))
            }
            0 | 2 => {
                if kind == 0 {
                    let Some(len) = data.get(pos..pos + 2).map(|b| u16::from_le_bytes([b[0], b[1]]) as usize) else { break };
                    let Some(chars) = data.get(pos + 2..pos + 2 + len * 2) else { break };
                    title = readable(until_nul(&chars.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect::<Vec<_>>()));
                    pos += 2 + len * 2;
                }
                let Some(n) = u32_at(data, &mut pos) else { break };
                (if kind == 0 { "custom" } else { "tasks" }, saved_links(data, &stream, &mut pos, n))
            }
            _ => break,
        };
        if let Some(mut items) = items {
            items.truncate(MAX_ITEMS);
            if !items.is_empty() {
                groups.push(JumpGroup { kind, title, items });
            }
        }
        // Normally right here; further on when a group held something unreadable.
        let Some(end) = data.get(pos..).and_then(|rest| rest.windows(4).position(|w| w == GROUP_END)) else { break };
        pos += end + 4;
    }
    groups
}

unsafe fn groups_for(app_id: &str) -> Vec<JumpGroup> {
    let file = std::env::var("APPDATA").ok()
        .map(|a| Path::new(&a).join(r"Microsoft\Windows\Recent\CustomDestinations").join(list_file_name(app_id)));
    let mut groups = file.and_then(|f| std::fs::read(f).ok()).map(|data| custom_groups(&data, app_id)).unwrap_or_default();
    // Without groups of its own an app gets its recent files; File Explorer gets its frequent folders.
    if groups.is_empty() {
        let frequent = app_id.eq_ignore_ascii_case(EXPLORER);
        let items = known_items(app_id, frequent);
        if !items.is_empty() {
            groups.push(JumpGroup { kind: if frequent { "frequent" } else { "recent" }, title: String::new(), items });
        }
    }
    groups
}

fn with_com<T>(work: impl FnOnce() -> T) -> T {
    let com = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok();
    let out = work();
    if com {
        unsafe { CoUninitialize() };
    }
    out
}

#[tauri::command]
pub async fn jump_list(path: String, args: Option<String>, hwnd: Option<isize>) -> Vec<JumpGroup> {
    tauri::async_runtime::spawn_blocking(move || {
        with_com(|| unsafe {
            hwnd.and_then(|h| window_app_id(HWND(h as *mut _)))
                .or_else(|| pinned_app_id(&path, args.as_deref().unwrap_or("")))
                .map(|id| groups_for(&id))
                .unwrap_or_default()
        })
    })
    .await
    .unwrap_or_default()
}

/// Store apps have no program file to hand the document to.
unsafe fn open_in_store_app(app: &str, file: &str) -> bool {
    use windows::Win32::UI::Shell::{ApplicationActivationManager, IApplicationActivationManager, IShellItemArray, SHCreateShellItemArrayFromShellItem};
    let id = app.rsplit_once('\\').map_or(app, |(_, id)| id);
    let open = || -> windows::core::Result<u32> {
        let item: IShellItem = SHCreateItemFromParsingName(PCWSTR(wide(file).as_ptr()), None)?;
        let items: IShellItemArray = SHCreateShellItemArrayFromShellItem(&item)?;
        let manager: IApplicationActivationManager = CoCreateInstance(&ApplicationActivationManager, None, windows::Win32::System::Com::CLSCTX_ALL)?;
        manager.ActivateForFile(PCWSTR(wide(id).as_ptr()), &items, windows::core::w!("open"))
    };
    open().is_ok()
}

/// What to start for an item. A file goes to the app whose list it was in, which need not be its default app.
fn launch_target(app: &str, item: &JumpItem) -> (String, String) {
    let lower = app.to_lowercase();
    if item.document && lower.ends_with(".exe") && !lower.contains("\\windowsapps\\") && Path::new(app).is_file() {
        return (app.to_string(), format!("\"{}\"", item.path));
    }
    (item.path.clone(), item.args.clone())
}

#[tauri::command]
pub async fn jump_list_open(app_path: String, item: JumpItem) {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        with_com(|| unsafe {
            // An app pinned from the Start menu is known by its shortcut. One that starts something else with
            // arguments can't take a file, so that file goes to its default app.
            let app = if app_path.to_lowercase().ends_with(".lnk") {
                crate::utils::resolve_shortcut(&app_path).filter(|(_, args)| args.trim().is_empty()).map_or(String::new(), |(target, _)| target)
            } else {
                app_path
            };
            if item.document && app.contains('!') && open_in_store_app(&app, &item.path) {
                return;
            }
            let (file, args) = launch_target(&app, &item);
            let (file, args, dir) = (wide(&file), wide(&args), wide(&item.dir));
            let result = ShellExecuteW(
                None,
                PCWSTR::null(),
                PCWSTR(file.as_ptr()),
                PCWSTR(args.as_ptr()),
                if item.dir.is_empty() { PCWSTR::null() } else { PCWSTR(dir.as_ptr()) },
                windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL,
            );
            if result.0 as usize <= 32 {
                crate::diagnostics::log(&format!("jump list: opening an item failed, error code {}", result.0 as usize));
            }
        })
    })
    .await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::Win32::UI::Shell::Common::IObjectCollection;
    use windows::Win32::UI::Shell::{DestinationList, EnumerableObjectCollection, ICustomDestinationList};

    #[test]
    fn list_files_are_named_like_windows_names_them() {
        assert_eq!(list_file_name("Microsoft.Windows.Explorer"), "f01b4d95cf55d32a.customDestinations-ms");
        assert_eq!(list_file_name(r"{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\notepad.exe"), "9b9cdc69c1c24e2b.customDestinations-ms");
    }

    #[test]
    fn damaged_lists_are_left_alone() {
        with_com(|| unsafe {
            assert!(custom_groups(&[], "x").is_empty());
            assert!(custom_groups(&[2, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0, 0, 2, 0, 0, 0, 255, 255, 255, 255, 1], "x").is_empty());
        });
    }

    #[test]
    fn a_file_opens_in_the_app_whose_list_it_was_in() {
        let exe = std::env::current_exe().unwrap().to_string_lossy().into_owned();
        let mut item = JumpItem { name: "a".into(), path: r"C:\my work\a.sln".into(), args: String::new(), dir: String::new(), document: true };
        assert_eq!(launch_target(&exe, &item), (exe.clone(), r#""C:\my work\a.sln""#.to_string()));
        assert_eq!(launch_target("Some.App_x!App", &item).0, item.path);
        item.document = false;
        item.args = "--new-window".into();
        assert_eq!(launch_target(&exe, &item), (item.path.clone(), "--new-window".to_string()));
    }

    unsafe fn link(title: &str, args: &str) -> IShellLinkW {
        use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).unwrap();
        link.SetPath(PCWSTR(wide(r"C:\Windows\System32\notepad.exe").as_ptr())).unwrap();
        link.SetArguments(PCWSTR(wide(args).as_ptr())).unwrap();
        let store: IPropertyStore = link.cast().unwrap();
        store.SetValue(&PKEY_TITLE, &PROPVARIANT::from(title)).unwrap();
        store.Commit().unwrap();
        link
    }

    /// Windows writes the list, the code above reads it back.
    #[test]
    fn reads_a_list_that_windows_wrote() {
        with_com(|| unsafe {
            let id = "Portik.Tests.JumpList";
            let id_w = wide(id);
            let list: ICustomDestinationList = CoCreateInstance(&DestinationList, None, CLSCTX_INPROC_SERVER).unwrap();
            list.SetAppID(PCWSTR(id_w.as_ptr())).unwrap();
            let mut slots = 0u32;
            let _removed: IObjectArray = list.BeginList(&mut slots).unwrap();
            let collection = |links: &[(&str, &str)]| {
                let c: IObjectCollection = CoCreateInstance(&EnumerableObjectCollection, None, CLSCTX_INPROC_SERVER).unwrap();
                for (title, args) in links { c.AddObject(&link(title, args)).unwrap(); }
                c.cast::<IObjectArray>().unwrap()
            };
            list.AppendCategory(PCWSTR(wide("Projeler").as_ptr()), &collection(&[("Çözüm", "/a"), ("Second", "/b")])).unwrap();
            list.AddUserTasks(&collection(&[("New window", "/n")])).unwrap();
            list.CommitList().unwrap();

            let groups = groups_for(id);
            let _ = list.DeleteList(PCWSTR(id_w.as_ptr()));
            let seen: Vec<_> = groups.iter()
                .map(|g| (g.kind, g.title.as_str(), g.items.iter().map(|i| (i.name.as_str(), i.args.as_str())).collect::<Vec<_>>()))
                .collect();
            assert_eq!(seen, [
                ("custom", "Projeler", vec![("Çözüm", "/a"), ("Second", "/b")]),
                ("tasks", "", vec![("New window", "/n")]),
            ]);
            assert!(groups[0].items[0].path.to_lowercase().ends_with("notepad.exe"));
        });
    }

    /// The resolver is undocumented: a changed interface has to show up here, not as a crash in the dock.
    #[test]
    fn finds_the_app_id_of_a_window() {
        use windows::Win32::UI::Shell::PropertiesSystem::SHGetPropertyStoreForWindow;
        use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
        use windows::Win32::UI::WindowsAndMessaging::{CreateWindowExW, DestroyWindow, WS_OVERLAPPEDWINDOW};
        with_com(|| unsafe {
            let hwnd = CreateWindowExW(Default::default(), windows::core::w!("STATIC"), windows::core::w!("t"), WS_OVERLAPPEDWINDOW, 0, 0, 100, 100, None, None, None, None).unwrap();
            let key = PROPERTYKEY { fmtid: PKEY_SEPARATOR.fmtid, pid: 5 };
            let store: IPropertyStore = SHGetPropertyStoreForWindow(hwnd).unwrap();
            store.SetValue(&key, &PROPVARIANT::from("Portik.Tests.Window")).unwrap();
            let mut id = PWSTR::null();
            let (mut a, mut b, mut c) = (BOOL(0), BOOL(0), BOOL(0));
            resolver().expect("resolver").app_id_for_window(hwnd, &mut id, &mut a, &mut b, &mut c).unwrap();
            assert_eq!(take(id).as_deref(), Some("Portik.Tests.Window"));
            let _ = store.SetValue(&key, &PROPVARIANT::default());
            let _ = DestroyWindow(hwnd);
        });
    }
}
