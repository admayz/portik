//! Brightness per monitor. The laptop panel is driven through WMI (the existing worker), every other monitor through
//! DDC/CI, and each change can now be aimed at one of them instead of all at once.
use serde::Serialize;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Receiver;
use std::sync::Mutex;
use crate::state::BrightnessJob;
use tauri::{AppHandle, Emitter};
use windows::core::{BOOL, PCWSTR};
use windows::Win32::Foundation::{LPARAM, POINT, RECT};
use windows::Win32::Graphics::Gdi::{
    EnumDisplayDevicesW, EnumDisplayMonitors, GetMonitorInfoW, MonitorFromPoint, DISPLAY_DEVICEW, HDC, HMONITOR, MONITORINFO, MONITORINFOEXW,
    MONITOR_DEFAULTTONEAREST,
};
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

/// Which screen the next brightness write is for. None means every screen, as before.
#[derive(Clone, PartialEq, Debug)]
pub enum Target {
    Internal,
    External(String),
}

/// Set by the WMI poller: true when the laptop panel answers WmiMonitorBrightness.
pub static WMI_OK: AtomicBool = AtomicBool::new(false);
/// Last known level per external monitor, so a key press does not need a slow DDC read first.
static CACHE: Mutex<Option<HashMap<String, u32>>> = Mutex::new(None);

/// The first job plus everything queued behind it, keeping only the newest value per screen.
pub fn drain_jobs(first: BrightnessJob, rx: &Receiver<BrightnessJob>) -> Vec<BrightnessJob> {
    let mut jobs = vec![first];
    while let Ok((value, target)) = rx.try_recv() {
        // A value for every screen replaces whatever was queued for single ones.
        jobs.retain(|(_, t)| target.is_some() && *t != target);
        jobs.push((value, target));
    }
    jobs
}

#[derive(Serialize, Clone)]
pub struct MonBrightness {
    id: String,
    label: String,
    internal: bool,
    brightness: u32,
    primary: bool,
}

#[repr(C)]
struct PhysMon {
    handle: usize,
    desc: [u16; 128],
}

#[link(name = "dxva2")]
extern "system" {
    fn GetNumberOfPhysicalMonitorsFromHMONITOR(h: HMONITOR, n: *mut u32) -> BOOL;
    fn GetPhysicalMonitorsFromHMONITOR(h: HMONITOR, n: u32, arr: *mut PhysMon) -> BOOL;
    fn DestroyPhysicalMonitors(n: u32, arr: *mut PhysMon) -> BOOL;
    fn GetVCPFeatureAndVCPFeatureReply(h: usize, code: u8, kind: *mut u32, cur: *mut u32, max: *mut u32) -> BOOL;
}

struct Screen {
    hmon: HMONITOR,
    device: String,
    primary: bool,
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

fn text(buf: &[u16]) -> String {
    String::from_utf16_lossy(&buf[..buf.iter().position(|&c| c == 0).unwrap_or(buf.len())])
}

fn info(hmon: HMONITOR) -> Option<(String, bool)> {
    let mut mi = MONITORINFOEXW::default();
    mi.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
    unsafe { GetMonitorInfoW(hmon, &mut mi as *mut MONITORINFOEXW as *mut MONITORINFO) }.as_bool().then(|| (text(&mi.szDevice), mi.monitorInfo.dwFlags & 1 == 1))
}

/// Windows device name of a monitor handle, e.g. `\\.\DISPLAY2`.
pub fn device_name(hmon: HMONITOR) -> Option<String> {
    info(hmon).map(|i| i.0)
}

fn screens() -> Vec<Screen> {
    unsafe extern "system" fn each(h: HMONITOR, _: HDC, _: *mut RECT, l: LPARAM) -> BOOL {
        let list = &mut *(l.0 as *mut Vec<Screen>);
        if let Some((device, primary)) = info(h) {
            list.push(Screen { hmon: h, device, primary });
        }
        true.into()
    }
    let mut list: Vec<Screen> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(each), LPARAM(&mut list as *mut Vec<Screen> as isize));
    }
    list
}

/// DDC/CI brightness (0-100) of the first physical monitor behind `hmon`. None for the laptop panel and for monitors without DDC.
fn ddc_percent(hmon: HMONITOR) -> Option<u32> {
    unsafe {
        let mut n = 0u32;
        if !GetNumberOfPhysicalMonitorsFromHMONITOR(hmon, &mut n).as_bool() || n == 0 {
            return None;
        }
        let mut arr: Vec<PhysMon> = (0..n).map(|_| std::mem::zeroed()).collect();
        if !GetPhysicalMonitorsFromHMONITOR(hmon, n, arr.as_mut_ptr()).as_bool() {
            return None;
        }
        let (mut kind, mut cur, mut max) = (0u32, 0u32, 0u32);
        let ok = GetVCPFeatureAndVCPFeatureReply(arr[0].handle, 0x10, &mut kind, &mut cur, &mut max).as_bool() && max > 0;
        let _ = DestroyPhysicalMonitors(n, arr.as_mut_ptr());
        ok.then(|| (cur * 100 / max).min(100))
    }
}

