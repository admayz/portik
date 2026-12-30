use serde::Serialize;
use windows::core::{GUID, HSTRING, PCWSTR};
use windows::Win32::Foundation::HANDLE;
use windows::Win32::NetworkManagement::WiFi::{
    dot11_BSS_type_infrastructure, wlan_connection_mode_profile, DOT11_AUTH_ALGO_WPA3_SAE, WlanCloseHandle, WlanConnect, WlanDeleteProfile,
    WlanDisconnect, WlanEnumInterfaces, WlanFreeMemory, WlanGetAvailableNetworkList, WlanOpenHandle, WlanScan,
    WlanSetProfile, DOT11_SSID, WLAN_AVAILABLE_NETWORK_LIST, WLAN_CONNECTION_PARAMETERS, WLAN_INTERFACE_INFO_LIST,
};

const NETWORK_CONNECTED: u32 = 0x1;
const NETWORK_HAS_PROFILE: u32 = 0x2;

#[derive(Serialize, Clone)]
pub struct WifiNetwork {
    ssid: String,
    signal: u32,
    secured: bool,
    connected: bool,
    known: bool,
    #[serde(skip)]
    sae: bool,
}

#[derive(Serialize)]
pub struct BluetoothDeviceInfo {
    id: String,
    name: String,
    connected: bool,
    battery: Option<u8>,
    kind: &'static str,
    low_energy: bool,
}

struct Wlan {
    handle: HANDLE,
    interface: GUID,
}

impl Wlan {
    fn open() -> Result<Self, String> {
        unsafe {
            let mut negotiated = 0u32;
            let mut handle = HANDLE::default();
            if WlanOpenHandle(2, None, &mut negotiated, &mut handle) != 0 {
                return Err("Wi-Fi is not available on this PC".into());
            }
            let mut list: *mut WLAN_INTERFACE_INFO_LIST = std::ptr::null_mut();
            let status = WlanEnumInterfaces(handle, None, &mut list);
            let interface = if status == 0 && !list.is_null() && (*list).dwNumberOfItems > 0 {
                Some((*list).InterfaceInfo[0].InterfaceGuid)
            } else {
                None
            };
            if !list.is_null() {
                WlanFreeMemory(list as *const _);
            }
            match interface {
                Some(interface) => Ok(Wlan { handle, interface }),
                None => {
                    WlanCloseHandle(handle, None);
                    Err("No Wi-Fi adapter found".into())
                }
            }
        }
    }
}

impl Drop for Wlan {
    fn drop(&mut self) {
        unsafe { WlanCloseHandle(self.handle, None) };
    }
}

pub(crate) fn ssid_to_string(ssid: &DOT11_SSID) -> String {
    let len = (ssid.uSSIDLength as usize).min(ssid.ucSSID.len());
    String::from_utf8_lossy(&ssid.ucSSID[..len]).into_owned()
}

fn ssid_from_str(name: &str) -> Result<DOT11_SSID, String> {
    let bytes = name.as_bytes();
    if bytes.is_empty() || bytes.len() > 32 {
        return Err("Invalid network name".into());
    }
    let mut ssid = DOT11_SSID { uSSIDLength: bytes.len() as u32, ucSSID: [0; 32] };
    ssid.ucSSID[..bytes.len()].copy_from_slice(bytes);
    Ok(ssid)
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;")
}

fn profile_xml(ssid: &str, password: Option<&str>, sae: bool) -> String {
    let name = xml_escape(ssid);
    // An open network is not rejoined by itself: anyone can copy its name.
    let mode = if password.is_some() { "auto" } else { "manual" };
    let security = match password {
        Some(key) => format!(
            "<authEncryption><authentication>{}</authentication><encryption>AES</encryption><useOneX>false</useOneX></authEncryption>\
             <sharedKey><keyType>passPhrase</keyType><protected>false</protected><keyMaterial>{}</keyMaterial></sharedKey>",
            if sae { "WPA3SAE" } else { "WPA2PSK" },
            xml_escape(key)
        ),
        None => "<authEncryption><authentication>open</authentication><encryption>none</encryption><useOneX>false</useOneX></authEncryption>".to_string(),
    };
    format!(
        "<?xml version=\"1.0\"?><WLANProfile xmlns=\"http://www.microsoft.com/networking/WLAN/profile/v1\">\
         <name>{name}</name><SSIDConfig><SSID><name>{name}</name></SSID></SSIDConfig>\
         <connectionType>ESS</connectionType><connectionMode>{mode}</connectionMode>\
         <MSM><security>{security}</security></MSM></WLANProfile>"
    )
}

