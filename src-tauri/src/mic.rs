//! One switch for every microphone: the shortcut, the tools page and the phone all come through here.

use std::sync::Mutex;
use tauri::{AppHandle, Emitter};
use windows::Win32::Media::Audio::{eCapture, Endpoints::IAudioEndpointVolume, IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE_ACTIVE};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED};

/// The microphones Portik muted itself, so that switching back leaves the ones the user had muted alone.
static OURS: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// Which devices to set, given each one's (id, muted). Muting takes the live ones; unmuting takes those Portik
/// muted, or all of them when none of those is here any more.
fn targets(devices: &[(String, bool)], mute: bool, ours: &[String]) -> Vec<usize> {
    let pick = |want: &dyn Fn(&(String, bool)) -> bool| devices.iter().enumerate().filter(|(_, d)| want(d)).map(|(i, _)| i).collect::<Vec<_>>();
    if mute {
        return pick(&|d| !d.1);
    }
    let mine = pick(&|d| ours.contains(&d.0));
    if mine.is_empty() { pick(&|_| true) } else { mine }
}

/// Runs f with every active microphone as (id, muted) and its volume control. None when there is no microphone.
fn with_microphones<T>(f: impl FnOnce(&[(String, bool)], &[IAudioEndpointVolume]) -> Option<T>) -> Option<T> {
    unsafe {
        let com = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let result = (|| {
            let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
            let list = all.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE).ok()?;
            let (mut devices, mut controls) = (Vec::new(), Vec::new());
            for i in 0..list.GetCount().ok()? {
                let Ok(device) = list.Item(i) else { continue };
                let Ok(control) = device.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None) else { continue };
                let Ok(id) = device.GetId() else { continue };
                let name = id.to_string().unwrap_or_default();
                CoTaskMemFree(Some(id.0 as _));
                devices.push((name, control.GetMute().is_ok_and(|m| m.as_bool())));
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
    with_microphones(|devices, _| Some(devices.iter().all(|d| d.1)))
}

/// Mutes or unmutes; true when every device took it.
pub fn set(mute: bool) -> bool {
    let mut ours = OURS.lock().unwrap_or_else(|e| e.into_inner());
    with_microphones(|devices, controls| {
        for i in targets(devices, mute, &ours) {
            unsafe { controls[i].SetMute(mute, std::ptr::null()) }.ok()?;
            if mute { ours.push(devices[i].0.clone()); }
        }
        if !mute { ours.clear(); }
        Some(())
    })
    .is_some()
}

/// Flips the switch and tells the notch what it is now (null: no microphone, or Windows refused).
pub fn toggle(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let now = muted().and_then(|m| set(!m).then_some(!m));
        let _ = app.emit("mic-muted", now);
    });
}

#[tauri::command]
pub fn mic_toggle(app: AppHandle) {
    toggle(&app);
}

#[cfg(test)]
mod tests {
    use super::targets;

    #[test]
    fn unmuting_leaves_the_users_own_mute_alone() {
        let d = |id: &str, muted| (id.to_string(), muted);
        let devices = [d("headset", false), d("webcam", true)];
        assert_eq!(targets(&devices, true, &[]), vec![0]);
        let devices = [d("headset", true), d("webcam", true)];
        assert_eq!(targets(&devices, false, &["headset".into()]), vec![0]);
        // Muted elsewhere, or the device we muted is gone: unmute everything.
        assert_eq!(targets(&devices, false, &["gone".into()]), vec![0, 1]);
    }
}
