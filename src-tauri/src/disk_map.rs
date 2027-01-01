//! The disk map: which folders take the room. Only folders are kept in memory; a folder's files are read when it is
//! shown. Nothing is read from inside a file.

use crate::recycle::{self, Removed, GONE, PROTECTED};
use serde::Serialize;
use std::collections::HashMap;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::sync::{Arc, Mutex, MutexGuard};
use windows::core::HSTRING;
use windows::Win32::Storage::FileSystem::{GetCompressedFileSizeW, GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW};
use windows::Win32::System::Threading::{GetCurrentThread, SetThreadPriority, THREAD_MODE_BACKGROUND_BEGIN};
use windows::Win32::UI::Shell::{
    FOLDERID_Desktop, FOLDERID_Documents, FOLDERID_Downloads, FOLDERID_Music, FOLDERID_Pictures, FOLDERID_Videos, SHGetKnownFolderPath, KF_FLAG_DEFAULT,
};

const SYSTEM: u32 = 0x4;
const SPARSE_OR_COMPRESSED: u32 = 0x200 | 0x800;
/// Reading such a file would download it.
pub const CLOUD_ONLY: u32 = 0x40_0000 | 0x4_0000 | 0x1000;
const SHOWN: usize = 200;

/// Lower case, without the long path prefix or a trailing backslash.
fn low(path: &Path) -> String {
    let s = path.to_string_lossy().to_lowercase();
    s.strip_prefix(r"\\?\").unwrap_or(&s).trim_end_matches('\\').to_string()
}

fn inside(path: &str, folder: &str) -> bool {
    path.strip_prefix(folder).is_some_and(|rest| rest.is_empty() || rest.starts_with('\\'))
}

pub struct Protected {
    /// Windows' and programs' folders: they, their contents and their parents stay.
    system: Vec<String>,
    /// Desktop, Documents and the like: the folders stay, their contents need not.
    known: Vec<String>,
}

impl Protected {
    fn new(system: impl IntoIterator<Item = PathBuf>, known: impl IntoIterator<Item = PathBuf>) -> Self {
        let lows = |list: &mut dyn Iterator<Item = PathBuf>| list.map(|p| low(&p)).filter(|p| !p.is_empty()).collect();
        Protected { system: lows(&mut system.into_iter()), known: lows(&mut known.into_iter()) }
    }

    pub fn of_this_pc() -> Self {
        let env = |name: &str| std::env::var_os(name).map(PathBuf::from);
        let system = ["SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "ProgramData"].iter().filter_map(|n| env(n));
        let known = [FOLDERID_Desktop, FOLDERID_Documents, FOLDERID_Downloads, FOLDERID_Pictures, FOLDERID_Music, FOLDERID_Videos]
            .iter()
            .filter_map(|id| unsafe {
                let p = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
                let s = p.to_string().ok();
                windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as _));
                s.map(PathBuf::from)
            })
            .chain(["USERPROFILE", "OneDrive", "OneDriveConsumer", "OneDriveCommercial"].iter().filter_map(|n| env(n)));
        Self::new(system, known)
    }

    /// Inside a place that belongs to Windows or to programs.
    pub fn off_limits(&self, path: &Path) -> bool {
        let p = low(path);
        if self.system.iter().any(|s| inside(&p, s)) {
            return true;
        }
        let parts: Vec<&str> = p.split('\\').collect();
        let Some(top) = parts.get(1) else { return false };
        top.starts_with('$')
            || matches!(*top, "system volume information" | "recovery" | "pagefile.sys" | "hiberfil.sys" | "swapfile.sys")
            || (*top == "users" && parts.get(3) == Some(&"appdata"))
    }

    /// May not be removed. `attributes` are the item's own.
    pub fn locked(&self, path: &Path, attributes: u32) -> bool {
        let p = low(path);
        let parts: Vec<&str> = p.split('\\').collect();
        attributes & SYSTEM != 0
            || parts.len() < 2
            || (parts[1] == "users" && parts.len() <= 3)
            || self.system.iter().chain(&self.known).any(|s| inside(s, &p))
            || self.off_limits(path)
    }
}

