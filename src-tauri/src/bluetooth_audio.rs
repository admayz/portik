// Windows connects a paired headset or speaker when its audio driver is asked to reconnect.
use std::time::{Duration, Instant};

use windows::Win32::Devices::Bluetooth::{
    BluetoothFindFirstRadio, BluetoothFindNextRadio, BluetoothFindRadioClose, BluetoothGetDeviceInfo,
    BLUETOOTH_DEVICE_INFO, BLUETOOTH_FIND_RADIO_PARAMS,
};
use windows::Win32::Foundation::{CloseHandle, HANDLE};
use windows::Win32::Media::Audio::{
    eAll, IDeviceTopology, IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE, DEVICE_STATEMASK_ALL,
};
use windows::Win32::Media::KernelStreaming::{
    IKsControl, KSIDENTIFIER, KSIDENTIFIER_0, KSIDENTIFIER_0_0, KSPROPERTY_ONESHOT_DISCONNECT,
    KSPROPERTY_ONESHOT_RECONNECT, KSPROPERTY_TYPE_GET, KSPROPSETID_BtAudio,
};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED};

use windows::Win32::System::IO::DeviceIoControl;

use crate::audio_devices::device_name;
use crate::diagnostics::log;

/// From bthioctl.h: ends the link to one device, whatever still uses it.
const IOCTL_BTH_DISCONNECT_DEVICE: u32 = 0x0041_000C;
/// How long the audio driver gets to let go by itself.
const LET_GO: Duration = Duration::from_millis(2000);

/// The driver behind an audio endpoint, when that driver is Bluetooth.
unsafe fn bluetooth_driver(enumerator: &IMMDeviceEnumerator, endpoint: &IMMDevice) -> Option<(String, IKsControl)> {
    let topology: IDeviceTopology = endpoint.Activate(CLSCTX_ALL, None).ok()?;
    let raw = topology.GetConnector(0).ok()?.GetDeviceIdConnectedTo().ok()?;
    let path = String::from_utf16_lossy(raw.as_wide()).to_ascii_lowercase();
    let driver = enumerator.GetDevice(windows::core::PCWSTR(raw.0));
    CoTaskMemFree(Some(raw.0 as *const _));
    if !path.contains("bth") {
        return None;
    }
    Some((path, driver.ok()?.Activate(CLSCTX_ALL, None).ok()?))
}

/// `Bluetooth#Bluetooth<radio>-11:22:33:44:55:66` to `112233445566`.
pub fn address_of(id: &str) -> Option<String> {
    let address = id.rsplit('-').next()?.replace(':', "").to_ascii_lowercase();
    is_address(&address).then_some(address)
}

