//! Files by name for quick search, answered by the index Windows Search already keeps. Portik scans and
//! stores nothing, so this costs nothing while nobody is searching.

use std::mem::{offset_of, size_of, ManuallyDrop};
use std::path::{Path, PathBuf};
use windows::core::{w, Interface, GUID, HSTRING};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
use windows::Win32::System::Search::*;

const SHOWN: usize = 8;
/// The SQL dialect of the provider.
const DEFAULT_DIALECT: GUID = GUID::from_u128(0xc8b521fb_5cf3_11ce_ade5_00aa0044773d);

#[derive(serde::Serialize, Debug)]
pub struct Found {
    path: String,
    name: String,
    folder: bool,
}

/// The query for names holding every word, newest first. None when there is too little to look for.
fn sql(query: &str) -> Option<String> {
    let words: Vec<&str> = query.split_whitespace().take(6).collect();
    if words.iter().map(|w| w.chars().count()).sum::<usize>() < 3 {
        return None;
    }
    let names: String = words
        .iter()
        .map(|w| {
            let w = w.replace('[', "[[]").replace('%', "[%]").replace('_', "[_]").replace('\'', "''");
            format!(" AND System.FileName LIKE '%{w}%'")
        })
        .collect();
    // ItemUrl, not ItemPathDisplay: the latter translates folder names on a Turkish Windows.
    Some(format!(
        "SELECT TOP 80 System.ItemUrl FROM SystemIndex WHERE SCOPE='file:'{names} \
         AND System.ItemUrl NOT LIKE '%/AppData/%' AND System.ItemUrl NOT LIKE '%/node[_]modules/%' \
         ORDER BY System.DateModified DESC"
    ))
}

/// "file:C:/Users/a/b.txt" as a Windows path.
fn path_of(url: &str) -> Option<String> {
    url.strip_prefix("file:").map(|p| p.replace('/', "\\"))
}

/// Windows' and programs' own folders, hidden ones and shortcuts (apps are already listed) are not what one looks for.
fn wanted(path: &str, system: &[String]) -> bool {
    let low = path.to_lowercase();
    !system.iter().any(|root| low.starts_with(root))
        && !low.split('\\').any(|part| part.starts_with('.') || part.starts_with('$'))
        && !low.ends_with(".lnk")
        && !low.ends_with("\\desktop.ini")
}

/// Lower case, with the Turkish i's alike, as the search window compares names.
fn fold(text: &str) -> String {
    text.replace('İ', "i").to_lowercase().replace('ı', "i")
}

/// Names that begin with what was typed come first; each group keeps the index's order, newest first.
fn rank(paths: &mut [String], query: &str) {
    let query = fold(query.trim());
    paths.sort_by_cached_key(|p| !fold(p.rsplit('\\').next().unwrap_or(p)).starts_with(&query));
}

fn system_folders() -> Vec<String> {
    ["SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramData"]
        .iter()
        .filter_map(|name| std::env::var(name).ok())
        .map(|p| format!("{}\\", p.to_lowercase()))
        .collect()
}

/// One row: the single bound column.
#[repr(C)]
struct Row {
    status: u32,
    length: usize,
    value: [u16; 1024],
}

/// Runs the query through the Windows Search OLE DB provider and hands each row's text to `row`.
unsafe fn rows(sql: &str, mut row: impl FnMut(String)) -> windows::core::Result<()> {
    let init: IDataInitialize = CoCreateInstance(&MSDAINITIALIZE, None, CLSCTX_INPROC_SERVER)?;
    let mut source = None;
    init.GetDataSource(
        None,
        CLSCTX_INPROC_SERVER.0,
        w!("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';"),
        &IDBInitialize::IID,
        &mut source,
    )?;
    let source: IDBInitialize = source.ok_or_else(windows::core::Error::from_win32)?.cast()?;
    source.Initialize()?;
    let session: IDBCreateCommand = source.cast::<IDBCreateSession>()?.CreateSession(None, &IDBCreateCommand::IID)?.cast()?;
    let command: ICommandText = session.CreateCommand(None, &ICommandText::IID)?.cast()?;
    command.SetCommandText(&DEFAULT_DIALECT, &HSTRING::from(sql))?;
    let mut set = None;
    command.Execute(None, &IRowset::IID, None, None, Some(&mut set))?;
    let set: IRowset = set.ok_or_else(windows::core::Error::from_win32)?.cast()?;

    let accessor: IAccessor = set.cast()?;
    let binding = DBBINDING {
        iOrdinal: 1,
        obValue: offset_of!(Row, value),
        obLength: offset_of!(Row, length),
        obStatus: offset_of!(Row, status),
        pTypeInfo: ManuallyDrop::new(None),
        pObject: std::ptr::null_mut(),
        pBindExt: std::ptr::null_mut(),
        dwPart: (DBPART_VALUE.0 | DBPART_LENGTH.0 | DBPART_STATUS.0) as u32,
        dwMemOwner: DBMEMOWNER_CLIENTOWNED.0 as u32,
        eParamIO: DBPARAMIO_NOTPARAM.0 as u32,
        cbMaxLen: size_of::<[u16; 1024]>(),
        dwFlags: 0,
        wType: DBTYPE_WSTR.0 as u16,
        bPrecision: 0,
        bScale: 0,
    };
    let mut handle = HACCESSOR::default();
    accessor.CreateAccessor(DBACCESSOR_ROWDATA.0 as u32, 1, &binding, size_of::<Row>(), &mut handle, None)?;

    let mut data = Box::new(Row { status: 0, length: 0, value: [0; 1024] });
    loop {
        let mut id = 0usize;
        let mut got = 0usize;
        // The `windows` crate takes the row count from the slice's length (here 1) and passes the slice as `HROW**`.
        // Its one pointer is not null, so the provider writes the handle into `id` and allocates nothing to free.
        let mut slot = [&mut id as *mut usize];
        set.GetNextRows(0, 0, &mut got, &mut slot)?;
        if got == 0 {
            break;
        }
        // A path too long for the buffer comes back marked as cut off and is left out.
        if set.GetData(id, handle, &mut *data as *mut Row as *mut _).is_ok() && data.status == DBSTATUS_S_OK.0 as u32 {
            let length = (data.length / 2).min(data.value.len());
            row(String::from_utf16_lossy(&data.value[..length]));
        }
        set.ReleaseRows(1, &id, std::ptr::null(), std::ptr::null_mut(), std::ptr::null_mut())?;
    }
    accessor.ReleaseAccessor(handle, None)?;
    Ok(())
}

