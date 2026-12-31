//! Moves to the Recycle Bin and never erases. The shell deletes for good what does not fit in the bin, and older items
//! to make room, without telling its sink; so the room is worked out first. The sink stops it where there is no bin at
//! all, and Windows' own question is the last guard.

use std::cell::Cell;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use windows::core::{implement, Ref, HRESULT, HSTRING, PCWSTR};
use windows::Win32::Foundation::E_ABORT;
use windows::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetDriveTypeW, GetVolumeNameForVolumeMountPointW, GetVolumePathNameW};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE};
use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
use windows::Win32::UI::Shell::{
    FileOperation, IFileOperation, IFileOperationProgressSink, IFileOperationProgressSink_Impl, IShellItem, SHCreateItemFromParsingName, FOFX_ADDUNDORECORD,
    SHQueryRecycleBinW, FOFX_RECYCLEONDELETE, FOF_NO_UI, FOF_WANTNUKEWARNING, SHQUERYRBINFO, TSF_DELETE_RECYCLE_IF_POSSIBLE,
};

pub const NO_BIN: &str = "Geri dönüşüm kutusuna sığmıyor ya da bu diskte kutu yok";
pub const FULL: &str = "Geri dönüşüm kutusunda yer kalmadı, önce kutuyu boşalt";
pub const BUSY: &str = "Dosya kullanımda ya da izin yok";
pub const GONE: &str = "Artık yerinde değil";
pub const PROTECTED: &str = "Korunan klasör";

#[derive(serde::Serialize, Default)]
pub struct Removed {
    pub count: u32,
    pub bytes: u64,
    pub failed: Vec<Failed>,
}

#[derive(serde::Serialize)]
pub struct Failed {
    pub name: String,
    pub reason: &'static str,
}