fn scan_networks() -> Result<Vec<WifiNetwork>, String> {
    let wlan = Wlan::open()?;
    unsafe {
        let _ = WlanScan(wlan.handle, &wlan.interface, None, None, None);
        let mut list: *mut WLAN_AVAILABLE_NETWORK_LIST = std::ptr::null_mut();
        if WlanGetAvailableNetworkList(wlan.handle, &wlan.interface, 0, None, &mut list) != 0 || list.is_null() {
            return Err("Could not read the network list".into());
        }
        let entries = std::slice::from_raw_parts((*list).Network.as_ptr(), (*list).dwNumberOfItems as usize);
        let mut networks: Vec<WifiNetwork> = Vec::new();
        for entry in entries {
            let ssid = ssid_to_string(&entry.dot11Ssid);
            if ssid.is_empty() {
                continue;
            }
            let network = WifiNetwork {
                ssid,
                signal: entry.wlanSignalQuality,
                secured: entry.bSecurityEnabled.as_bool(),
                connected: entry.dwFlags & NETWORK_CONNECTED != 0,
                known: entry.dwFlags & NETWORK_HAS_PROFILE != 0,
                sae: entry.dot11DefaultAuthAlgorithm == DOT11_AUTH_ALGO_WPA3_SAE,
            };
            match networks.iter_mut().find(|n| n.ssid == network.ssid) {
                Some(existing) => {
                    existing.connected |= network.connected;
                    existing.known |= network.known;
                    existing.sae |= network.sae;
                    existing.signal = existing.signal.max(network.signal);
                }
                None => networks.push(network),
            }
        }
        WlanFreeMemory(list as *const _);
        networks.sort_by(|a, b| b.connected.cmp(&a.connected).then(b.known.cmp(&a.known)).then(b.signal.cmp(&a.signal)));
        Ok(networks)
    }
}

