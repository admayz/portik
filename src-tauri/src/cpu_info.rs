//! CPU clock and temperature without drivers or admin rights, from Windows' own performance counters.
//! The clock is the base speed times "% Processor Performance" (what Task Manager shows). The temperature is the hottest
//! ACPI thermal zone, which on most laptops follows the CPU but is not a precise package sensor.
use serde::Serialize;
use std::sync::Mutex;
use windows::core::{w, PCWSTR};
use windows::Win32::System::Performance::*;
use windows::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD};

/// (query, performance counter, thermal counter) handles as usize so the static is Send.
static PDH: Mutex<Option<(usize, usize, usize)>> = Mutex::new(None);

#[derive(Serialize, Default)]
pub struct CpuInfo {
    pub(crate) ghz: Option<f32>,
    pub(crate) temp_c: Option<f32>,
}

fn base_mhz() -> Option<u32> {
    let key: Vec<u16> = r"HARDWARE\DESCRIPTION\System\CentralProcessor\0".encode_utf16().chain([0]).collect();
    let name: Vec<u16> = "~MHz".encode_utf16().chain([0]).collect();
    let (mut v, mut len) = (0u32, 4u32);
    let r = unsafe { RegGetValueW(HKEY_LOCAL_MACHINE, PCWSTR(key.as_ptr()), PCWSTR(name.as_ptr()), RRF_RT_REG_DWORD, None, Some(&mut v as *mut u32 as *mut _), Some(&mut len)) };
    (r.is_ok() && v > 0).then_some(v)
}

fn ghz(base_mhz: u32, performance_pct: f64) -> f32 {
    (base_mhz as f64 * performance_pct / 100.0 / 1000.0) as f32
}

/// ACPI reports tenths of a kelvin.
fn tenth_kelvin_to_c(v: f64) -> f32 {
    (v / 10.0 - 273.15) as f32
}

fn read() -> CpuInfo {
    let Ok(mut guard) = PDH.lock() else { return CpuInfo::default() };
    unsafe {
        if guard.is_none() {
            let mut q = PDH_HQUERY::default();
            if PdhOpenQueryW(None, 0, &mut q) != 0 {
                *guard = Some((0, 0, 0));
                return CpuInfo::default();
            }
            let (mut perf, mut temp) = (PDH_HCOUNTER::default(), PDH_HCOUNTER::default());
            let ok_perf = PdhAddEnglishCounterW(q, w!("\\Processor Information(_Total)\\% Processor Performance"), 0, &mut perf) == 0;
            let ok_temp = PdhAddEnglishCounterW(q, w!("\\Thermal Zone Information(*)\\High Precision Temperature"), 0, &mut temp) == 0;
            PdhCollectQueryData(q);
            *guard = Some((q.0 as usize, if ok_perf { perf.0 as usize } else { 0 }, if ok_temp { temp.0 as usize } else { 0 }));
            return CpuInfo::default(); // the clock is a rate and needs a second sample
        }
        let Some((q, perf, temp)) = *guard else { return CpuInfo::default() };
        if q == 0 || PdhCollectQueryData(PDH_HQUERY(q as _)) != 0 {
            return CpuInfo::default();
        }
        let mut out = CpuInfo::default();
        if perf != 0 {
            let mut v = PDH_FMT_COUNTERVALUE::default();
            if PdhGetFormattedCounterValue(PDH_HCOUNTER(perf as _), PDH_FMT_DOUBLE, None, &mut v) == 0 {
                out.ghz = base_mhz().map(|b| ghz(b, v.Anonymous.doubleValue)).filter(|g| *g > 0.0 && *g < 10.0);
            }
        }
        if temp != 0 {
            let c = PDH_HCOUNTER(temp as _);
            let (mut size, mut count) = (0u32, 0u32);
            if PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut size, &mut count, None) == PDH_MORE_DATA {
                let mut buf = vec![0u64; (size as usize).div_ceil(8)];
                let items = buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
                if PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut size, &mut count, Some(items)) == 0 {
                    out.temp_c = std::slice::from_raw_parts(items, count as usize)
                        .iter()
                        .map(|i| tenth_kelvin_to_c(i.FmtValue.Anonymous.doubleValue))
                        .filter(|c| *c > 0.0 && *c < 130.0)
                        .fold(None, |m: Option<f32>, c| Some(m.map_or(c, |x| x.max(c))));
                }
            }
        }
        out
    }
}

static LAST: Mutex<Option<(std::time::Instant, f32, f32)>> = Mutex::new(None); // when, ghz (0 = unknown), temp (0 = unknown)

/// Cached for 4 s. Two PDH counters are cheap, and the monitor needs live values during a game.
pub fn snapshot() -> CpuInfo {
    if let Some((at, g, t)) = *LAST.lock().unwrap_or_else(|e| e.into_inner()) {
        if at.elapsed() < std::time::Duration::from_secs(4) {
            return CpuInfo { ghz: (g > 0.0).then_some(g), temp_c: (t > 0.0).then_some(t) };
        }
    }
    let info = read();
    *LAST.lock().unwrap_or_else(|e| e.into_inner()) = Some((std::time::Instant::now(), info.ghz.unwrap_or(0.0), info.temp_c.unwrap_or(0.0)));
    info
}

pub fn base_mhz_value() -> Option<u32> {
    base_mhz()
}

#[tauri::command]
pub async fn get_cpu_info() -> CpuInfo {
    tauri::async_runtime::spawn_blocking(snapshot).await.unwrap_or_default()
}

#[cfg(test)]
mod tests {
    #[test]
    fn converts_units() {
        assert!((super::tenth_kelvin_to_c(3422.0) - 69.05).abs() < 0.01);
        assert!((super::ghz(2688, 85.0) - 2.285).abs() < 0.01);
        assert!(super::ghz(2688, 160.0) > 4.0); // turbo goes past the base clock
    }
}
