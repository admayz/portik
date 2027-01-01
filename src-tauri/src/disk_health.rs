//! What the PC's disks say about their own health. Only reads: every disk is opened with no access rights at all, which
//! also means it works without admin rights and could not write if it tried.

use serde::Serialize;
use std::ffi::c_void;
use windows::core::HSTRING;
use windows::Win32::Foundation::{CloseHandle, HANDLE};
use windows::Win32::Storage::FileSystem::{
    CreateFileW, GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, FILE_FLAGS_AND_ATTRIBUTES, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
};
use windows::Win32::System::IO::DeviceIoControl;

const QUERY_PROPERTY: u32 = 0x2D_1400;
const PREDICT_FAILURE: u32 = 0x2D_1100;
const GEOMETRY_EX: u32 = 0x7_00A0;
const VOLUME_EXTENTS: u32 = 0x56_0000;
// STORAGE_PROPERTY_ID
const DEVICE: u32 = 0;
const SEEK_PENALTY: u32 = 7;
const PROTOCOL: u32 = 50;
const TEMPERATURE: u32 = 52;
const BUS_USB: u32 = 7;
const BUS_NVME: u32 = 17;

#[derive(Serialize)]
pub struct Volume {
    letter: String,
    total: u64,
    free: u64,
}

/// What an NVMe drive's health log holds.
#[derive(Serialize, Debug, PartialEq)]
pub struct Nvme {
    warning_bits: u8,
    spare: u8,
    spare_limit: u8,
    /// Percent of the rated writes used up; may pass 100.
    used: u8,
    celsius: Option<i32>,
    written: u64,
    power_cycles: u64,
    hours: u64,
    unsafe_shutdowns: u64,
    media_errors: u64,
}

#[derive(Serialize)]
pub struct Disk {
    number: u32,
    model: String,
    /// "nvme", "ssd", "hdd", "usb" or "" when Windows does not say.
    kind: &'static str,
    bytes: u64,
    volumes: Vec<Volume>,
    celsius: Option<i32>,
    /// "good", "watch", "bad" or "unknown".
    verdict: &'static str,
    reasons: Vec<&'static str>,
    nvme: Option<Nvme>,
}

fn number<const N: usize>(b: &[u8], at: usize) -> Option<[u8; N]> {
    b.get(at..at + N)?.try_into().ok()
}
fn u32_at(b: &[u8], at: usize) -> Option<u32> {
    number(b, at).map(u32::from_le_bytes)
}
fn u64_at(b: &[u8], at: usize) -> Option<u64> {
    number(b, at).map(u64::from_le_bytes)
}
/// The log counts in 128 bits; anything past 64 is shown as the largest 64.
fn u128_at(b: &[u8], at: usize) -> u64 {
    number(b, at).map(u128::from_le_bytes).map_or(0, |v| v.min(u64::MAX as u128) as u64)
}

fn text_at(b: &[u8], at: usize) -> String {
    match u32_at(b, at) {
        Some(from) if from > 0 => {
            let rest = b.get(from as usize..).unwrap_or_default();
            String::from_utf8_lossy(rest.split(|c| *c == 0).next().unwrap_or_default()).trim().to_string()
        }
        _ => String::new(),
    }
}

/// The model name out of a STORAGE_DEVICE_DESCRIPTOR: vendor and product, without saying a word twice.
fn model(d: &[u8]) -> String {
    let (vendor, product) = (text_at(d, 12), text_at(d, 16));
    // SATA drives behind the ATA driver report "ATA" or nothing as the vendor.
    if vendor.is_empty() || vendor == "ATA" || vendor == "NVMe" || product.starts_with(&vendor) {
        product
    } else {
        format!("{vendor} {product}").trim().to_string()
    }
}

