use std::fs::File;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const SHARING_VIOLATION: i32 = 32;

static PAYLOAD: &[u8] = include_bytes!("../payload.zip");

/// Agent hooks start portik.exe for about a second at every step, also after Portik was closed, and Windows locks the
/// file meanwhile.
fn create_when_free(path: &Path) -> Result<File, String> {
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        match File::create(path) {
            Err(e) if e.raw_os_error() == Some(SHARING_VIOLATION) => {
                if Instant::now() >= deadline {
                    return Err("portik_running".to_string());
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            result => return result.map_err(|e| e.to_string()),
        }
    }
}

pub fn payload_present() -> bool {
    !PAYLOAD.is_empty()
}

pub fn extract<F: FnMut(f32, &str)>(dest: &Path, mut on_progress: F) -> Result<(), String> {
    let reader = Cursor::new(PAYLOAD);
    let mut archive = zip::ZipArchive::new(reader).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(dest).map_err(|e| e.to_string())?;

    let total = archive.len().max(1);
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let out_path = match entry.enclosed_name() {
            Some(p) => dest.join(p),
            None => continue,
        };

        if entry.is_dir() {
            std::fs::create_dir_all(&out_path).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = out_path.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut out_file = create_when_free(&out_path)?;
            std::io::copy(&mut entry, &mut out_file).map_err(|e| e.to_string())?;
        }

        on_progress((i + 1) as f32 / total as f32, &out_path.to_string_lossy());
    }

    Ok(())
}

pub fn app_exe_path(install_dir: &Path) -> PathBuf {
    install_dir.join("portik.exe")
}