pub fn is_address(text: &str) -> bool {
    text.len() == 12 && text.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Goes by address, since "AirPods" is also part of "AirPods Pro". Hands-free paths carry none, so those go by name.
fn is_same_device(path: &str, endpoint: &str, name: &str, address: Option<&str>) -> bool {
    match (address, path.split(['#', '&', '_']).find(|part| is_address(part))) {
        (Some(wanted), Some(found)) => wanted == found,
        _ => endpoint.to_lowercase().contains(&name.to_lowercase()),
    }
}

struct Radios(Vec<HANDLE>);

impl Radios {
    fn open() -> Self {
        let params = BLUETOOTH_FIND_RADIO_PARAMS { dwSize: std::mem::size_of::<BLUETOOTH_FIND_RADIO_PARAMS>() as u32 };
        let mut radios = Vec::new();
        unsafe {
            let mut radio = HANDLE::default();
            if let Ok(search) = BluetoothFindFirstRadio(&params, &mut radio) {
                radios.push(radio);
                while BluetoothFindNextRadio(search, &mut radio).is_ok() {
                    radios.push(radio);
                }
                let _ = BluetoothFindRadioClose(search);
            }
        }
        Self(radios)
    }

    fn connected_to(&self, address: u64) -> bool {
        self.0.iter().any(|radio| {
            let mut info = BLUETOOTH_DEVICE_INFO { dwSize: std::mem::size_of::<BLUETOOTH_DEVICE_INFO>() as u32, ..Default::default() };
            info.Address.Anonymous.ullLong = address;
            unsafe { BluetoothGetDeviceInfo(Some(*radio), &mut info) == 0 && info.fConnected.as_bool() }
        })
    }

    fn drop_link(&self, address: u64) -> bool {
        let mut returned = 0u32;
        self.0.iter().any(|radio| unsafe {
            DeviceIoControl(
                *radio,
                IOCTL_BTH_DISCONNECT_DEVICE,
                Some((&address as *const u64).cast()),
                std::mem::size_of::<u64>() as u32,
                None,
                0,
                Some(&mut returned),
                None,
            )
            .inspect_err(|e| log(&format!("bluetooth: the radio could not end the link: {e}")))
            .is_ok()
        })
    }
}

impl Drop for Radios {
    fn drop(&mut self) {
        for radio in &self.0 {
            unsafe {
                let _ = CloseHandle(*radio);
            }
        }
    }
}

/// On a real speaker the audio driver took up to 16 seconds to let go. The radio ends the link sooner.
fn finish_disconnect(address: u64) {
    let radios = Radios::open();
    let start = Instant::now();
    while radios.connected_to(address) {
        if start.elapsed() >= LET_GO {
            if radios.drop_link(address) {
                log("bluetooth: the audio driver kept the link, so the radio ended it");
            }
            return;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    log(&format!("bluetooth: the link ended after {} ms", start.elapsed().as_millis()));
}

/// Asks every audio endpoint of the device. `on_match` runs before each one, as the driver may answer late.
fn ask_driver(address: Option<&str>, name: &str, connect: bool, on_match: impl Fn()) -> Result<bool, String> {
    let verb = if connect { "connect" } else { "disconnect" };
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|e| e.to_string())?;
        let endpoints = enumerator.EnumAudioEndpoints(eAll, DEVICE_STATE(DEVICE_STATEMASK_ALL)).map_err(|e| e.to_string())?;
        let property = KSIDENTIFIER {
            Anonymous: KSIDENTIFIER_0 {
                Anonymous: KSIDENTIFIER_0_0 {
                    Set: KSPROPSETID_BtAudio,
                    Id: if connect { KSPROPERTY_ONESHOT_RECONNECT.0 } else { KSPROPERTY_ONESHOT_DISCONNECT.0 } as u32,
                    Flags: KSPROPERTY_TYPE_GET,
                },
            },
        };
        let mut accepted = false;
        for i in 0..endpoints.GetCount().map_err(|e| e.to_string())? {
            let Ok(endpoint) = endpoints.Item(i) else { continue };
            let Some((path, driver)) = bluetooth_driver(&enumerator, &endpoint) else { continue };
            if !is_same_device(&path, &device_name(&endpoint), name, address) {
                continue;
            }
            on_match();
            let start = Instant::now();
            let mut returned = 0u32;
            let sent = driver.KsProperty(
                &property,
                std::mem::size_of::<KSIDENTIFIER>() as u32,
                std::ptr::null_mut(),
                0,
                &mut returned,
            );
            let ms = start.elapsed().as_millis();
            match &sent {
                Ok(()) => log(&format!("bluetooth: an audio endpoint took {verb} in {ms} ms")),
                Err(e) => log(&format!("bluetooth: an audio endpoint refused to {verb} after {ms} ms: {e}")),
            }
            accepted |= sent.is_ok();
        }
        Ok(accepted)
    }
}

/// False when the device has no Bluetooth audio endpoint.
fn set_link(id: &str, name: &str, connect: bool) -> Result<bool, String> {
    let address = address_of(id);
    let radio_address = address.as_deref().and_then(|a| u64::from_str_radix(a, 16).ok());
    let Some(radio_address) = radio_address.filter(|_| !connect) else {
        return ask_driver(address.as_deref(), name, connect, || {});
    };
    let (found, matched) = std::sync::mpsc::channel();
    let name = name.to_string();
    std::thread::spawn(move || {
        let asked = ask_driver(address.as_deref(), &name, false, || {
            let _ = found.send(());
        });
        if let Err(e) = asked {
            log(&format!("bluetooth: could not ask the audio driver: {e}"));
        }
    });
    if matched.recv().is_err() {
        return Ok(false);
    }
    finish_disconnect(radio_address);
    Ok(true)
}

#[tauri::command]
pub async fn bluetooth_set_connected(id: String, name: String, connected: bool) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || set_link(&id, &name, connected))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_device_is_not_mistaken_for_one_with_a_longer_name() {
        let pro = r"{2}.\\?\bthenum#{0000110b-0000-1000-8000-00805f9b34fb}_localmfg&0002#a&1&0&aabbccddeeff_c00000000#{6994ad04-93ef-11d0-a3cc-00a0c9223196}\src";
        let airpods = address_of("Bluetooth#Bluetooth00:11:22:33:44:55-11:22:33:44:55:66");
        let airpods_pro = address_of("Bluetooth#Bluetooth00:11:22:33:44:55-aa:bb:cc:dd:ee:ff");
        assert!(!is_same_device(pro, "Headphones (AirPods Pro)", "AirPods", airpods.as_deref()));
        assert!(is_same_device(pro, "Renamed", "AirPods Pro", airpods_pro.as_deref()));
        assert!(is_same_device(r"{2}.\\?\bthhfenum#bthhfpaudio#a&1&0&97", "Headset (AirPods Pro)", "AirPods Pro", airpods_pro.as_deref()));
    }
}