/// The NVMe SMART / health information log page (512 bytes).
fn health_log(log: &[u8]) -> Option<Nvme> {
    // A driver that answers with zeros has told nothing.
    if log.len() < 176 || log.iter().all(|b| *b == 0) {
        return None;
    }
    let kelvin = u16::from_le_bytes([log[1], log[2]]) as i32;
    Some(Nvme {
        warning_bits: log[0],
        spare: log[3],
        spare_limit: log[4],
        used: log[5],
        celsius: (kelvin > 0).then_some(kelvin - 273),
        // One unit is a thousand 512-byte blocks.
        written: u128_at(log, 48).saturating_mul(512_000),
        power_cycles: u128_at(log, 112),
        hours: u128_at(log, 128),
        unsafe_shutdowns: u128_at(log, 144),
        media_errors: u128_at(log, 160),
    })
}

/// The first sensor of a STORAGE_TEMPERATURE_DATA_DESCRIPTOR. Its header is 24 bytes: Version and Size (4 each), the
/// critical and warning temperatures and InfoCount (2 each, InfoCount at 12) and 10 reserved. Then the entries, each
/// starting with Index (2 bytes) and Temperature, so the first temperature is at byte 24 + 2.
fn temperature(d: &[u8]) -> Option<i32> {
    let count = u16::from_le_bytes(number(d, 12)?);
    let value = i16::from_le_bytes(number(d, 24 + 2)?) as i32;
    (count > 0 && value > 0 && value < 150).then_some(value)
}

/// One word for the drive, and why. `predicted` is the drive's own "I am about to fail".
fn judge(nvme: Option<&Nvme>, predicted: Option<bool>) -> (&'static str, Vec<&'static str>) {
    let (mut bad, mut watch) = (Vec::new(), Vec::new());
    if predicted == Some(true) {
        bad.push("predict");
    }
    if let Some(n) = nvme {
        for (bit, list) in [(0x04, "reliability"), (0x08, "readonly"), (0x10, "backup")] {
            if n.warning_bits & bit != 0 {
                bad.push(list);
            }
        }
        if n.warning_bits & 0x01 != 0 || n.spare < n.spare_limit {
            bad.push("spare");
        }
        if n.used >= 90 {
            watch.push("wear");
        }
        if n.warning_bits & 0x02 != 0 {
            watch.push("hot");
        }
        if n.media_errors > 0 {
            watch.push("media");
        }
    }
    let verdict = if !bad.is_empty() {
        "bad"
    } else if !watch.is_empty() {
        "watch"
    } else if nvme.is_some() || predicted.is_some() {
        "good"
    } else {
        "unknown"
    };
    bad.append(&mut watch);
    (verdict, bad)
}

struct Device(HANDLE);

impl Device {
    /// No access rights: enough for the questions asked here, and nothing more.
    fn open(path: &str) -> Option<Device> {
        unsafe { CreateFileW(&HSTRING::from(path), 0, FILE_SHARE_READ | FILE_SHARE_WRITE, None, OPEN_EXISTING, FILE_FLAGS_AND_ATTRIBUTES(0), None) }
            .ok()
            .map(Device)
    }

    fn ask(&self, code: u32, question: &[u8], room: usize) -> Option<Vec<u8>> {
        let mut answer = vec![0u8; room];
        let mut got = 0u32;
        let input = (!question.is_empty()).then(|| question.as_ptr() as *const c_void);
        unsafe { DeviceIoControl(self.0, code, input, question.len() as u32, Some(answer.as_mut_ptr() as *mut c_void), room as u32, Some(&mut got), None) }.ok()?;
        answer.truncate(got as usize);
        Some(answer)
    }

    fn property(&self, id: u32, room: usize) -> Option<Vec<u8>> {
        let mut question = [0u8; 12];
        question[..4].copy_from_slice(&id.to_le_bytes());
        self.ask(QUERY_PROPERTY, &question, room)
    }