impl Removed {
    pub fn fail(&mut self, name: String, reason: &'static str) {
        self.failed.push(Failed { name, reason });
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Seen {
    Nothing,
    Binned,
    NoBin,
    Failed,
}

#[implement(IFileOperationProgressSink)]
struct Sink(Rc<Cell<Seen>>);

#[allow(non_snake_case)]
impl IFileOperationProgressSink_Impl for Sink_Impl {
    fn StartOperations(&self) -> windows::core::Result<()> {
        Ok(())
    }
    fn FinishOperations(&self, _: HRESULT) -> windows::core::Result<()> {
        Ok(())
    }
    fn PreRenameItem(&self, _: u32, _: Ref<'_, IShellItem>, _: &PCWSTR) -> windows::core::Result<()> {
        Ok(())
    }
    fn PostRenameItem(&self, _: u32, _: Ref<'_, IShellItem>, _: &PCWSTR, _: HRESULT, _: Ref<'_, IShellItem>) -> windows::core::Result<()> {
        Ok(())
    }
    fn PreMoveItem(&self, _: u32, _: Ref<'_, IShellItem>, _: Ref<'_, IShellItem>, _: &PCWSTR) -> windows::core::Result<()> {
        Ok(())
    }
    fn PostMoveItem(&self, _: u32, _: Ref<'_, IShellItem>, _: Ref<'_, IShellItem>, _: &PCWSTR, _: HRESULT, _: Ref<'_, IShellItem>) -> windows::core::Result<()> {
        Ok(())
    }
    fn PreCopyItem(&self, _: u32, _: Ref<'_, IShellItem>, _: Ref<'_, IShellItem>, _: &PCWSTR) -> windows::core::Result<()> {
        Ok(())
    }
    fn PostCopyItem(&self, _: u32, _: Ref<'_, IShellItem>, _: Ref<'_, IShellItem>, _: &PCWSTR, _: HRESULT, _: Ref<'_, IShellItem>) -> windows::core::Result<()> {
        Ok(())
    }
    fn PreDeleteItem(&self, flags: u32, _: Ref<'_, IShellItem>) -> windows::core::Result<()> {
        if flags & TSF_DELETE_RECYCLE_IF_POSSIBLE.0 as u32 == 0 {
            self.0.set(Seen::NoBin);
            return Err(E_ABORT.into());
        }
        Ok(())
    }
    fn PostDeleteItem(&self, _: u32, _: Ref<'_, IShellItem>, result: HRESULT, created: Ref<'_, IShellItem>) -> windows::core::Result<()> {
        if self.0.get() != Seen::NoBin {
            self.0.set(match (result.is_ok(), created.is_some()) {
                (true, true) => Seen::Binned,
                (true, false) => Seen::NoBin,
                _ => Seen::Failed,
            });
        }
        Ok(())
    }
    fn PreNewItem(&self, _: u32, _: Ref<'_, IShellItem>, _: &PCWSTR) -> windows::core::Result<()> {
        Ok(())
    }
    fn PostNewItem(&self, _: u32, _: Ref<'_, IShellItem>, _: &PCWSTR, _: &PCWSTR, _: u32, _: HRESULT, _: Ref<'_, IShellItem>) -> windows::core::Result<()> {
        Ok(())
    }
    fn UpdateProgress(&self, _: u32, _: u32) -> windows::core::Result<()> {
        Ok(())
    }
    fn ResetTimer(&self) -> windows::core::Result<()> {
        Ok(())
    }
    fn PauseTimer(&self) -> windows::core::Result<()> {
        Ok(())
    }
    fn ResumeTimer(&self) -> windows::core::Result<()> {
        Ok(())
    }
}

/// The shell drops a trailing dot or space from a name, and would then act on a different file.
fn parses_as_written(path: &Path) -> bool {
    path.is_absolute() && !path.components().any(|c| matches!(c, std::path::Component::Normal(n) if n.to_string_lossy().ends_with(['.', ' '])))
}

const MB: u64 = 1 << 20;

/// The most the bin of a volume holds: what is set in its properties, else less than what Windows starts with.
unsafe fn capacity(root: &HSTRING) -> Option<u64> {
    let mut name = [0u16; 64];
    GetVolumeNameForVolumeMountPointW(root, &mut name).ok()?;
    let name = String::from_utf16_lossy(&name);
    let guid = &name[name.find('{')?..=name.find('}')?];
    let key = HSTRING::from(format!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\BitBucket\\Volume\\{guid}"));
    let (mut value, mut len) = (0u32, 4u32);
    if RegGetValueW(HKEY_CURRENT_USER, &key, windows::core::w!("MaxCapacity"), RRF_RT_REG_DWORD, None, Some(&mut value as *mut u32 as *mut _), Some(&mut len)).is_ok() {
        return Some(value as u64 * MB);
    }
    let mut total = 0;
    GetDiskFreeSpaceExW(root, None, Some(&mut total), None).ok()?;
    Some(total / 25)
}

/// Whether the bin takes an item of this size without erasing it or an older one.
fn fits(bytes: u64, capacity: u64, used: u64) -> Result<(), &'static str> {
    if bytes >= capacity {
        Err(NO_BIN)
    } else if bytes >= capacity.saturating_sub(used) {
        Err(FULL)
    } else {
        Ok(())
    }
}

/// USB sticks and cards have no bin.
unsafe fn room_for(path: &Path) -> Result<(), &'static str> {
    let mut root = [0u16; 261];
    GetVolumePathNameW(&HSTRING::from(path.as_os_str()), &mut root).map_err(|_| BUSY)?;
    let root = HSTRING::from_wide(&root[..root.iter().position(|&c| c == 0).unwrap_or(0)]);
    if GetDriveTypeW(&root) != 3 {
        return Err(NO_BIN);
    }
    let mut bin = SHQUERYRBINFO { cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32, ..Default::default() };
    let used = match SHQueryRecycleBinW(&root, &mut bin) {
        Ok(()) => bin.i64Size.max(0) as u64,
        // A drive on which nothing was ever removed has no bin yet; otherwise the room is not known.
        Err(_) if !Path::new(&root.to_os_string()).join("$Recycle.Bin").exists() => 0,
        Err(_) => return Err(BUSY),
    };
    fits(length(path)?, capacity(&root).ok_or(NO_BIN)?, used)
}

/// The full length of a file, or of all files in a folder as it is now. A folder that can't be read whole is not
/// moved, its size being unknown.
fn length(path: &Path) -> Result<u64, &'static str> {
    let meta = path.symlink_metadata().map_err(|_| GONE)?;
    if !meta.is_dir() {
        return Ok(meta.len());
    }
    let (mut sum, mut stack) = (0, vec![path.to_path_buf()]);
    while let Some(dir) = stack.pop() {
        for e in std::fs::read_dir(dir).map_err(|_| BUSY)?.flatten() {
            let (Ok(kind), Ok(meta)) = (e.file_type(), e.metadata()) else { return Err(BUSY) };
            if kind.is_symlink() {
                continue;
            }
            if kind.is_dir() {
                stack.push(e.path());
            } else {
                sum += meta.len();
            }
        }
    }
    Ok(sum)
}