/// A folder the window may ask to have scanned, with links and short names resolved so that what is protected is
/// recognised.
pub fn folder(root: &str) -> Result<PathBuf, String> {
    const NETWORK: &str = "Ağ klasörleri taranamaz";
    const MISSING: &str = "Klasör bulunamadı";
    if (root.starts_with(r"\\") && !root.starts_with(r"\\?\")) || root.starts_with("//") {
        return Err(NETWORK.into());
    }
    if !Path::new(root).is_absolute() {
        return Err(MISSING.into());
    }
    let full = std::fs::canonicalize(root).map_err(|_| MISSING)?;
    let full = full.to_string_lossy();
    let full = full.strip_prefix(r"\\?\").unwrap_or(&full);
    if full.starts_with("UNC\\") || full.get(..3).is_some_and(|d| unsafe { GetDriveTypeW(&HSTRING::from(d)) } == 4) {
        return Err(NETWORK.into());
    }
    let full = PathBuf::from(full);
    if !full.is_dir() {
        return Err(MISSING.into());
    }
    Ok(full)
}

/// Lowers this thread's processor, disk and memory priority for as long as it runs.
pub fn background() {
    unsafe {
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_MODE_BACKGROUND_BEGIN);
    }
}

/// The room a file takes on this disk.
fn size_on_disk(path: &Path, meta: &std::fs::Metadata) -> u64 {
    let attributes = meta.file_attributes();
    if attributes & CLOUD_ONLY != 0 {
        return 0;
    }
    if attributes & SPARSE_OR_COMPRESSED != 0 {
        let mut high = 0u32;
        let low = unsafe { GetCompressedFileSizeW(&HSTRING::from(path.as_os_str()), Some(&mut high)) };
        if low != u32::MAX {
            return (high as u64) << 32 | low as u64;
        }
    }
    meta.len()
}

struct Node {
    name: Box<str>,
    parent: u32,
    bytes: u64,
    files: u64,
    gone: bool,
}

/// Folders only; 0 is the root, and a folder's number is higher than its parent's.
struct Tree {
    root: PathBuf,
    nodes: Vec<Node>,
}

impl Tree {
    fn alive(&self, mut id: u32) -> bool {
        loop {
            match self.nodes.get(id as usize) {
                Some(n) if !n.gone && id == 0 => return true,
                Some(n) if !n.gone => id = n.parent,
                _ => return false,
            }
        }
    }

    /// The numbers from the root down to `id`.
    fn chain(&self, mut id: u32) -> Vec<u32> {
        let mut out = vec![id];
        while id != 0 {
            id = self.nodes[id as usize].parent;
            out.push(id);
        }
        out.reverse();
        out
    }

    fn path(&self, id: u32) -> PathBuf {
        let mut path = self.root.clone();
        for i in self.chain(id).into_iter().skip(1) {
            path.push(&*self.nodes[i as usize].name);
        }
        path
    }

    /// The number of a folder that is still there.
    fn find(&self, path: &Path) -> Option<u32> {
        let mut id = 0;
        for name in path.strip_prefix(&self.root).ok()?.components() {
            id = *self.children(id).get(&*name.as_os_str().to_string_lossy())?;
        }
        Some(id)
    }

    fn children(&self, id: u32) -> HashMap<&str, u32> {
        self.nodes.iter().enumerate().skip(1).filter(|(_, n)| n.parent == id && !n.gone).map(|(i, n)| (&*n.name, i as u32)).collect()
    }

    fn change(&mut self, folder: u32, from: (u64, u64), to: (u64, u64)) {
        for i in self.chain(folder) {
            let n = &mut self.nodes[i as usize];
            n.bytes = (n.bytes + to.0).saturating_sub(from.0);
            n.files = (n.files + to.1).saturating_sub(from.1);
        }
    }

    fn drop_folder(&mut self, id: u32) {
        let n = &mut self.nodes[id as usize];
        n.gone = true;
        let (parent, was) = (n.parent, (n.bytes, n.files));
        self.change(parent, was, (0, 0));
    }

    /// Sets what the files right in `folder` take, as read from the disk after some went.
    fn set_files(&mut self, folder: u32, now: (u64, u64)) {
        let inside = self.children(folder).into_values().fold((0, 0), |s, i| (s.0 + self.nodes[i as usize].bytes, s.1 + self.nodes[i as usize].files));
        let n = &self.nodes[folder as usize];
        self.change(folder, (n.bytes.saturating_sub(inside.0), n.files.saturating_sub(inside.1)), now);
    }
}

/// Size and number of the files right in a folder.
fn files_in(dir: &Path) -> Option<(u64, u64)> {
    let files = std::fs::read_dir(dir).ok()?.flatten().filter(|e| e.file_type().is_ok_and(|k| !k.is_dir() && !k.is_symlink()));
    Some(files.filter_map(|e| Some(size_on_disk(&e.path(), &e.metadata().ok()?))).fold((0, 0), |s, b| (s.0 + b, s.1 + 1)))
}

#[derive(Default)]
struct Job {
    cancel: AtomicBool,
    files: AtomicU64,
    bytes: AtomicU64,
    skipped: AtomicU64,
}

/// None when cancelled, or when the root itself cannot be read.
fn walk(root: &Path, job: &Job) -> Option<Tree> {
    let mut nodes = vec![Node { name: root.to_string_lossy().into(), parent: 0, bytes: 0, files: 0, gone: false }];
    let mut stack = vec![(root.to_path_buf(), 0u32)];
    while let Some((dir, id)) = stack.pop() {
        if job.cancel.load(Relaxed) {
            return None;
        }
        let Ok(rd) = std::fs::read_dir(&dir) else {
            if id == 0 {
                return None;
            }
            job.skipped.fetch_add(1, Relaxed);
            continue;
        };
        let (mut own, mut files) = (0, 0);
        for e in rd.flatten() {
            let Ok(kind) = e.file_type() else { continue };
            if kind.is_symlink() {
                continue;
            }
            if kind.is_dir() {
                stack.push((e.path(), nodes.len() as u32));
                nodes.push(Node { name: e.file_name().to_string_lossy().into(), parent: id, bytes: 0, files: 0, gone: false });
            } else if let Ok(meta) = e.metadata() {
                own += size_on_disk(&e.path(), &meta);
                files += 1;
            }
        }
        let n = &mut nodes[id as usize];
        (n.bytes, n.files) = (own, files);
        job.files.fetch_add(files, Relaxed);
        job.bytes.fetch_add(own, Relaxed);
    }
    for i in (1..nodes.len()).rev() {
        let (bytes, files, parent) = (nodes[i].bytes, nodes[i].files, nodes[i].parent as usize);
        nodes[parent].bytes += bytes;
        nodes[parent].files += files;
    }
    Some(Tree { root: root.to_path_buf(), nodes })
}

struct Map {
    job: Option<Arc<Job>>,
    phase: &'static str,
    root: String,
    error: String,
    tree: Option<Tree>,
}

static MAP: Mutex<Map> = Mutex::new(Map { job: None, phase: "idle", root: String::new(), error: String::new(), tree: None });

fn map() -> MutexGuard<'static, Map> {
    MAP.lock().unwrap_or_else(|e| e.into_inner())
}