    fn nvme_health(&self) -> Option<Nvme> {
        // STORAGE_PROPERTY_QUERY followed by STORAGE_PROTOCOL_SPECIFIC_DATA and room for the page.
        let mut question = vec![0u8; 8 + 40 + 512];
        // PropertyId, QueryType, ProtocolTypeNvme, NVMeDataTypeLogPage, health page, sub value, data offset, data length.
        for (i, value) in [PROTOCOL, 0, 3, 2, 2, 0, 40, 512].iter().enumerate() {
            question[i * 4..i * 4 + 4].copy_from_slice(&value.to_le_bytes());
        }
        let answer = self.ask(QUERY_PROPERTY, &question, question.len())?;
        let from = 8 + u32_at(&answer, 8 + 16)? as usize;
        health_log(answer.get(from..)?)
    }
}

impl Drop for Device {
    fn drop(&mut self) {
        unsafe { let _ = CloseHandle(self.0); }
    }
}

/// Which disk each drive letter is on, with its room. Network drives and discs are left alone.
fn volumes() -> Vec<(u32, String, u64, u64)> {
    let mut found: Vec<(u32, String, u64, u64)> = Vec::new();
    let mask = unsafe { GetLogicalDrives() };
    for i in 0..26u8 {
        if mask & (1 << i) == 0 {
            continue;
        }
        let letter = format!("{}:", (b'A' + i) as char);
        let root = HSTRING::from(format!("{letter}\\"));
        // DRIVE_REMOVABLE or DRIVE_FIXED
        if !matches!(unsafe { GetDriveTypeW(&root) }, 2 | 3) {
            continue;
        }
        let Some(extents) = Device::open(&format!(r"\\.\{letter}")).and_then(|v| v.ask(VOLUME_EXTENTS, &[], 8 + 24 * 16)) else { continue };
        let (mut total, mut free) = (0u64, 0u64);
        if unsafe { GetDiskFreeSpaceExW(&root, None, Some(&mut total), Some(&mut free)) }.is_err() {
            continue;
        }
        for n in 0..u32_at(&extents, 0).unwrap_or(0) as usize {
            if let Some(disk) = u32_at(&extents, 8 + 24 * n) {
                // A volume in two pieces on one disk is still one letter.
                if !found.iter().any(|f| f.0 == disk && f.1 == letter) {
                    found.push((disk, letter.clone(), total, free));
                }
            }
        }
    }
    found
}

fn read(n: u32, volumes: &[(u32, String, u64, u64)]) -> Option<Disk> {
    let device = Device::open(&format!(r"\\.\PhysicalDrive{n}"))?;
    let about = device.property(DEVICE, 1024)?;
    // DISK_GEOMETRY_EX: DiskSize follows DISK_GEOMETRY, which is 8 + 4 * 4 = 24 bytes.
    let bytes = device.ask(GEOMETRY_EX, &[], 256).and_then(|g| u64_at(&g, 24)).unwrap_or(0);
    // An empty card reader slot is not a disk to show.
    if bytes == 0 {
        return None;
    }
    let bus = u32_at(&about, 28).unwrap_or(0);
    let seeks = device.property(SEEK_PENALTY, 16).and_then(|d| d.get(8).map(|b| *b != 0));
    let kind = match (bus, seeks) {
        (BUS_NVME, _) => "nvme",
        (BUS_USB, _) => "usb",
        (_, Some(true)) => "hdd",
        (_, Some(false)) => "ssd",
        _ => "",
    };
    let nvme = (bus == BUS_NVME).then(|| device.nvme_health()).flatten();
    let predicted = device.ask(PREDICT_FAILURE, &[], 516).and_then(|p| u32_at(&p, 0)).map(|v| v != 0);
    let celsius = nvme.as_ref().and_then(|h| h.celsius).or_else(|| {
        temperature(&device.property(TEMPERATURE, 512)?)
    });
    let (verdict, reasons) = judge(nvme.as_ref(), predicted);
    let volumes = volumes.iter().filter(|v| v.0 == n).map(|v| Volume { letter: v.1.clone(), total: v.2, free: v.3 }).collect();
    Some(Disk { number: n, model: model(&about), kind, bytes, volumes, celsius, verdict, reasons, nvme })
}

