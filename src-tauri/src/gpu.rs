use std::collections::HashMap;
use std::sync::Mutex;
use windows::core::w;
use windows::Win32::System::Performance::*;

// (query, counter) handles as usize so the static is Send. Opened once, kept for the app's lifetime.
static PDH: Mutex<Option<(usize, usize)>> = Mutex::new(None);

static LAST: Mutex<Option<(std::time::Instant, Option<u32>)>> = Mutex::new(None);

/// GPU usage like Task Manager: per-engine utilization summed over processes, busiest engine wins.
/// Reading every engine instance is the costliest metric, so callers within a few seconds share one reading.
pub fn usage() -> Option<u32> {
    if let Some((at, value)) = *LAST.lock().ok()? {
        // Reading every GPU engine counter is the kind of query that hitches a game, so in full screen the last value stands.
        let in_game = crate::state::CURRENT_FOREGROUND_FULLSCREEN.load(std::sync::atomic::Ordering::Relaxed);
        if in_game || at.elapsed() < std::time::Duration::from_millis(5500) {
            return value;
        }
    }
    let value = read();
    *LAST.lock().ok()? = Some((std::time::Instant::now(), value));
    value
}

fn read() -> Option<u32> {
    let mut guard = PDH.lock().ok()?;
    unsafe {
        if guard.is_none() {
            let mut q = PDH_HQUERY::default();
            if PdhOpenQueryW(None, 0, &mut q) != 0 { return None; }
            let mut c = PDH_HCOUNTER::default();
            if PdhAddEnglishCounterW(q, w!("\\GPU Engine(*)\\Utilization Percentage"), 0, &mut c) != 0 {
                PdhCloseQuery(q);
                *guard = Some((0, 0)); // no GPU counters on this machine, stop trying
                return None;
            }
            PdhCollectQueryData(q);
            *guard = Some((q.0 as usize, c.0 as usize));
            return None; // rate counters need two samples
        }
        let (q, c) = (*guard)?;
        if q == 0 { return None; }
        let (q, c) = (PDH_HQUERY(q as _), PDH_HCOUNTER(c as _));
        if PdhCollectQueryData(q) != 0 { return None; }
        let (mut size, mut count) = (0u32, 0u32);
        if PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut size, &mut count, None) != PDH_MORE_DATA { return None; }
        let mut buf = vec![0u64; (size as usize).div_ceil(8)];
        let items = buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
        if PdhGetFormattedCounterArrayW(c, PDH_FMT_DOUBLE, &mut size, &mut count, Some(items)) != 0 { return None; }
        let samples = std::slice::from_raw_parts(items, count as usize)
            .iter()
            .map(|i| (i.szName.to_string().unwrap_or_default(), i.FmtValue.Anonymous.doubleValue));
        Some(busiest_engine(samples))
    }
}

fn busiest_engine(samples: impl Iterator<Item = (String, f64)>) -> u32 {
    let mut engines: HashMap<String, f64> = HashMap::new();
    for (name, value) in samples {
        // pid_123_luid_0x.._0x.._phys_0_eng_3_engtype_3D -> group by luid.._eng_3
        let key = name.split_once("luid_").map(|(_, r)| r.split("_engtype").next().unwrap_or(r)).unwrap_or(&name).to_string();
        *engines.entry(key).or_default() += value;
    }
    engines.values().cloned().fold(0.0, f64::max).clamp(0.0, 100.0).round() as u32
}

#[cfg(test)]
mod tests {
    #[test]
    fn sums_per_engine_and_takes_busiest() {
        let s = |n: &str, v: f64| (n.to_string(), v);
        let got = super::busiest_engine(vec![
            s("pid_1_luid_0x0_0xA_phys_0_eng_0_engtype_3D", 30.0),
            s("pid_2_luid_0x0_0xA_phys_0_eng_0_engtype_3D", 25.0),
            s("pid_1_luid_0x0_0xA_phys_0_eng_5_engtype_VideoDecode", 40.0),
            s("pid_3_luid_0x0_0xA_phys_0_eng_0_engtype_3D", 80.0),
        ].into_iter());
        assert_eq!(got, 100); // 3D engine: 30+25+80 clamped
        assert_eq!(super::busiest_engine(vec![s("pid_1_luid_0x0_0xA_phys_0_eng_5_engtype_VideoDecode", 12.4)].into_iter()), 12);
    }
}