/// Stops what is running and frees what was found; the window was closed.
pub fn put_away() {
    disk_cancel();
    crate::disk_copies::copies_cancel();
}

#[derive(Serialize)]
pub struct Drive {
    root: String,
    label: String,
    total: u64,
    free: u64,
}

fn drives() -> Vec<Drive> {
    let mask = unsafe { GetLogicalDrives() };
    (0..26u8)
        .filter(|i| mask & (1 << i) != 0)
        .filter_map(|i| {
            let root = format!("{}:\\", (b'A' + i) as char);
            let wide = HSTRING::from(root.as_str());
            let (mut total, mut free) = (0u64, 0u64);
            unsafe {
                // Removable and fixed only.
                if !matches!(GetDriveTypeW(&wide), 2 | 3) {
                    return None;
                }
                GetDiskFreeSpaceExW(&wide, Some(&mut free), Some(&mut total), None).ok()?;
                let mut name = [0u16; 261];
                let _ = GetVolumeInformationW(&wide, Some(&mut name), None, None, None, None);
                let label = String::from_utf16_lossy(&name[..name.iter().position(|&c| c == 0).unwrap_or(0)]);
                (total > 0).then_some(Drive { root, label, total, free })
            }
        })
        .collect()
}

#[tauri::command]
pub async fn disk_drives() -> Vec<Drive> {
    tauri::async_runtime::spawn_blocking(drives).await.unwrap_or_default()
}