fn connect_network(ssid: &str, password: Option<&str>) -> Result<(), String> {
    let wlan = Wlan::open()?;
    let mut dot11 = ssid_from_str(ssid)?;
    let networks = scan_networks()?;
    let known = networks.iter().any(|n| n.ssid == ssid && n.known);
    let sae = networks.iter().any(|n| n.ssid == ssid && n.sae);
    unsafe {
        let profile_name = wide(ssid);
        if !known || password.is_some() {
            let secured = password.is_some();
            let xml = wide(&profile_xml(ssid, if secured { password } else { None }, sae));
            let mut reason = 0u32;
            let status = WlanSetProfile(wlan.handle, &wlan.interface, 0, PCWSTR(xml.as_ptr()), None, true, None, &mut reason);
            if status != 0 {
                return Err("Windows rejected this network's settings".into());
            }
        }
        let params = WLAN_CONNECTION_PARAMETERS {
            wlanConnectionMode: wlan_connection_mode_profile,
            strProfile: PCWSTR(profile_name.as_ptr()),
            pDot11Ssid: &mut dot11,
            pDesiredBssidList: std::ptr::null_mut(),
            dot11BssType: dot11_BSS_type_infrastructure,
            dwFlags: 0,
        };
        if WlanConnect(wlan.handle, &wlan.interface, &params, None) != 0 {
            return Err("Could not start the connection".into());
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn wifi_scan() -> Result<Vec<WifiNetwork>, String> {
    tauri::async_runtime::spawn_blocking(scan_networks).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn wifi_connect(ssid: String, password: Option<String>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || connect_network(&ssid, password.as_deref().filter(|p| !p.is_empty())))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn wifi_disconnect() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(|| {
        let wlan = Wlan::open()?;
        if unsafe { WlanDisconnect(wlan.handle, &wlan.interface, None) } != 0 {
            return Err("Could not disconnect".to_string());
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn wifi_forget(ssid: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let wlan = Wlan::open()?;
        let name = wide(&ssid);
        if unsafe { WlanDeleteProfile(wlan.handle, &wlan.interface, PCWSTR(name.as_ptr()), None) } != 0 {
            return Err("Could not forget this network".to_string());
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn wifi_needs_sign_in() -> bool {
    use windows::Networking::Connectivity::{NetworkConnectivityLevel, NetworkInformation};
    tauri::async_runtime::spawn_blocking(|| {
        NetworkInformation::GetInternetConnectionProfile()
            .and_then(|profile| profile.GetNetworkConnectivityLevel())
            .is_ok_and(|level| level == NetworkConnectivityLevel::ConstrainedInternetAccess)
    })
    .await
    .unwrap_or(false)
}

#[tauri::command]
pub fn wifi_open_sign_in(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url("http://www.msftconnecttest.com/redirect", None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn bluetooth_add_device(app: tauri::AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url("ms-settings-connectabledevices:devicediscovery", None::<&str>)
        .map_err(|e| e.to_string())
}

#[derive(Serialize)]
pub struct LanStatus {
    present: bool,
    connected: bool,
    name: String,
}

fn lan_status_sync() -> LanStatus {
    use windows::Win32::NetworkManagement::IpHelper::{
        GetAdaptersAddresses, GAA_FLAG_INCLUDE_GATEWAYS, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER,
        GAA_FLAG_SKIP_MULTICAST, IP_ADAPTER_ADDRESSES_LH,
    };
    use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
    const IF_TYPE_ETHERNET: u32 = 6;
    const VIRTUAL_MARKERS: [&str; 10] =
        ["virtual", "vmware", "hyper-v", "vethernet", "vpn", "tap-", "tunnel", "loopback", "docker", "bluetooth"];
    let none = LanStatus { present: false, connected: false, name: String::new() };
    let flags = GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER | GAA_FLAG_INCLUDE_GATEWAYS;

    unsafe {
        let mut size = 0u32;
        GetAdaptersAddresses(0, flags, None, None, &mut size);
        if size == 0 {
            return none;
        }
        let mut buffer = vec![0u64; (size as usize).div_ceil(8)];
        let first = buffer.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH;
        if GetAdaptersAddresses(0, flags, None, Some(first), &mut size) != 0 {
            return none;
        }

        let mut status = none;
        let mut adapter = first as *const IP_ADAPTER_ADDRESSES_LH;
        while !adapter.is_null() {
            let a = &*adapter;
            let description = a.Description.to_string().unwrap_or_default();
            let lowered = description.to_lowercase();
            if a.IfType == IF_TYPE_ETHERNET
                && a.PhysicalAddressLength > 0
                && !VIRTUAL_MARKERS.iter().any(|marker| lowered.contains(marker))
            {
                status.present = true;
                let has_route = !a.FirstGatewayAddress.is_null();
                if a.OperStatus == IfOperStatusUp && has_route && !status.connected {
                    status.connected = true;
                    status.name = a.FriendlyName.to_string().unwrap_or(description);
                }
            }
            adapter = a.Next;
        }
        status
    }
}

#[tauri::command]
pub async fn get_lan_status() -> LanStatus {
    tauri::async_runtime::spawn_blocking(lan_status_sync)
        .await
        .unwrap_or(LanStatus { present: false, connected: false, name: String::new() })
}

const IF_TYPE_PPP: u32 = 23; // the VPNs set up in Windows; the adapter exists only while connected

fn is_vpn_adapter(kind: u32, description: &str) -> bool {
    const MARKERS: [&str; 12] = [
        "vpn", "fortinet", "wireguard", "wintun", "tap-windows", "openvpn", "anyconnect", "cisco secure client", "globalprotect",
        "pangp", "tailscale", "check point virtual",
    ];
    let description = description.to_lowercase();
    kind == IF_TYPE_PPP || MARKERS.iter().any(|m| description.contains(m))
}

struct Adapter {
    index: u32,
    kind: u32,
    description: String,
    metric: u32,
    /// Its IPv4 networks: address and prefix length.
    networks: Vec<(u32, u8)>,
}

/// An IPv4 route; `cost` is what Windows compares: the route's metric plus its adapter's.
struct Route {
    index: u32,
    to: u32,
    prefix: u8,
    cost: u32,
}

fn in_network(address: u32, network: u32, prefix: u8) -> bool {
    prefix == 0 || (address ^ network) >> (32 - prefix.min(32) as u32) == 0
}

/// Many VPN programs leave their adapter up, with an address, while disconnected. Connected means traffic goes through
/// it: Windows prefers it for the internet, or it leads to networks beyond its own.
fn carries_traffic(adapter: &Adapter, routes: &[Route]) -> bool {
    if adapter.kind == IF_TYPE_PPP {
        return true;
    }
    let cheapest = routes.iter().filter(|r| r.prefix == 0).map(|r| r.cost).min();
    routes.iter().filter(|r| r.index == adapter.index).any(|r| match r.prefix {
        0 => Some(r.cost) == cheapest,
        // Two halves of the internet: how OpenVPN and others go before the default route.
        1 => true,
        _ => {
            let own = adapter.networks.iter().any(|&(network, prefix)| r.prefix >= prefix && in_network(r.to, network, prefix));
            let link_local = in_network(r.to, 0xA9FE_0000, 16);
            let multicast_or_broadcast = r.to >= 0xE000_0000;
            !own && !link_local && !multicast_or_broadcast
        }
    })
}

/// The adapters that are up. OnLinkPrefixLength comes without GAA_FLAG_INCLUDE_PREFIX, which is for the FirstPrefix list.
fn adapters_up() -> Vec<Adapter> {
    use windows::Win32::NetworkManagement::IpHelper::{
        GetAdaptersAddresses, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER, GAA_FLAG_SKIP_MULTICAST, IP_ADAPTER_ADDRESSES_LH,
    };
    use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
    use windows::Win32::Networking::WinSock::{AF_INET, SOCKADDR_IN};
    let flags = GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER;
    let mut adapters = Vec::new();
    unsafe {
        let mut size = 0u32;
        GetAdaptersAddresses(AF_INET.0 as u32, flags, None, None, &mut size);
        if size == 0 {
            return adapters;
        }
        let mut buffer = vec![0u64; (size as usize).div_ceil(8)];
        let first = buffer.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH;
        if GetAdaptersAddresses(AF_INET.0 as u32, flags, None, Some(first), &mut size) != 0 {
            return adapters;
        }
        let mut adapter = first as *const IP_ADAPTER_ADDRESSES_LH;
        while !adapter.is_null() {
            let a = &*adapter;
            if a.OperStatus == IfOperStatusUp {
                let mut networks = Vec::new();
                let mut address = a.FirstUnicastAddress;
                while !address.is_null() {
                    let socket = (*address).Address.lpSockaddr as *const SOCKADDR_IN;
                    if !socket.is_null() && (*socket).sin_family == AF_INET {
                        networks.push((u32::from_be((*socket).sin_addr.S_un.S_addr), (*address).OnLinkPrefixLength));
                    }
                    address = (*address).Next;
                }
                adapters.push(Adapter {
                    index: a.Anonymous1.Anonymous.IfIndex, kind: a.IfType, description: a.Description.to_string().unwrap_or_default(),
                    metric: a.Ipv4Metric, networks,
                });
            }
            adapter = a.Next;
        }
    }
    adapters
}

fn vpn_connected_sync() -> bool {
    use windows::Win32::NetworkManagement::IpHelper::{FreeMibTable, GetIpForwardTable2, MIB_IPFORWARD_TABLE2};
    use windows::Win32::Networking::WinSock::AF_INET;
    let adapters = adapters_up();
    let mut vpns = adapters.iter().filter(|a| !a.networks.is_empty() && is_vpn_adapter(a.kind, &a.description)).peekable();
    if vpns.peek().is_none() {
        return false;
    }
    let metrics: std::collections::HashMap<u32, u32> = adapters.iter().map(|a| (a.index, a.metric)).collect();
    unsafe {
        let mut table: *mut MIB_IPFORWARD_TABLE2 = std::ptr::null_mut();
        if GetIpForwardTable2(AF_INET, &mut table).is_err() || table.is_null() {
            return false;
        }
        let rows = std::slice::from_raw_parts((*table).Table.as_ptr(), (*table).NumEntries as usize);
        // Routes of adapters that are down stay in the table and don't count.
        let routes: Vec<Route> = rows
            .iter()
            .filter_map(|r| Some(Route {
                index: r.InterfaceIndex,
                to: u32::from_be(r.DestinationPrefix.Prefix.Ipv4.sin_addr.S_un.S_addr),
                prefix: r.DestinationPrefix.PrefixLength,
                cost: metrics.get(&r.InterfaceIndex)?.saturating_add(r.Metric),
            }))
            .collect();
        FreeMibTable(table as *const _);
        vpns.any(|v| carries_traffic(v, &routes))
    }
}

#[tauri::command]
pub async fn vpn_connected() -> bool {
    tauri::async_runtime::spawn_blocking(vpn_connected_sync).await.unwrap_or(false)
}

#[tauri::command]
pub fn open_ethernet_settings() {
    use windows::Win32::UI::Shell::ShellExecuteA;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    unsafe {
        let _ = ShellExecuteA(
            None,
            windows::core::PCSTR(c"open".as_ptr() as *const u8),
            windows::core::PCSTR(c"ms-settings:network-ethernet".as_ptr() as *const u8),
            windows::core::PCSTR::null(),
            windows::core::PCSTR::null(),
            SW_SHOWNORMAL,
        );
    }
}

fn paired_bluetooth_devices() -> Result<Vec<BluetoothDeviceInfo>, String> {
    use crate::bluetooth_audio::address_of;
    use crate::bluetooth_battery::{battery_levels, kind_from_appearance, kind_from_class};
    use windows::Devices::Bluetooth::{BluetoothConnectionStatus, BluetoothDevice, BluetoothLEDevice};
    use windows::Devices::Enumeration::DeviceInformation;
    unsafe {
        let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
    }
    let find = |selector: &HSTRING| -> windows::core::Result<Vec<(HSTRING, String)>> {
        let infos = DeviceInformation::FindAllAsyncAqsFilter(selector)?.get()?;
        Ok((0..infos.Size()?)
            .filter_map(|i| infos.GetAt(i).ok())
            .filter_map(|info| Some((info.Id().ok()?, info.Name().ok()?.to_string())))
            .collect())
    };
    let levels = battery_levels();
    let level_of = |id: &str| address_of(id).and_then(|address| levels.get(&address).copied());

    let mut devices: Vec<BluetoothDeviceInfo> = Vec::new();
    let classic = BluetoothDevice::GetDeviceSelectorFromPairingState(true).and_then(|s| find(&s)).map_err(|e| e.to_string())?;
    for (id, name) in classic {
        let device = BluetoothDevice::FromIdAsync(&id).and_then(|op| op.get()).ok();
        let connected = device.as_ref().and_then(|d| d.ConnectionStatus().ok()) == Some(BluetoothConnectionStatus::Connected);
        let class = device.and_then(|d| d.ClassOfDevice().ok()).and_then(|c| c.RawValue().ok()).unwrap_or(0);
        let id = id.to_string();
        let battery = level_of(&id).filter(|_| connected);
        devices.push(BluetoothDeviceInfo { id, name, connected, battery, kind: kind_from_class(class), low_energy: false });
    }
    let low_energy = BluetoothLEDevice::GetDeviceSelectorFromPairingState(true).and_then(|s| find(&s)).unwrap_or_default();
    for (id, name) in low_energy {
        let address = address_of(&id.to_string());
        if address.is_some() && devices.iter().any(|d| address_of(&d.id) == address) {
            continue;
        }
        let device = BluetoothLEDevice::FromIdAsync(&id).and_then(|op| op.get()).ok();
        let connected = device.as_ref().and_then(|d| d.ConnectionStatus().ok()) == Some(BluetoothConnectionStatus::Connected);
        let appearance = device.and_then(|d| d.Appearance().ok()).and_then(|a| a.RawValue().ok()).unwrap_or(0);
        let id = id.to_string();
        let battery = level_of(&id).filter(|_| connected);
        devices.push(BluetoothDeviceInfo { id, name, connected, battery, kind: kind_from_appearance(appearance), low_energy: true });
    }
    devices.sort_by(|a, b| b.connected.cmp(&a.connected).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(devices)
}

#[tauri::command]
pub async fn bluetooth_devices() -> Result<Vec<BluetoothDeviceInfo>, String> {
    tauri::async_runtime::spawn_blocking(paired_bluetooth_devices).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn bluetooth_unpair(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        use windows::Devices::Enumeration::{DeviceInformation, DeviceUnpairingResultStatus};
        unsafe {
            let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
        }
        let info = DeviceInformation::CreateFromIdAsync(&HSTRING::from(id))
            .and_then(|op| op.get())
            .map_err(|e| e.to_string())?;
        let result = info
            .Pairing()
            .and_then(|pairing| pairing.UnpairAsync())
            .and_then(|op| op.get())
            .map_err(|e| e.to_string())?;
        match result.Status() {
            Ok(DeviceUnpairingResultStatus::Unpaired) | Ok(DeviceUnpairingResultStatus::AlreadyUnpaired) => Ok(()),
            _ => Err("Could not remove this device".to_string()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod vpn_tests {
    use super::*;

    const ETHERNET: u32 = 1;
    const VPN: u32 = 2;

    fn ip(a: u8, b: u8, c: u8, d: u8) -> u32 {
        u32::from_be_bytes([a, b, c, d])
    }

    fn adapter(kind: u32, networks: Vec<(u32, u8)>) -> Adapter {
        Adapter { index: VPN, kind, description: String::new(), metric: 0, networks }
    }

    fn connected(address: u32, prefix: u8, vpn_routes: &[(u32, u8, u32)]) -> bool {
        let mut routes = vec![Route { index: ETHERNET, to: 0, prefix: 0, cost: 25 }, Route { index: ETHERNET, to: ip(192, 168, 1, 0), prefix: 24, cost: 281 }];
        routes.extend(vpn_routes.iter().map(|&(to, prefix, cost)| Route { index: VPN, to, prefix, cost }));
        carries_traffic(&adapter(6, vec![(address, prefix)]), &routes)
    }

    #[test]
    fn an_idle_vpn_adapter_is_not_a_connection() {
        // Only its own network, broadcasts and multicast.
        let own = [(ip(26, 0, 0, 0), 8, 257), (ip(26, 1, 2, 3), 32, 257), (ip(26, 255, 255, 255), 32, 257), (ip(224, 0, 0, 0), 4, 257), (u32::MAX, 32, 257)];
        assert!(!connected(ip(26, 1, 2, 3), 8, &own));
        // A default route that Windows doesn't use, because the real one costs less.
        assert!(!connected(ip(26, 1, 2, 3), 8, &[(0, 0, 9257)]));
        // The address Windows makes up when nobody gives one.
        assert!(!connected(ip(169, 254, 7, 7), 16, &[(ip(169, 254, 0, 0), 16, 257), (ip(169, 254, 7, 7), 32, 257)]));
    }

    #[test]
    fn a_connected_vpn_carries_traffic() {
        assert!(connected(ip(10, 8, 0, 2), 24, &[(0, 0, 5)]));
        assert!(connected(ip(10, 8, 0, 2), 24, &[(0, 1, 257), (ip(128, 0, 0, 0), 1, 257)]));
        assert!(connected(ip(10, 212, 134, 200), 32, &[(ip(172, 16, 0, 0), 12, 257)]));
        assert!(connected(ip(10, 8, 0, 2), 24, &[(ip(10, 0, 0, 0), 8, 257)]));
        assert!(carries_traffic(&adapter(IF_TYPE_PPP, vec![]), &[]));
    }

    #[test]
    fn reading_the_real_adapters_and_routes_works() {
        // GitHub's machines have no VPN.
        if std::env::var_os("GITHUB_ACTIONS").is_some() {
            assert!(!vpn_connected_sync());
            let networks: Vec<_> = adapters_up().into_iter().flat_map(|a| a.networks).collect();
            assert!(!networks.is_empty() && networks.iter().all(|&(_, prefix)| prefix > 0), "{networks:?}");
        }
    }
}