unsafe fn one(path: &Path) -> Result<(), &'static str> {
    if path.symlink_metadata().is_err() {
        return Err(GONE);
    }
    if !parses_as_written(path) {
        return Err(BUSY);
    }
    room_for(path)?;
    let seen = Rc::new(Cell::new(Seen::Nothing));
    // What happened is told by the sink; an error here only means it was not Binned.
    let _ = (|| -> windows::core::Result<()> {
        let op: IFileOperation = CoCreateInstance(&FileOperation, None, CLSCTX_ALL)?;
        op.SetOperationFlags(FOF_NO_UI | FOF_WANTNUKEWARNING | FOFX_RECYCLEONDELETE | FOFX_ADDUNDORECORD)?;
        let item: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(path.as_os_str()), None)?;
        let sink: IFileOperationProgressSink = Sink(seen.clone()).into();
        op.DeleteItem(&item, &sink)?;
        op.PerformOperations()
    })();
    match seen.get() {
        Seen::Binned if path.symlink_metadata().is_err() => Ok(()),
        Seen::NoBin => Err(NO_BIN),
        _ => Err(BUSY),
    }
}

/// One operation per item, so a refused one does not stop the others. Runs on its own STA thread; blocks.
pub fn recycle(paths: Vec<PathBuf>) -> Vec<Result<(), &'static str>> {
    let count = paths.len();
    std::thread::spawn(move || unsafe {
        let com = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE).is_ok();
        let done = paths.iter().map(|p| one(p)).collect();
        if com {
            CoUninitialize();
        }
        done
    })
    .join()
    .unwrap_or_else(|_| vec![Err(BUSY); count])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_the_shell_would_change_are_left_alone() {
        assert!(parses_as_written(Path::new("C:\\a\\b.txt")));
        assert!(!parses_as_written(Path::new("C:\\a\\b.")));
        assert!(!parses_as_written(Path::new("C:\\a \\b")));
        assert!(!parses_as_written(Path::new("a\\b")));
    }

    #[test]
    fn nothing_goes_that_would_push_something_out() {
        assert_eq!(fits(5, 10, 0), Ok(()));
        assert_eq!(fits(10, 10, 0), Err(NO_BIN));
        assert_eq!(fits(5, 10, 6), Err(FULL));
        assert_eq!(fits(1, 10, 12), Err(FULL));
    }

    #[test]
    fn a_temp_file_goes_to_the_bin() {
        let path = std::env::temp_dir().join(format!("portik-recycle-{}.txt", std::process::id()));
        std::fs::write(&path, b"portik").unwrap();
        let path = path.canonicalize().map(|p| PathBuf::from(p.to_string_lossy().trim_start_matches(r"\\?\"))).unwrap();
        assert_eq!(recycle(vec![path.clone()]), vec![Ok(())]);
        assert!(!path.exists());
        assert_eq!(recycle(vec![path]), vec![Err(GONE)]);
    }
}