#[tauri::command(async)]
pub fn disk_scan(root: String) -> Result<(), String> {
    let root = folder(&root)?;
    let job = Arc::new(Job::default());
    {
        let mut m = map();
        if let Some(old) = m.job.replace(job.clone()) {
            old.cancel.store(true, Relaxed);
        }
        (m.phase, m.root, m.error, m.tree) = ("running", root.to_string_lossy().into_owned(), String::new(), None);
    }
    std::thread::spawn(move || {
        background();
        let tree = walk(&root, &job);
        let mut m = map();
        // A cancelled or replaced job leaves no trace.
        if job.cancel.load(Relaxed) || !m.job.as_ref().is_some_and(|j| Arc::ptr_eq(j, &job)) {
            return;
        }
        match tree {
            Some(t) => (m.phase, m.tree) = ("done", Some(t)),
            None => (m.phase, m.error) = ("failed", "Klasör okunamadı".into()),
        }
    });
    Ok(())
}

#[derive(Serialize)]
pub struct MapState {
    phase: &'static str,
    root: String,
    files: u64,
    bytes: u64,
    skipped: u64,
    error: String,
}

#[tauri::command]
pub fn disk_state() -> MapState {
    let m = map();
    let count = |f: fn(&Job) -> &AtomicU64| m.job.as_deref().map_or(0, |j| f(j).load(Relaxed));
    let top = m.tree.as_ref().map(|t| &t.nodes[0]);
    MapState {
        phase: m.phase,
        root: m.root.clone(),
        files: top.map_or_else(|| count(|j| &j.files), |n| n.files),
        bytes: top.map_or_else(|| count(|j| &j.bytes), |n| n.bytes),
        skipped: count(|j| &j.skipped),
        error: m.error.clone(),
    }
}

#[tauri::command]
pub fn disk_cancel() {
    let mut m = map();
    if let Some(job) = m.job.take() {
        job.cancel.store(true, Relaxed);
    }
    (m.phase, m.root, m.error, m.tree) = ("idle", String::new(), String::new(), None);
}

#[derive(Serialize)]
pub struct Crumb {
    id: u32,
    name: String,
}

#[derive(Serialize)]
pub struct Entry {
    folder: Option<u32>,
    name: String,
    bytes: u64,
    files: u64,
    locked: bool,
    rest: u32,
}

#[derive(Serialize)]
pub struct Level {
    id: u32,
    name: String,
    path: String,
    bytes: u64,
    files: u64,
    locked: bool,
    crumbs: Vec<Crumb>,
    entries: Vec<Entry>,
}

/// Biggest first; what does not fit is summed up in one last entry.
fn trim(mut entries: Vec<Entry>) -> Vec<Entry> {
    entries.sort_by(|a, b| b.bytes.cmp(&a.bytes).then_with(|| a.name.cmp(&b.name)));
    if entries.len() > SHOWN {
        let rest = entries.split_off(SHOWN - 1);
        entries.push(Entry {
            folder: None,
            name: String::new(),
            bytes: rest.iter().map(|e| e.bytes).sum(),
            files: rest.iter().map(|e| e.files).sum(),
            locked: false,
            rest: rest.len() as u32,
        });
    }
    entries
}

/// A folder of the finished scan, or why there is none.
fn found(m: &Map, id: u32) -> Result<&Tree, String> {
    m.tree.as_ref().filter(|t| t.alive(id)).ok_or_else(|| GONE.to_string())
}

#[tauri::command(async)]
pub fn disk_level(id: u32) -> Result<Level, String> {
    // The disk is read without holding up the other commands.
    let (path, folders, mut level) = {
        let m = map();
        let tree = found(&m, id)?;
        let node = &tree.nodes[id as usize];
        let crumbs = tree.chain(id).into_iter().map(|i| Crumb { id: i, name: tree.nodes[i as usize].name.to_string() }).collect();
        let folders: HashMap<String, (u32, u64, u64)> =
            tree.children(id).into_iter().map(|(name, i)| (name.to_string(), (i, tree.nodes[i as usize].bytes, tree.nodes[i as usize].files))).collect();
        let path = tree.path(id);
        let level = Level {
            id,
            name: node.name.to_string(),
            path: path.to_string_lossy().into_owned(),
            bytes: node.bytes,
            files: node.files,
            locked: false,
            crumbs,
            entries: Vec::new(),
        };
        (path, folders, level)
    };
    let protected = Protected::of_this_pc();
    level.locked = protected.locked(&path, std::fs::metadata(&path).map_or(0, |m| m.file_attributes()));
    let mut entries = Vec::new();
    for e in std::fs::read_dir(&path).map_err(|_| "Klasör okunamadı")?.flatten() {
        let (Ok(kind), Ok(meta)) = (e.file_type(), e.metadata()) else { continue };
        if kind.is_symlink() {
            continue;
        }
        let name = e.file_name().to_string_lossy().into_owned();
        let (folder, bytes, files) = if kind.is_dir() {
            let Some(&(i, bytes, files)) = folders.get(&name) else { continue };
            (Some(i), bytes, files)
        } else {
            (None, size_on_disk(&e.path(), &meta), 1)
        };
        let locked = protected.locked(&e.path(), meta.file_attributes());
        entries.push(Entry { folder, name, bytes, files, locked, rest: 0 });
    }
    level.entries = trim(entries);
    Ok(level)
}

