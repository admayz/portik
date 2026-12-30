//! One switch for every microphone: the shortcut, the tools page and the phone all come through here.

use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use windows::Win32::Media::Audio::{eCapture, eCommunications, eConsole, Endpoints::IAudioEndpointVolume, IMMDeviceEnumerator, IMMDevice, MMDeviceEnumerator, DEVICE_STATE_ACTIVE};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED};

/// One press at a time, from reading the state to setting it.
static LOCK: Mutex<()> = Mutex::new(());

/// The microphones Portik muted itself, one id a line. In a file, so that they are still known after a restart.
/// "?id" is one that was unplugged when the microphones were opened again: it is opened when it comes back.
fn ours_file() -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var_os("APPDATA")?).join("com.admayz.portik").join("muted-mics.txt"))
}

struct Microphone {
    id: String,
    muted: bool,
    /// Windows' default for programs or for calls.
    default: bool,
}

/// Which devices to set. Muting takes the live ones. Unmuting takes those Portik muted; when none of those is here,
/// the user muted them, and only the defaults are opened so that the others stay as the user left them.
fn targets(devices: &[Microphone], mute: bool, ours: &[String]) -> Vec<usize> {
    let pick = |want: &dyn Fn(&Microphone) -> bool| devices.iter().enumerate().filter(|(_, d)| want(d)).map(|(i, _)| i).collect::<Vec<_>>();
    if mute {
        return pick(&|d| !d.muted);
    }
    let mut out = pick(&|d| ours.contains(&d.id));
    if out.is_empty() { out = pick(&|d| d.default); }
    if out.is_empty() { out = pick(&|_| true); }
    out
}

unsafe fn id_of(device: &IMMDevice) -> Option<String> {
    let id = device.GetId().ok()?;
    let name = id.to_string().ok();
    CoTaskMemFree(Some(id.0 as _));
    name
}

/// Runs f with every active microphone and its volume control. None when there is no microphone.
fn with_microphones<T>(f: impl FnOnce(&[Microphone], &[IAudioEndpointVolume]) -> Option<T>) -> Option<T> {
    unsafe {
        let com = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let result = (|| {
            let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
            let defaults: Vec<String> = [eConsole, eCommunications].into_iter().filter_map(|role| id_of(&all.GetDefaultAudioEndpoint(eCapture, role).ok()?)).collect();
            let list = all.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE).ok()?;
            let (mut devices, mut controls) = (Vec::new(), Vec::new());
            for i in 0..list.GetCount().ok()? {
                let Ok(device) = list.Item(i) else { continue };
                let Ok(control) = device.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) else { continue };
                let Some(id) = id_of(&device) else { continue };
                devices.push(Microphone { muted: control.GetMute().is_ok_and(|m| m.as_bool()), default: defaults.contains(&id), id });
                controls.push(control);
            }
            if devices.is_empty() { None } else { f(&devices, &controls) }
        })();
        if com { CoUninitialize(); }
        result
    }
}

/// Every microphone is muted. None without one.
pub fn muted() -> Option<bool> {
    with_microphones(|devices, _| Some(devices.iter().all(|d| d.muted)))
}

/// Mutes or unmutes; true when every device took it.
pub fn set(mute: bool) -> bool {
    let _one = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    switch(mute)
}

/// `set` for a caller that already holds the lock.
fn switch(mute: bool) -> bool {
    let mut list = load();
    let mut ours: Vec<String> = list.iter().map(|l| l.trim_start_matches('?').to_string()).collect();
    let mut changed = Vec::new();
    let done = with_microphones(|devices, controls| {
        for i in targets(devices, mute, &ours) {
            unsafe { controls[i].SetMute(mute, std::ptr::null()) }.ok()?;
            changed.push(devices[i].id.clone());
        }
        Some(())
    })
    .is_some();
    // Also after a failure part of the way: what was muted by then is still ours to open.
    if mute {
        ours.extend(changed);
        ours.sort();
        ours.dedup();
        list = ours;
    } else {
        list = after_opening(&ours, &changed, done);
    }
    save(&list);
    done
}

fn load() -> Vec<String> {
    ours_file().and_then(|f| std::fs::read_to_string(f).ok()).unwrap_or_default().lines().map(String::from).collect()
}

fn save(list: &[String]) {
    if let Some(file) = ours_file() { let _ = std::fs::write(file, list.join("\n")); }
}

/// What is left of our list once `opened` are open. After a full success the others are not plugged in.
fn after_opening(ours: &[String], opened: &[String], all: bool) -> Vec<String> {
    ours.iter().filter(|id| !opened.contains(id)).map(|id| if all { format!("?{id}") } else { id.clone() }).collect()
}

/// Opens a microphone that Portik muted and that was away when the others were opened. Cheap while there is none.
pub fn reopen() {
    let _one = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut list = load();
    if !list.iter().any(|l| l.starts_with('?')) { return; }
    let before = list.len();
    with_microphones(|devices, controls| {
        for (device, control) in devices.iter().zip(controls) {
            let waiting = format!("?{}", device.id);
            if list.contains(&waiting) && unsafe { control.SetMute(false, std::ptr::null()) }.is_ok() {
                list.retain(|l| *l != waiting);
            }
        }
        Some(())
    });
    if list.len() != before { save(&list); }
}

/// Flips the switch and tells the notch what it is now, also when Windows refused (null: no microphone).
pub fn toggle(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let now = {
            let _one = LOCK.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(m) = muted() { switch(!m); }
            muted()
        };
        let _ = app.emit("mic-muted", now);
    });
}

#[tauri::command]
pub fn mic_toggle(app: AppHandle) {
    toggle(&app);
}

#[cfg(test)]
mod tests {
    use super::{after_opening, targets, Microphone};

    #[test]
    fn unmuting_leaves_the_users_own_mute_alone() {
        let d = |id: &str, muted, default| Microphone { id: id.into(), muted, default };
        let devices = [d("headset", false, true), d("webcam", true, false)];
        assert_eq!(targets(&devices, true, &[]), vec![0]);
        let devices = [d("headset", true, true), d("webcam", true, false)];
        assert_eq!(targets(&devices, false, &["headset".into()]), vec![0]);
        // Muted by the user: only the default opens.
        assert_eq!(targets(&devices, false, &[]), vec![0]);
        assert_eq!(targets(&devices, false, &["gone".into()]), vec![0]);
    }

    #[test]
    fn an_unplugged_microphone_is_remembered() {
        let ours = ["headset".to_string(), "usb".to_string()];
        assert_eq!(after_opening(&ours, &["headset".into()], true), vec!["?usb"]);
        assert_eq!(after_opening(&ours, &["headset".into()], false), vec!["usb"]);
    }
}
