//! Reading registry keys.
use windows::core::{PCWSTR, PWSTR};
use windows::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegEnumValueW, RegGetValueW, RegOpenKeyExW, HKEY, KEY_READ, REG_ROUTINE_FLAGS, RRF_RT_REG_BINARY,
    RRF_RT_REG_DWORD, RRF_RT_REG_SZ,
};

pub use crate::uninstall_registry::wide;

pub struct Key(HKEY);

impl Drop for Key {
    fn drop(&mut self) {
        let _ = unsafe { RegCloseKey(self.0) };
    }
}

impl Key {
    pub fn open(root: HKEY, path: &str) -> Option<Self> {
        let mut key = HKEY::default();
        unsafe { RegOpenKeyExW(root, PCWSTR(wide(path).as_ptr()), None, KEY_READ, &mut key) }.ok().ok()?;
        Some(Self(key))
    }

    pub fn child(&self, name: &str) -> Option<Self> {
        Self::open(self.0, name)
    }

    pub fn children(&self) -> Vec<String> {
        let mut out = Vec::new();
        for i in 0.. {
            let mut name = [0u16; 256];
            let mut len = name.len() as u32;
            if unsafe { RegEnumKeyExW(self.0, i, Some(PWSTR(name.as_mut_ptr())), &mut len, None, None, None, None) }.is_err() {
                break;
            }
            out.push(String::from_utf16_lossy(&name[..len as usize]));
        }
        out
    }

    pub fn values(&self) -> Vec<String> {
        let mut out = Vec::new();
        let mut name = vec![0u16; 16_384];
        for i in 0.. {
            let mut len = name.len() as u32;
            if unsafe { RegEnumValueW(self.0, i, Some(PWSTR(name.as_mut_ptr())), &mut len, None, None, None, None) }.is_err() {
                break;
            }
            out.push(String::from_utf16_lossy(&name[..len as usize]));
        }
        out
    }

    fn read(&self, name: &str, kind: REG_ROUTINE_FLAGS) -> Option<Vec<u8>> {
        let name = wide(name);
        let mut size = 0u32;
        unsafe { RegGetValueW(self.0, None, PCWSTR(name.as_ptr()), kind, None, None, Some(&mut size)) }.ok().ok()?;
        let mut data = vec![0u8; size as usize];
        unsafe { RegGetValueW(self.0, None, PCWSTR(name.as_ptr()), kind, None, Some(data.as_mut_ptr().cast()), Some(&mut size)) }.ok().ok()?;
        data.truncate(size as usize);
        Some(data)
    }

    /// A text with its %VARIABLES% filled in; nothing when it is empty.
    pub fn text(&self, name: &str) -> Option<String> {
        let units: Vec<u16> = self.read(name, RRF_RT_REG_SZ)?.chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).collect();
        let text = String::from_utf16_lossy(units.split(|c| *c == 0).next()?).trim().to_string();
        (!text.is_empty()).then_some(text)
    }

    pub fn number(&self, name: &str) -> Option<u32> {
        Some(u32::from_le_bytes(self.read(name, RRF_RT_REG_DWORD)?.try_into().ok()?))
    }

    pub fn bytes(&self, name: &str) -> Option<Vec<u8>> {
        self.read(name, RRF_RT_REG_BINARY)
    }
}
