use std::ffi::c_void;
use std::sync::OnceLock;
use windows::core::{s, w};
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32};

#[repr(C)]
#[derive(Default)]
struct Memory {
    total: u64,
    free: u64,
    used: u64,
}

type GetTemp = unsafe extern "C" fn(*mut c_void, u32, *mut u32) -> i32;
type GetMem = unsafe extern "C" fn(*mut c_void, *mut Memory) -> i32;
type GetClock = unsafe extern "C" fn(*mut c_void, u32, *mut u32) -> i32;
type GetU32 = unsafe extern "C" fn(*mut c_void, *mut u32) -> i32;
type GetUtil = unsafe extern "C" fn(*mut c_void, *mut [u32; 2]) -> i32; // [gpu %, memory %]
type GetReasons = unsafe extern "C" fn(*mut c_void, *mut u64) -> i32;

struct Nvml {
    device: usize,
    temp: GetTemp,
    mem: GetMem,
    clock: GetClock,
    power: GetU32,
    util: GetUtil,
    reasons: GetReasons,
}

/// What the card is doing right now, including why its clocks are being held down.
#[derive(Clone, Copy, Default)]
pub struct NvidiaLive {
    pub util: u32,
    pub temp_c: u32,
    pub mhz: u32,
    pub watts: u32,
    pub reasons: u64,
}

#[derive(serde::Serialize, Clone, Copy)]
pub struct NvidiaStats {
    pub temp_c: u32,
    pub vram_used_mb: u64,
    pub vram_total_mb: u64,
}

// Loaded once; None on machines without an NVIDIA driver. First GPU only.
static NVML: OnceLock<Option<Nvml>> = OnceLock::new();

fn load() -> Option<Nvml> {
    unsafe {
        let lib = LoadLibraryExW(w!("nvml.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32).ok()?;
        let init: unsafe extern "C" fn() -> i32 = std::mem::transmute(GetProcAddress(lib, s!("nvmlInit_v2"))?);
        let by_index: unsafe extern "C" fn(u32, *mut *mut c_void) -> i32 =
            std::mem::transmute(GetProcAddress(lib, s!("nvmlDeviceGetHandleByIndex_v2"))?);
        let temp: GetTemp = std::mem::transmute(GetProcAddress(lib, s!("nvmlDeviceGetTemperature"))?);
        let mem: GetMem = std::mem::transmute(GetProcAddress(lib, s!("nvmlDeviceGetMemoryInfo"))?);
        let clock: GetClock = std::mem::transmute(GetProcAddress(lib, s!("nvmlDeviceGetClockInfo"))?);
        let power: GetU32 = std::mem::transmute(GetProcAddress(lib, s!("nvmlDeviceGetPowerUsage"))?);
        let util: GetUtil = std::mem::transmute(GetProcAddress(lib, s!("nvmlDeviceGetUtilizationRates"))?);
        let reasons: GetReasons = std::mem::transmute(GetProcAddress(lib, s!("nvmlDeviceGetCurrentClocksThrottleReasons"))?);
        if init() != 0 { return None; }
        let mut device = std::ptr::null_mut();
        if by_index(0, &mut device) != 0 { return None; }
        Some(Nvml { device: device as usize, temp, mem, clock, power, util, reasons })
    }
}

pub fn stats() -> Option<NvidiaStats> {
    let n = NVML.get_or_init(load).as_ref()?;
    unsafe {
        let dev = n.device as *mut c_void;
        let mut t = 0u32;
        if (n.temp)(dev, 0, &mut t) != 0 { return None; } // 0 = NVML_TEMPERATURE_GPU
        let mut m = Memory::default();
        if (n.mem)(dev, &mut m) != 0 { return None; }
        Some(NvidiaStats { temp_c: t, vram_used_mb: m.used / 1048576, vram_total_mb: m.total / 1048576 })
    }
}

pub fn live() -> Option<NvidiaLive> {
    let n = NVML.get_or_init(load).as_ref()?;
    unsafe {
        let dev = n.device as *mut c_void;
        let mut out = NvidiaLive::default();
        let mut util = [0u32; 2];
        if (n.util)(dev, &mut util) != 0 { return None; }
        out.util = util[0];
        let _ = (n.temp)(dev, 0, &mut out.temp_c);
        let _ = (n.clock)(dev, 0, &mut out.mhz); // 0 = graphics clock
        let mut mw = 0u32;
        let _ = (n.power)(dev, &mut mw);
        out.watts = mw / 1000;
        let _ = (n.reasons)(dev, &mut out.reasons);
        Some(out)
    }
}

#[tauri::command]
pub fn get_nvidia_stats() -> Option<NvidiaStats> {
    stats()
}
