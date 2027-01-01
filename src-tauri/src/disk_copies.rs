//! Files with the same content. Sizes are compared first, then both ends, then the whole file; a copy is only ever
//! moved to the Recycle Bin, and one of each group always stays.

use crate::disk_map::{background, folder, Protected, CLOUD_ONLY};
use crate::recycle::{self, Removed, GONE, PROTECTED};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::os::windows::io::AsRawHandle;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::Relaxed};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};
use windows::Win32::Foundation::HANDLE;
use windows::Win32::Security::Cryptography::{BCryptCreateHash, BCryptDestroyHash, BCryptFinishHash, BCryptHashData, BCRYPT_HASH_HANDLE, BCRYPT_SHA256_ALG_HANDLE};
use windows::Win32::Storage::FileSystem::{GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_FLAG_OPEN_NO_RECALL};

const END: u64 = 64 * 1024;
const PIECE: usize = 1 << 20;
const GROUPS_SHOWN: usize = 300;

#[derive(Default)]
struct Job {
    cancel: AtomicBool,
    comparing: AtomicBool,
    files: AtomicU64,
    done: AtomicU64,
    total: AtomicU64,
}

#[derive(Clone)]
struct Copy {
    id: u32,
    path: PathBuf,
    size: u64,
    modified: SystemTime,
}

impl Copy {
    fn unchanged(&self) -> bool {
        self.path.symlink_metadata().is_ok_and(|m| m.is_file() && m.len() == self.size && m.modified().ok() == Some(self.modified))
    }

    fn name(&self) -> String {
        self.path.file_name().unwrap_or_default().to_string_lossy().into_owned()
    }
}

struct Group {
    id: u32,
    bytes: u64,
    files: Vec<Copy>,
}

impl Group {
    fn waste(&self) -> u64 {
        (self.files.len() as u64 - 1) * self.bytes
    }
}

struct Sha(BCRYPT_HASH_HANDLE);

impl Sha {
    fn new() -> Option<Self> {
        let mut h = BCRYPT_HASH_HANDLE::default();
        unsafe { BCryptCreateHash(BCRYPT_SHA256_ALG_HANDLE, &mut h, None, None, 0) }.is_ok().then_some(Sha(h))
    }

    fn add(&mut self, data: &[u8]) -> Option<()> {
        unsafe { BCryptHashData(self.0, data, 0) }.is_ok().then_some(())
    }

    fn finish(self) -> Option<[u8; 32]> {
        let mut out = [0; 32];
        unsafe { BCryptFinishHash(self.0, &mut out, 0) }.is_ok().then_some(out)
    }
}

impl Drop for Sha {
    fn drop(&mut self) {
        unsafe {
            let _ = BCryptDestroyHash(self.0);
        }
    }
}

/// Every file of at least `min` bytes under `root` that is wholly on this disk. None when cancelled.
fn list(root: &Path, min: u64, off_limits: &dyn Fn(&Path) -> bool, job: &Job) -> Option<Vec<Copy>> {
    let mut out = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        if job.cancel.load(Relaxed) {
            return None;
        }
        let Ok(rd) = std::fs::read_dir(&dir) else { continue };
        for e in rd.flatten() {
            let Ok(kind) = e.file_type() else { continue };
            if kind.is_symlink() {
                continue;
            }
            if kind.is_dir() {
                let name = e.file_name().to_string_lossy().to_lowercase();
                if !name.starts_with('.') && !name.starts_with('$') && name != "node_modules" && !off_limits(&e.path()) {
                    stack.push(e.path());
                }
                continue;
            }
            let Ok(meta) = e.metadata() else { continue };
            // 0x4: a system file.
            if meta.len() < min || meta.file_attributes() & (CLOUD_ONLY | 0x4) != 0 || off_limits(&e.path()) {
                continue;
            }
            let Ok(modified) = meta.modified() else { continue };
            out.push(Copy { id: 0, path: e.path(), size: meta.len(), modified });
            job.files.fetch_add(1, Relaxed);
        }
    }
    Some(out)
}

/// Opens for reading, sharing with whoever else has the file (Rust's default). Not a file that has meanwhile become
/// cloud only; the flag keeps opening itself from fetching it.
fn open(path: &Path) -> Option<File> {
    let local = |m: std::fs::Metadata| m.file_attributes() & CLOUD_ONLY == 0;
    if !local(path.symlink_metadata().ok()?) {
        return None;
    }
    let file = File::options().read(true).custom_flags(FILE_FLAG_OPEN_NO_RECALL.0).open(path).ok()?;
    local(file.metadata().ok()?).then_some(file)
}