fn search(query: &str) -> Result<Vec<Found>, String> {
    let Some(sql) = sql(query) else { return Ok(Vec::new()) };
    let system = system_folders();
    let mut paths = Vec::new();
    unsafe {
        let com = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let done = rows(&sql, |url| paths.extend(path_of(&url).filter(|p| wanted(p, &system))));
        if com {
            CoUninitialize();
        }
        done.map_err(|e| e.to_string())?;
    }
    rank(&mut paths, query);
    // The index can be behind: a file that is gone is not offered.
    Ok(paths
        .into_iter()
        .filter_map(|path| {
            let meta = std::fs::metadata(&path).ok()?;
            let name = Path::new(&path).file_name()?.to_string_lossy().into_owned();
            Some(Found { folder: meta.is_dir(), name, path })
        })
        .take(SHOWN)
        .collect())
}

#[tauri::command]
pub async fn file_search(query: String) -> Result<Vec<Found>, String> {
    tauri::async_runtime::spawn_blocking(move || search(&query)).await.map_err(|e| e.to_string())?
}

/// Opens a found file with its own program, or shows it in its folder.
#[tauri::command]
pub fn file_open(path: String, reveal: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let p = PathBuf::from(&path);
    if !p.is_absolute() || path.contains('"') || !p.exists() {
        return Err("no such file".into());
    }
    let mut cmd = std::process::Command::new("explorer.exe");
    // explorer wants /select,"path" exactly, which normal argument quoting breaks.
    if reveal {
        cmd.raw_arg(format!("/select,\"{path}\""));
    } else {
        cmd.raw_arg(format!("\"{path}\""));
    }
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asks_for_every_word_and_keeps_quotes_and_wildcards_literal() {
        assert_eq!(sql("ab"), None);
        assert_eq!(sql("  "), None);
        let q = sql("adem's 50%_[x]").unwrap();
        assert!(q.contains("System.FileName LIKE '%adem''s%'"), "{q}");
        assert!(q.contains("System.FileName LIKE '%50[%][_][[]x]%'"), "{q}");
    }

    #[test]
    fn names_that_begin_with_the_text_come_first() {
        let mut paths = ["C:\\a\\yeni rapor.txt", "C:\\a\\Rapor.txt", "C:\\a\\rapor eski.txt"].map(String::from);
        rank(&mut paths, "rapor");
        assert_eq!(paths, ["C:\\a\\Rapor.txt", "C:\\a\\rapor eski.txt", "C:\\a\\yeni rapor.txt"]);
    }

    #[test]
    fn leaves_out_system_hidden_and_shortcut_files() {
        let system = vec!["c:\\windows\\".to_string()];
        assert_eq!(path_of("file:C:/Users/a/Belge 1.pdf").as_deref(), Some("C:\\Users\\a\\Belge 1.pdf"));
        assert_eq!(path_of("mapi:abc"), None);
        assert!(wanted("C:\\Users\\a\\Documents\\rapor.docx", &system));
        assert!(!wanted("C:\\Windows\\notepad.exe", &system));
        assert!(!wanted("C:\\Users\\a\\.cargo\\config", &system));
        assert!(!wanted("C:\\Users\\a\\Desktop\\Oyun.lnk", &system));
    }

    /// Needs the Windows Search service and an indexed file, which a test machine does not have by itself:
    /// PORTIK_FIND=<part of its name> cargo test finds_an_indexed_file -- --ignored --nocapture
    #[test]
    #[ignore]
    fn finds_an_indexed_file() {
        let query = std::env::var("PORTIK_FIND").expect("set PORTIK_FIND");
        let started = std::time::Instant::now();
        let found = search(&query).unwrap();
        println!("{:?} in {:?}", found, started.elapsed());
        assert!(!found.is_empty());
    }
}