/// One path component, so a name cannot lead out of the listed folder.
fn plain_name(name: &str) -> bool {
    !name.is_empty() && name != "." && name != ".." && !name.contains(['\\', '/', ':', '\0'])
}

struct Pick {
    name: String,
    child: Option<u32>,
    bytes: u64,
}

#[tauri::command(async)]
pub fn disk_recycle(id: u32, names: Vec<String>) -> Result<Removed, String> {
    let (job, dir, folders) = {
        let m = map();
        let tree = found(&m, id)?;
        let folders: HashMap<String, (u32, u64)> = tree.children(id).into_iter().map(|(name, i)| (name.to_string(), (i, tree.nodes[i as usize].bytes))).collect();
        (m.job.clone(), tree.path(id), folders)
    };
    let protected = Protected::of_this_pc();
    let mut removed = Removed::default();
    let (mut picks, mut paths) = (Vec::new(), Vec::new());
    let mut names = names;
    names.sort();
    names.dedup();
    for name in names {
        if !plain_name(&name) {
            removed.fail(name, PROTECTED);
            continue;
        }
        let path = dir.join(&name);
        let Ok(meta) = path.symlink_metadata() else {
            removed.fail(name, GONE);
            continue;
        };
        if meta.file_type().is_symlink() || protected.locked(&path, meta.file_attributes()) {
            removed.fail(name, PROTECTED);
            continue;
        }
        let (child, bytes) = if !meta.is_dir() {
            (None, size_on_disk(&path, &meta))
        } else if let Some(&(i, bytes)) = folders.get(&name) {
            (Some(i), bytes)
        } else {
            // Made after the scan, so it is in none of the sizes.
            (Some(0), walk(&path, &Job::default()).map_or(0, |t| t.nodes[0].bytes))
        };
        picks.push(Pick { name, child, bytes });
        paths.push(path);
    }
    let done = recycle::recycle(paths);
    let left = files_in(&dir);
    let mut m = map();
    // A newer scan has its own sizes.
    let same = matches!((&m.job, &job), (Some(a), Some(b)) if Arc::ptr_eq(a, b));
    for (pick, result) in picks.into_iter().zip(done) {
        match result {
            Ok(()) => {
                removed.count += 1;
                removed.bytes += pick.bytes;
                // A folder made after the scan (0) is in none of the sizes.
                if let (true, Some(child), Some(tree)) = (same, pick.child.filter(|c| *c != 0), m.tree.as_mut()) {
                    tree.drop_folder(child);
                }
            }
            Err(reason) => removed.fail(pick.name, reason),
        }
    }
    if let (true, Some(now), Some(tree)) = (same, left, m.tree.as_mut()) {
        tree.set_files(id, now);
    }
    Ok(removed)
}

/// Files went from these folders by another way than the map, whose sizes must follow.
pub fn read_again(folders: impl IntoIterator<Item = PathBuf>) {
    if map().tree.is_none() {
        return;
    }
    let read: Vec<_> = folders.into_iter().filter_map(|f| files_in(&f).map(|now| (f, now))).collect();
    if let Some(tree) = map().tree.as_mut() {
        for (folder, now) in read {
            if let Some(id) = tree.find(&folder) {
                tree.set_files(id, now);
            }
        }
    }
}