/// The same for two names of one file.
fn identity(file: &File) -> Option<(u32, u64)> {
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    unsafe { GetFileInformationByHandle(HANDLE(file.as_raw_handle()), &mut info) }.ok()?;
    Some((info.dwVolumeSerialNumber, (info.nFileIndexHigh as u64) << 32 | info.nFileIndexLow as u64))
}

fn ends(file: &mut File, size: u64, buf: &mut [u8]) -> Option<[u8; 32]> {
    let mut sha = Sha::new()?;
    let len = size.min(END) as usize;
    for at in [0, size - len as u64] {
        file.seek(SeekFrom::Start(at)).ok()?;
        file.read_exact(&mut buf[..len]).ok()?;
        sha.add(&buf[..len])?;
    }
    sha.finish()
}

/// The hash of the whole file; None when it cannot be read, has changed, or the job was cancelled.
fn whole(copy: &Copy, buf: &mut [u8], job: &Job) -> Option<[u8; 32]> {
    let mut read = 0u64;
    let hash = content(copy, buf, job, &mut read);
    job.done.fetch_add(copy.size.saturating_sub(read), Relaxed);
    hash.filter(|_| read == copy.size && copy.unchanged())
}

fn content(copy: &Copy, buf: &mut [u8], job: &Job, read: &mut u64) -> Option<[u8; 32]> {
    let mut file = open(&copy.path)?;
    let mut sha = Sha::new()?;
    loop {
        if job.cancel.load(Relaxed) {
            return None;
        }
        match file.read(buf) {
            Ok(0) => return sha.finish(),
            Ok(n) => {
                // A file that grows while it is read must not move the progress past its end.
                job.done.fetch_add((n as u64).min(copy.size.saturating_sub(*read)), Relaxed);
                *read += n as u64;
                sha.add(&buf[..n])?;
            }
            Err(_) => return None,
        }
    }
}

/// The groups of equal files, the most wasteful first. None when cancelled.
fn find(root: &Path, min: u64, off_limits: &dyn Fn(&Path) -> bool, job: &Job) -> Option<Vec<Group>> {
    let mut sizes: BTreeMap<u64, Vec<Copy>> = BTreeMap::new();
    for copy in list(root, min, off_limits, job)? {
        sizes.entry(copy.size).or_default().push(copy);
    }
    sizes.retain(|_, v| v.len() > 1);
    job.total.store(sizes.iter().map(|(size, v)| size * v.len() as u64).sum(), Relaxed);
    job.comparing.store(true, Relaxed);
    let mut buf = vec![0; PIECE];
    let mut groups = Vec::new();
    // The biggest first: they are what matters most.
    for (size, files) in sizes.into_iter().rev() {
        let mut seen = HashSet::new();
        let mut alike: HashMap<[u8; 32], Vec<Copy>> = HashMap::new();
        for copy in files {
            if job.cancel.load(Relaxed) {
                return None;
            }
            let hash = open(&copy.path).and_then(|mut f| identity(&f).filter(|id| seen.insert(*id)).and_then(|_| ends(&mut f, size, &mut buf)));
            match hash {
                Some(h) => alike.entry(h).or_default().push(copy),
                None => _ = job.done.fetch_add(size, Relaxed),
            }
        }
        for files in alike.into_values() {
            if files.len() < 2 {
                job.done.fetch_add(size, Relaxed);
                continue;
            }
            let mut equal: HashMap<[u8; 32], Vec<Copy>> = HashMap::new();
            for copy in files {
                if job.cancel.load(Relaxed) {
                    return None;
                }
                if let Some(h) = whole(&copy, &mut buf, job) {
                    equal.entry(h).or_default().push(copy);
                }
            }
            groups.extend(equal.into_values().filter(|v| v.len() > 1).map(|files| Group { id: 0, bytes: size, files }));
        }
    }
    if job.cancel.load(Relaxed) {
        return None;
    }
    for g in &mut groups {
        g.files.sort_by(|a, b| a.modified.cmp(&b.modified).then_with(|| a.path.cmp(&b.path)));
        g.files.iter_mut().zip(0..).for_each(|(f, i)| f.id = i);
    }
    groups.sort_by(|a, b| b.waste().cmp(&a.waste()).then_with(|| a.files[0].path.cmp(&b.files[0].path)));
    groups.iter_mut().zip(0..).for_each(|(g, i)| g.id = i);
    Some(groups)
}