fn disks() -> Vec<Disk> {
    let volumes = volumes();
    // Numbers can have gaps after a drive is unplugged.
    (0..32).filter_map(|n| read(n, &volumes)).collect()
}

#[tauri::command]
pub async fn disk_health() -> Result<Vec<Disk>, String> {
    tauri::async_runtime::spawn_blocking(disks).await.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn log() -> [u8; 512] {
        let mut l = [0u8; 512];
        l[1..3].copy_from_slice(&313u16.to_le_bytes());
        (l[3], l[4], l[5]) = (100, 10, 7);
        l[48..64].copy_from_slice(&2_000_000u128.to_le_bytes());
        l[128..144].copy_from_slice(&1234u128.to_le_bytes());
        l
    }

    #[test]
    fn reads_the_health_log() {
        let n = health_log(&log()).unwrap();
        assert_eq!((n.celsius, n.used, n.spare, n.hours), (Some(40), 7, 100, 1234));
        assert_eq!(n.written, 1_024_000_000_000);
        assert_eq!(health_log(&[0; 512]), None);
        assert_eq!(health_log(&[1; 100]), None);
    }

    #[test]
    fn judges_the_drive() {
        let mut l = log();
        let good = health_log(&l).unwrap();
        assert_eq!(judge(Some(&good), None), ("good", vec![]));
        assert_eq!(judge(None, Some(false)), ("good", vec![]));
        assert_eq!(judge(None, None), ("unknown", vec![]));
        assert_eq!(judge(Some(&good), Some(true)), ("bad", vec!["predict"]));
        l[5] = 95;
        assert_eq!(judge(health_log(&l).as_ref(), None), ("watch", vec!["wear"]));
        l[3] = 5;
        l[0] = 0x04;
        assert_eq!(judge(health_log(&l).as_ref(), None), ("bad", vec!["reliability", "spare", "wear"]));
    }

    #[test]
    fn reads_the_temperature() {
        // Laid out as the header file declares it: header, then { Index, Temperature, ... } of 16 bytes each.
        let mut d = vec![0u8; 40];
        d[12..14].copy_from_slice(&1u16.to_le_bytes());
        d[24..26].copy_from_slice(&7u16.to_le_bytes());
        d[26..28].copy_from_slice(&38i16.to_le_bytes());
        assert_eq!(temperature(&d), Some(38));
        d[12] = 0;
        assert_eq!(temperature(&d), None);
        assert_eq!(temperature(&d[..20]), None);
    }

    #[test]
    fn names_the_model() {
        let descriptor = |vendor: &str, product: &str| {
            let mut d = vec![0u8; 40];
            d[12..16].copy_from_slice(&40u32.to_le_bytes());
            d.extend_from_slice(vendor.as_bytes());
            d.push(0);
            let at = d.len() as u32;
            d[16..20].copy_from_slice(&at.to_le_bytes());
            d.extend_from_slice(product.as_bytes());
            d.push(0);
            d
        };
        assert_eq!(model(&descriptor("Msft    ", "Virtual Disk")), "Msft Virtual Disk");
        assert_eq!(model(&descriptor("ATA", "CT500MX500SSD1  ")), "CT500MX500SSD1");
        assert_eq!(model(&descriptor("Samsung", "Samsung SSD 990")), "Samsung SSD 990");
    }

    /// On the machine that runs the tests: its own disks are found, with the system drive on one of them.
    #[test]
    fn finds_this_pcs_disks() {
        let found = disks();
        assert!(!found.is_empty());
        assert!(found.iter().any(|d| d.volumes.iter().any(|v| v.letter == "C:")));
        for d in &found {
            // A wrong offset in DISK_GEOMETRY_EX would give a size smaller than what is on the disk.
            assert!(d.volumes.iter().all(|v| d.bytes >= v.total), "{} bytes on disk {}", d.bytes, d.number);
            println!("{} {} {:?} {} {} {:?} {:?}", d.number, d.model, d.kind, d.bytes, d.verdict, d.celsius, d.nvme);
        }
    }
}