#[tauri::command(async)]
pub fn disk_reveal(id: u32, name: String) -> Result<(), String> {
    if !plain_name(&name) {
        return Err(GONE.into());
    }
    let path = found(&map(), id)?.path(id).join(name);
    crate::file_search::file_open(path.to_string_lossy().into_owned(), true).map_err(|_| GONE.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pc() -> Protected {
        Protected::new(
            ["C:\\Windows", "C:\\Program Files", "C:\\ProgramData"].map(PathBuf::from),
            ["C:\\Users\\a\\Documents", "D:\\Bulut\\OneDrive"].map(PathBuf::from),
        )
    }

    #[test]
    fn windows_programs_and_the_known_folders_are_locked() {
        let p = pc();
        for path in [
            "C:\\", "D:\\", "c:\\WINDOWS", "C:\\Windows\\System32\\a.dll", "C:\\Program Files\\x", "C:\\$Recycle.Bin\\x", "E:\\System Volume Information",
            "C:\\Recovery", "C:\\pagefile.sys", "C:\\Users", "C:\\Users\\a", "C:\\Users\\b", "C:\\Users\\a\\AppData", "C:\\Users\\a\\AppData\\Local\\x",
            "C:\\Users\\a\\Documents", "D:\\Bulut", "D:\\Bulut\\OneDrive",
        ] {
            assert!(p.locked(Path::new(path), 0), "{path}");
        }
        for path in ["C:\\Oyunlar", "C:\\Windows.old", "C:\\Users\\a\\Documents\\x", "C:\\Users\\a\\Videolar eski", "D:\\Bulut\\OneDrive\\x", "D:\\pagefile.sys.bak"] {
            assert!(!p.locked(Path::new(path), 0), "{path}");
        }
        assert!(p.locked(Path::new("D:\\x"), SYSTEM));
        // Walked for copies although they cannot be removed themselves.
        assert!(!p.off_limits(Path::new("C:\\Users\\a")));
        assert!(!p.off_limits(Path::new("C:\\Users\\a\\Documents")));
        assert!(p.off_limits(Path::new("\\\\?\\C:\\Users\\a\\AppData")));
    }

    #[test]
    fn only_single_names_are_taken() {
        assert!(plain_name("a b.txt") && plain_name("..a"));
        for bad in ["", ".", "..", "a\\b", "a/b", "C:", "a\0b"] {
            assert!(!plain_name(bad), "{bad:?}");
        }
    }

    #[test]
    fn sums_folders_and_takes_removed_ones_out() {
        let root = std::env::temp_dir().join(format!("portik-map-{}", std::process::id()));
        std::fs::create_dir_all(root.join("a").join("b")).unwrap();
        std::fs::write(root.join("one"), [0; 10]).unwrap();
        std::fs::write(root.join("a").join("two"), [0; 20]).unwrap();
        std::fs::write(root.join("a").join("b").join("three"), [0; 30]).unwrap();
        let job = Job::default();
        let mut tree = walk(&root, &job).unwrap();
        assert_eq!((tree.nodes[0].bytes, tree.nodes[0].files), (60, 3));
        assert_eq!(job.bytes.load(Relaxed), 60);
        let a = tree.children(0)["a"];
        let b = tree.children(a)["b"];
        assert_eq!((tree.nodes[a as usize].bytes, tree.path(b)), (50, root.join("a").join("b")));
        assert_eq!((tree.find(&root), tree.find(&root.join("a").join("b")), tree.find(&root.join("x"))), (Some(0), Some(b), None));
        // One file went and one that the scan never saw is there.
        std::fs::remove_file(root.join("a").join("two")).unwrap();
        std::fs::write(root.join("a").join("new"), [0; 5]).unwrap();
        tree.set_files(a, files_in(&root.join("a")).unwrap());
        assert_eq!((tree.nodes[0].bytes, tree.nodes[a as usize].bytes, tree.nodes[a as usize].files), (45, 35, 2));
        tree.drop_folder(a);
        assert_eq!((tree.nodes[0].bytes, tree.nodes[0].files), (10, 1));
        assert!(tree.children(0).is_empty() && !tree.alive(a) && !tree.alive(b) && tree.alive(0));
        job.cancel.store(true, Relaxed);
        assert!(walk(&root, &job).is_none());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn what_does_not_fit_is_one_entry() {
        let entries = (0..250).map(|i| Entry { folder: None, name: i.to_string(), bytes: i, files: 1, locked: false, rest: 0 }).collect();
        let out = trim(entries);
        assert_eq!((out.len(), out[0].bytes), (SHOWN, 249));
        assert_eq!((out[SHOWN - 1].rest, out[SHOWN - 1].files), (51, 51));
    }

    #[test]
    fn network_and_relative_folders_are_refused() {
        assert_eq!(folder("\\\\server\\share").unwrap_err(), "Ağ klasörleri taranamaz");
        assert!(folder("abc").is_err());
    }
}