struct Copies {
    job: Option<Arc<Job>>,
    phase: &'static str,
    root: String,
    error: String,
    groups: Vec<Group>,
}

static COPIES: Mutex<Copies> = Mutex::new(Copies { job: None, phase: "idle", root: String::new(), error: String::new(), groups: Vec::new() });
/// One removal at a time, so two cannot each keep the copy the other removes.
static REMOVING: Mutex<()> = Mutex::new(());

fn copies() -> MutexGuard<'static, Copies> {
    COPIES.lock().unwrap_or_else(|e| e.into_inner())
}

#[tauri::command(async)]
pub fn copies_scan(root: Option<String>, min_mb: u32) -> Result<(), String> {
    let root = root.or_else(|| std::env::var("USERPROFILE").ok()).ok_or("Klasör bulunamadı")?;
    let root = folder(&root)?;
    let job = Arc::new(Job::default());
    {
        let mut c = copies();
        if let Some(old) = c.job.replace(job.clone()) {
            old.cancel.store(true, Relaxed);
        }
        (c.phase, c.root, c.error, c.groups) = ("listing", root.to_string_lossy().into_owned(), String::new(), Vec::new());
    }
    std::thread::spawn(move || {
        background();
        let protected = Protected::of_this_pc();
        let groups = std::fs::read_dir(&root).is_ok().then(|| find(&root, min_mb.max(1) as u64 * (1 << 20), &|p| protected.off_limits(p), &job));
        let mut c = copies();
        if job.cancel.load(Relaxed) || !c.job.as_ref().is_some_and(|j| Arc::ptr_eq(j, &job)) {
            return;
        }
        match groups {
            Some(Some(g)) => (c.phase, c.groups) = ("done", g),
            _ => (c.phase, c.error) = ("failed", "Klasör okunamadı".into()),
        }
    });
    Ok(())
}

#[derive(Serialize)]
pub struct CopiesState {
    phase: &'static str,
    root: String,
    files: u64,
    done: u64,
    total: u64,
    error: String,
}

#[tauri::command]
pub fn copies_state() -> CopiesState {
    let c = copies();
    let job = c.job.as_deref();
    CopiesState {
        phase: if c.phase == "listing" && job.is_some_and(|j| j.comparing.load(Relaxed)) { "comparing" } else { c.phase },
        root: c.root.clone(),
        files: job.map_or(0, |j| j.files.load(Relaxed)),
        done: job.map_or(0, |j| j.done.load(Relaxed)),
        total: job.map_or(0, |j| j.total.load(Relaxed)),
        error: c.error.clone(),
    }
}

#[tauri::command]
pub fn copies_cancel() {
    let mut c = copies();
    if let Some(job) = c.job.take() {
        job.cancel.store(true, Relaxed);
    }
    (c.phase, c.root, c.error, c.groups) = ("idle", String::new(), String::new(), Vec::new());
}

#[derive(Serialize)]
pub struct ListedFile {
    id: u32,
    name: String,
    folder: String,
    modified: u64,
}

#[derive(Serialize)]
pub struct ListedGroup {
    id: u32,
    bytes: u64,
    files: Vec<ListedFile>,
}

#[derive(Serialize)]
pub struct Listed {
    groups: Vec<ListedGroup>,
    waste: u64,
    more: u32,
}

#[tauri::command(async)]
pub fn copies_list() -> Listed {
    let c = copies();
    let groups = c
        .groups
        .iter()
        .take(GROUPS_SHOWN)
        .map(|g| ListedGroup {
            id: g.id,
            bytes: g.bytes,
            files: g
                .files
                .iter()
                .map(|f| ListedFile {
                    id: f.id,
                    name: f.name(),
                    folder: f.path.parent().map_or_else(String::new, |p| p.to_string_lossy().into_owned()),
                    modified: f.modified.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64),
                })
                .collect(),
        })
        .collect();
    Listed { groups, waste: c.groups.iter().map(Group::waste).sum(), more: c.groups.len().saturating_sub(GROUPS_SHOWN) as u32 }
}

/// The picked files, refusing the lot unless every group touched keeps an unpicked file that is still as it was.
fn picked(groups: &[Group], picks: &[(u32, u32)]) -> Result<Vec<(u32, Copy)>, String> {
    let picks: BTreeSet<(u32, u32)> = picks.iter().copied().collect();
    let mut out = Vec::new();
    let mut checked = HashSet::new();
    for &(group, file) in &picks {
        let g = groups.iter().find(|g| g.id == group).ok_or(GONE)?;
        let f = g.files.iter().find(|f| f.id == file).ok_or(GONE)?;
        if checked.insert(group) && !g.files.iter().any(|f| !picks.contains(&(group, f.id)) && f.unchanged()) {
            return Err("Her gruptan en az bir kopya kalmalı".into());
        }
        out.push((group, f.clone()));
    }
    Ok(out)
}

