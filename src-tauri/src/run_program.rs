//! Commands as the registry writes them, and starting them with Windows asking for permission when they need it.
use crate::registry::wide;
use std::path::Path;
use windows::core::PCWSTR;
use windows::Win32::Foundation::{CloseHandle, ERROR_CANCELLED, HWND};
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT, COINIT_APARTMENTTHREADED};
use windows::Win32::System::Threading::{WaitForSingleObject, INFINITE};
use windows::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
use windows::Win32::UI::WindowsAndMessaging::{SW_HIDE, SW_SHOWNORMAL};

/// Splits a command into its program and the rest. Many are written without quotes around a path with spaces.
pub fn split(command: &str, exists: impl Fn(&str) -> bool) -> (String, String) {
    let command = command.trim();
    if let Some(rest) = command.strip_prefix('"') {
        let (exe, args) = rest.split_once('"').unwrap_or((rest, ""));
        return (exe.trim().to_string(), args.trim().to_string());
    }
    let lower = command.to_ascii_lowercase();
    let mut ends: Vec<usize> = [".exe", ".com", ".bat", ".cmd"]
        .iter()
        .flat_map(|ext| lower.match_indices(ext).map(|(i, e)| i + e.len()))
        .filter(|end| command[*end..].chars().next().is_none_or(char::is_whitespace))
        .collect();
    ends.sort_unstable();
    let end = ends
        .iter()
        .find(|end| exists(&command[..**end]))
        .or(ends.first())
        .copied()
        .unwrap_or_else(|| command.find(char::is_whitespace).unwrap_or(command.len()));
    (command[..end].to_string(), command[end..].trim().to_string())
}

pub fn split_real(command: &str) -> (String, String) {
    split(command, |p| Path::new(p).is_file())
}

/// One argument, quoted the way Windows programs take it apart again.
pub fn quote(arg: &str) -> String {
    let mut out = String::from("\"");
    let mut slashes = 0;
    for c in arg.chars() {
        if c == '\\' {
            slashes += 1;
            continue;
        }
        out.push_str(&"\\".repeat(if c == '"' { slashes * 2 + 1 } else { slashes }));
        slashes = 0;
        out.push(c);
    }
    out.push_str(&"\\".repeat(slashes * 2));
    out.push('"');
    out
}

pub fn system32(file: &str) -> String {
    format!(r"{}\System32\{file}", std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into()))
}

/// Runs `work` with COM ready on this thread.
pub fn with_com<T>(kind: COINIT, work: impl FnOnce() -> T) -> T {
    let ready = unsafe { CoInitializeEx(None, kind) }.is_ok();
    let out = work();
    if ready {
        unsafe { CoUninitialize() };
    }
    out
}

/// Starts a program. `as_admin` also hides its window and waits for it to end. Windows' permission question belongs to `owner`.
pub fn start(owner: isize, exe: &str, args: &str, as_admin: bool) -> Result<(), String> {
    let (file, args_w, verb) = (wide(exe), wide(args), wide("runas"));
    let dir = Path::new(exe).parent().filter(|d| d.is_dir()).map(|d| wide(&d.to_string_lossy()));
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI | if as_admin { SEE_MASK_NOCLOSEPROCESS } else { 0 },
        hwnd: HWND(owner as *mut _),
        lpVerb: if as_admin { PCWSTR(verb.as_ptr()) } else { PCWSTR::null() },
        lpFile: PCWSTR(file.as_ptr()),
        lpParameters: PCWSTR(args_w.as_ptr()),
        lpDirectory: dir.as_ref().map_or(PCWSTR::null(), |d| PCWSTR(d.as_ptr())),
        nShow: if as_admin { SW_HIDE.0 } else { SW_SHOWNORMAL.0 },
        ..Default::default()
    };
    with_com(COINIT_APARTMENTTHREADED, || unsafe { ShellExecuteExW(&mut info) }).map_err(|e| {
        if e.code() == ERROR_CANCELLED.to_hresult() { "Windows'un izin sorusu kabul edilmedi.".to_string() } else { format!("Başlatılamadı: {}", e.message()) }
    })?;
    if !info.hProcess.is_invalid() {
        unsafe {
            WaitForSingleObject(info.hProcess, INFINITE);
            let _ = CloseHandle(info.hProcess);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parts(command: &str, there: &[&str]) -> (String, String) {
        split(command, |p| there.contains(&p))
    }

    #[test]
    fn programs_and_arguments_come_apart() {
        let pair = |a: &str, b: &str| (a.to_string(), b.to_string());
        assert_eq!(parts(r#""C:\Program Files\A\a.exe" --min "x y""#, &[]), pair(r"C:\Program Files\A\a.exe", r#"--min "x y""#));
        assert_eq!(parts(r"C:\Program Files\A\unins000.exe /x", &[]), pair(r"C:\Program Files\A\unins000.exe", "/x"));
        assert_eq!(parts("MsiExec.exe /I{12-34}", &[]), pair("MsiExec.exe", "/I{12-34}"));
        assert_eq!(parts(r"C:\Ayarlayıcı İş\kaldır.EXE", &[]), pair(r"C:\Ayarlayıcı İş\kaldır.EXE", ""));
        assert_eq!(parts("rundll32 a.dll,Run", &[]), pair("rundll32", "a.dll,Run"));
        // A folder that itself ends in .exe
        assert_eq!(parts(r"C:\my.exe dir\b.exe /s", &[r"C:\my.exe dir\b.exe"]), pair(r"C:\my.exe dir\b.exe", "/s"));
    }

    #[test]
    fn quoted_arguments_stay_one_argument() {
        assert_eq!(quote("Docker Desktop"), r#""Docker Desktop""#);
        assert_eq!(quote(r#"a" /f "b"#), r#""a\" /f \"b""#);
        assert_eq!(quote(r"C:\x\"), r#""C:\x\\""#);
        assert_eq!(quote(r#"a\"b"#), r#""a\\\"b""#);
    }
}