fn friendly(device: &str) -> String {
    let d = wide(device);
    let mut dd = DISPLAY_DEVICEW { cb: std::mem::size_of::<DISPLAY_DEVICEW>() as u32, ..Default::default() };
    if unsafe { EnumDisplayDevicesW(PCWSTR(d.as_ptr()), 0, &mut dd, 0) }.as_bool() {
        let name = text(&dd.DeviceString);
        if !name.is_empty() {
            return name;
        }
    }
    "Monitör".into()
}

/// "Ekran 2" from `\\.\DISPLAY2`.
fn screen_number(device: &str) -> String {
    let digits: String = device.chars().rev().take_while(|c| c.is_ascii_digit()).collect::<Vec<_>>().into_iter().rev().collect();
    format!("Ekran {}", if digits.is_empty() { "?" } else { &digits })
}

fn remember(id: &str, value: u32) {
    if let Ok(mut c) = CACHE.lock() {
        c.get_or_insert_with(HashMap::new).insert(id.to_string(), value);
    }
}

fn cached(id: &str) -> Option<u32> {
    CACHE.lock().ok().and_then(|c| c.as_ref().and_then(|m| m.get(id).copied()))
}

pub fn list() -> Vec<MonBrightness> {
    let mut out = Vec::new();
    let mut internal_taken = false;
    for s in screens() {
        let label = format!("{} · {}", screen_number(&s.device), friendly(&s.device));
        if let Some(pct) = ddc_percent(s.hmon) {
            remember(&s.device, pct);
            out.push(MonBrightness { id: s.device, label, internal: false, brightness: pct, primary: s.primary });
        } else if !internal_taken && WMI_OK.load(Ordering::Relaxed) {
            internal_taken = true;
            let cur = crate::state::CURRENT_BRIGHTNESS.load(Ordering::Relaxed);
            let label = format!("{} · Dizüstü ekranı", screen_number(&s.device));
            out.push(MonBrightness { id: s.device, label, internal: true, brightness: cur, primary: s.primary });
        }
    }
    out
}

/// Sends one brightness change to a single screen.
pub fn apply(app: &AppHandle, id: &str, internal: bool, value: u32) {
    let value = value.min(100);
    crate::state::LAST_BRIGHTNESS_CHANGE.store(crate::utils::get_now_ms(), Ordering::Relaxed);
    let target = if internal {
        crate::state::CURRENT_BRIGHTNESS.store(value, Ordering::Relaxed);
        Target::Internal
    } else {
        remember(id, value);
        Target::External(id.to_string())
    };
    if let Some(tx) = crate::state::BRIGHTNESS_SENDER.get() {
        let _ = tx.0.send((value, Some(target)));
    }
    let _ = app.emit("monitor-brightness", serde_json::json!({ "id": id, "brightness": value }));
}

/// Brightness keys: change only the screen the pointer is on.
pub fn adjust_at_cursor(app: &AppHandle, delta: i32) {
    let mut p = POINT::default();
    let hmon = unsafe {
        let _ = GetCursorPos(&mut p);
        MonitorFromPoint(p, MONITOR_DEFAULTTONEAREST)
    };
    let step = |cur: u32| (cur as i32 + delta).clamp(0, 100) as u32;
    if let Some(device) = device_name(hmon) {
        if let Some(cur) = cached(&device).or_else(|| ddc_percent(hmon)) {
            let new = step(cur);
            apply(app, &device, false, new);
            let _ = app.emit("brightness-change", crate::types::BrightnessChangeEvent { brightness: new });
            return;
        }
        let new = step(crate::state::CURRENT_BRIGHTNESS.load(Ordering::Relaxed));
        apply(app, &device, true, new);
        let _ = app.emit("brightness-change", crate::types::BrightnessChangeEvent { brightness: new });
    }
}

#[tauri::command]
pub async fn list_monitor_brightness() -> Vec<MonBrightness> {
    tauri::async_runtime::spawn_blocking(list).await.unwrap_or_default()
}

#[tauri::command]
pub fn set_monitor_brightness(app: AppHandle, id: String, internal: bool, value: u32) {
    apply(&app, &id, internal, value);
}

#[cfg(test)]
mod tests {
    #[test]
    fn names_the_screen_by_its_number() {
        assert_eq!(super::screen_number(r"\\.\DISPLAY2"), "Ekran 2");
        assert_eq!(super::screen_number("weird"), "Ekran ?");
    }

    #[test]
    fn queued_values_merge_per_screen() {
        let one = || Some(super::Target::External("1".into()));
        let two = || Some(super::Target::External("2".into()));
        let (tx, rx) = std::sync::mpsc::channel();
        for job in [(20, two()), (30, one())] { tx.send(job).unwrap(); }
        assert_eq!(super::drain_jobs((10, one()), &rx), vec![(20, two()), (30, one())]);
        for job in [(40, None), (50, one())] { tx.send(job).unwrap(); }
        assert_eq!(super::drain_jobs((10, two()), &rx), vec![(40, None), (50, one())]);
    }
}