/// Removed files leave their group, and a group of one is no group.
fn forget(groups: &mut Vec<Group>, gone: &[(u32, u32)]) {
    for g in groups.iter_mut() {
        g.files.retain(|f| !gone.contains(&(g.id, f.id)));
    }
    groups.retain(|g| g.files.len() > 1);
}

#[tauri::command(async)]
pub fn copies_recycle(picks: Vec<(u32, u32)>) -> Result<Removed, String> {
    let _one = REMOVING.lock().unwrap_or_else(|e| e.into_inner());
    let (job, chosen) = {
        let c = copies();
        (c.job.clone(), picked(&c.groups, &picks)?)
    };
    let protected = Protected::of_this_pc();
    let mut removed = Removed::default();
    let mut going = Vec::new();
    for (group, f) in chosen {
        if !f.unchanged() {
            removed.fail(f.name(), GONE);
        } else if protected.locked(&f.path, f.path.symlink_metadata().map_or(0, |m| m.file_attributes())) {
            removed.fail(f.name(), PROTECTED);
        } else {
            going.push((group, f));
        }
    }
    let done = recycle::recycle(going.iter().map(|(_, f)| f.path.clone()).collect());
    let (mut gone, mut folders) = (Vec::new(), BTreeSet::new());
    for ((group, f), result) in going.into_iter().zip(done) {
        match result {
            Ok(()) => {
                removed.count += 1;
                removed.bytes += f.size;
                gone.push((group, f.id));
                folders.extend(f.path.parent().map(Path::to_path_buf));
            }
            Err(reason) => removed.fail(f.name(), reason),
        }
    }
    let mut c = copies();
    if matches!((&c.job, &job), (Some(a), Some(b)) if Arc::ptr_eq(a, b)) {
        forget(&mut c.groups, &gone);
    }
    drop(c);
    crate::disk_map::read_again(folders);
    Ok(removed)
}

#[tauri::command(async)]
pub fn copies_reveal(group: u32, file: u32) -> Result<(), String> {
    let path = copies().groups.iter().find(|g| g.id == group).and_then(|g| g.files.iter().find(|f| f.id == file)).map(|f| f.path.clone()).ok_or(GONE)?;
    crate::file_search::file_open(path.to_string_lossy().into_owned(), true).map_err(|_| GONE.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("portik-copies-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("node_modules")).unwrap();
        dir
    }

    #[test]
    fn groups_equal_content_only_and_always_keeps_one() {
        let dir = temp("group");
        let mut data = vec![7u8; 300_000];
        std::fs::write(dir.join("a"), &data).unwrap();
        std::fs::write(dir.join("b"), &data).unwrap();
        std::fs::write(dir.join("node_modules").join("c"), &data).unwrap();
        std::fs::hard_link(dir.join("a"), dir.join("a-again")).unwrap();
        // Same size and same ends, another middle.
        data[150_000] = 8;
        std::fs::write(dir.join("d"), &data).unwrap();
        let job = Job::default();
        let mut groups = find(&dir, 1, &|_| false, &job).unwrap();
        assert_eq!(groups.len(), 1);
        let mut names: Vec<String> = groups[0].files.iter().map(Copy::name).collect();
        names.sort();
        assert!(names == ["a", "b"] || names == ["a-again", "b"], "{names:?}");
        assert_eq!(job.done.load(Relaxed), job.total.load(Relaxed));

        assert!(picked(&groups, &[(0, 0), (0, 1)]).is_err());
        assert!(picked(&groups, &[(0, 9)]).is_err());
        assert_eq!(picked(&groups, &[(0, 1), (0, 1)]).unwrap().len(), 1);
        // The one that would stay has changed: nothing goes.
        std::fs::write(&groups[0].files[0].path, b"changed").unwrap();
        assert!(picked(&groups, &[(0, 1)]).is_err());
        forget(&mut groups, &[(0, 1)]);
        assert!(groups.is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_cancelled_search_returns_nothing() {
        let dir = temp("cancel");
        std::fs::write(dir.join("a"), [1; 10]).unwrap();
        let job = Job::default();
        job.cancel.store(true, Relaxed);
        assert!(find(&dir, 1, &|_| false, &job).is_none());
        let _ = std::fs::remove_dir_all(dir);
    }
}
