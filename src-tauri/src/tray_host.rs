//! Portik's own list of the tray icons. Windows gives no way to read them, so while the taskbar is hidden Portik stands
//! in front of it: programs send their icons to the first window of class `Shell_TrayWnd`, which is ours. Every message
//! goes on to Explorer unchanged and Explorer's answer goes back, so nothing is lost when Portik closes.
//! The window has a thread of its own: a program that adds an icon waits for the answer.
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicIsize, AtomicU32, Ordering};
use std::sync::{Mutex, MutexGuard};
use windows::core::w;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::System::DataExchange::COPYDATASTRUCT;
use windows::Win32::UI::Accessibility::SetWinEventHook;
use windows::Win32::UI::WindowsAndMessaging::{
    EVENT_OBJECT_REORDER, EVENT_OBJECT_SHOW, OBJID_CLIENT, OBJID_WINDOW, WINEVENT_OUTOFCONTEXT,
    AllowSetForegroundWindow, ChangeWindowMessageFilterEx, CopyIcon, CreateWindowExW, DefWindowProcW, DestroyIcon, DispatchMessageW,
    FindWindowExW, FindWindowW, GetCursorPos, GetMessageW, GetWindowRect, GetWindowThreadProcessId, InSendMessage, IsWindow, KillTimer,
    PostMessageW, RegisterClassW, RegisterWindowMessageW, SendMessageTimeoutW, SendNotifyMessageW, SetTimer, SetWindowPos, HICON,
    HWND_BROADCAST, HWND_TOPMOST, MSG, MSGFLT_ALLOW, SMTO_ABORTIFHUNG, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
    WM_COMMAND, WM_CONTEXTMENU, WM_COPYDATA, WM_LBUTTONDBLCLK, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MBUTTONDOWN, WM_MBUTTONUP,
    WM_MOUSEMOVE, WM_RBUTTONDOWN, WM_RBUTTONUP, WM_SYSCOMMAND, WM_TIMER, WM_USER, WNDCLASSW, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP,
};

const TRAY_MAGIC: u32 = 0x3475_3423;
const NIM_ADD: u32 = 0;
const NIM_MODIFY: u32 = 1;
const NIM_DELETE: u32 = 2;
const NIM_SETVERSION: u32 = 4;
const NIF_MESSAGE: u32 = 0x01;
const NIF_ICON: u32 = 0x02;
const NIF_TIP: u32 = 0x04;
const NIF_STATE: u32 = 0x08;
const NIF_GUID: u32 = 0x20;
const NIS_HIDDEN: u32 = 0x01;
const NIN_SELECT: u32 = WM_USER;

const RAISE_TIMER: usize = 1;
const ANNOUNCE_TIMER: usize = 2;
const RAISE_SOON_TIMER: usize = 3;
const MISSING_TIMER: usize = 4;

static HOST: AtomicIsize = AtomicIsize::new(0);
static OWN_ANNOUNCEMENT: AtomicBool = AtomicBool::new(false);
/// Until then programs add icons that Explorer already has, because they were asked to.
static ANNOUNCED_UNTIL: AtomicI64 = AtomicI64::new(0);
static TASKBAR_CREATED: AtomicU32 = AtomicU32::new(0);
static TRAY: Mutex<Tray> = Mutex::new(Tray { icons: Vec::new(), next_id: 1, clicked: None });

fn tray() -> MutexGuard<'static, Tray> {
    TRAY.lock().unwrap_or_else(|e| e.into_inner())
}

/// What a program says about its icon. Offsets are those of the message, which is the same for 32 and 64 bit programs.
#[derive(Debug, Clone, Default, PartialEq)]
struct Notice {
    message: u32,
    hwnd: isize,
    uid: u32,
    flags: u32,
    callback: u32,
    icon: isize,
    tip: String,
    state: u32,
    state_mask: u32,
    version: u32,
    guid: Option<[u8; 16]>,
}

fn u32_at(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(data.get(at..at + 4)?.try_into().ok()?))
}

/// Handles travel as 32 bits, also those of 64 bit programs.
fn handle_at(data: &[u8], at: usize) -> Option<isize> {
    Some(u32_at(data, at)? as i32 as isize)
}

fn parse_notice(data: &[u8]) -> Option<Notice> {
    if u32_at(data, 0)? != TRAY_MAGIC {
        return None;
    }
    const NID: usize = 8;
    let flags = u32_at(data, NID + 12)?;
    // Programs built for old Windows versions send a shorter message, without the later fields.
    let tip = data.get(NID + 24..).unwrap_or_default();
    let tip: Vec<u16> = tip.chunks_exact(2).take(128).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|&c| c != 0).collect();
    let guid = data.get(NID + 936..NID + 952).and_then(|g| <[u8; 16]>::try_from(g).ok());
    Some(Notice {
        message: u32_at(data, 4)?,
        hwnd: handle_at(data, NID + 4)?,
        uid: u32_at(data, NID + 8)?,
        flags,
        callback: u32_at(data, NID + 16)?,
        icon: handle_at(data, NID + 20)?,
        tip: String::from_utf16_lossy(&tip),
        state: u32_at(data, NID + 280).unwrap_or(0),
        state_mask: u32_at(data, NID + 284).unwrap_or(0),
        version: u32_at(data, NID + 800).unwrap_or(0),
        guid: guid.filter(|g| flags & NIF_GUID != 0 && *g != [0; 16]),
    })
}

/// A copy of a program's icon: the program may destroy its own as soon as it has an answer.
struct OwnIcon(isize);

impl OwnIcon {
    fn copy(icon: isize) -> Option<Self> {
        unsafe { CopyIcon(HICON(icon as *mut _)) }.ok().map(|i| Self(i.0 as isize))
    }
}

impl Drop for OwnIcon {
    fn drop(&mut self) {
        unsafe { let _ = DestroyIcon(HICON(self.0 as *mut _)); }
    }
}

struct TrayIcon {
    id: u32,
    hwnd: isize,
    uid: u32,
    guid: Option<[u8; 16]>,
    callback: u32,
    version: u32,
    tip: String,
    hidden: bool,
    icon: Option<OwnIcon>,
    /// Goes up with every new picture, so a slow conversion can't store an old one.
    picture_no: u32,
    picture: Option<String>,
}

impl TrayIcon {
    fn shows(&self) -> bool {
        !self.hidden && self.callback != 0 && self.icon.is_some()
    }
}

struct Tray {
    icons: Vec<TrayIcon>,
    next_id: u32,
    /// The icon clicked last and where: programs ask for their icon's place to open their window next to it.
    clicked: Option<(u32, RECT)>,
}

impl Tray {
    fn position(&self, hwnd: isize, uid: u32, guid: Option<[u8; 16]>) -> Option<usize> {
        match guid {
            Some(_) => self.icons.iter().position(|i| i.guid == guid),
            None => self.icons.iter().position(|i| i.hwnd == hwnd && i.uid == uid),
        }
    }

    fn apply(&mut self, n: &Notice) {
        let at = self.position(n.hwnd, n.uid, n.guid);
        match n.message {
            NIM_DELETE => {
                if let Some(at) = at { self.icons.remove(at); }
            }
            NIM_SETVERSION => {
                if let Some(at) = at { self.icons[at].version = n.version; }
            }
            // A change to an unknown icon is one that was there before Portik and didn't answer the call to come again.
            NIM_ADD | NIM_MODIFY => {
                let at = match at {
                    Some(at) => at,
                    None if n.hwnd != 0 => {
                        self.icons.push(TrayIcon {
                            id: self.next_id, hwnd: n.hwnd, uid: n.uid, guid: n.guid, callback: 0, version: 0, tip: String::new(),
                            hidden: false, icon: None, picture_no: 0, picture: None,
                        });
                        self.next_id += 1;
                        self.icons.len() - 1
                    }
                    None => return,
                };
                let icon = &mut self.icons[at];
                if n.message == NIM_ADD && (icon.hwnd, icon.uid) != (n.hwnd, n.uid) {
                    // The same program after a restart has another window. An icon added again as it was keeps its version, as in Explorer.
                    (icon.hwnd, icon.uid, icon.version) = (n.hwnd, n.uid, 0);
                }
                if n.flags & NIF_MESSAGE != 0 { icon.callback = n.callback; }
                if n.flags & NIF_TIP != 0 { icon.tip = n.tip.trim().to_string(); }
                if n.flags & NIF_STATE != 0 && n.state_mask & NIS_HIDDEN != 0 { icon.hidden = n.state & NIS_HIDDEN != 0; }
                if n.flags & NIF_ICON != 0 {
                    icon.icon = OwnIcon::copy(n.icon);
                    icon.picture_no = icon.picture_no.wrapping_add(1);
                    icon.picture = None;
                }
            }
            _ => {}
        }
    }
}

/// Explorer's taskbar. A plain search for the class finds the window of this module first.
pub fn explorer_taskbar() -> Option<HWND> {
    let mut previous = None;
    loop {
        let hwnd = unsafe { FindWindowExW(None, previous, w!("Shell_TrayWnd"), None) }.ok().filter(|h| !h.0.is_null())?;
        let mut pid = 0u32;
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        if pid != std::process::id() {
            return Some(hwnd);
        }
        previous = Some(hwnd);
    }
}

/// Explorer's answer, or 0 when it has none.
fn forward(msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    let Some(explorer) = explorer_taskbar() else { return LRESULT(0) };
    unsafe {
        if msg != WM_COPYDATA && !InSendMessage().as_bool() {
            let _ = PostMessageW(Some(explorer), msg, wparam, lparam);
            return LRESULT(0);
        }
        let mut answer = 0usize;
        SendMessageTimeoutW(explorer, msg, wparam, lparam, SMTO_ABORTIFHUNG, 3000, Some(&mut answer));
        LRESULT(answer as isize)
    }
}

unsafe fn on_copy_data(wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    let Some(copy) = (lparam.0 as *const COPYDATASTRUCT).as_ref() else { return LRESULT(0) };
    let data: &[u8] = if copy.lpData.is_null() { &[] } else { std::slice::from_raw_parts(copy.lpData as *const u8, copy.cbData as usize) };
    match copy.dwData {
        1 => {
            let Some(notice) = parse_notice(data) else { return forward(WM_COPYDATA, wparam, lparam) };
            // Before Explorer has it, because the icon's owner waits anyway and its picture is there for sure.
            let known = tray().position(notice.hwnd, notice.uid, notice.guid).is_some();
            let mut answer = forward(WM_COPYDATA, wparam, lparam);
            let asked = crate::utils::get_now_ms() < ANNOUNCED_UNTIL.load(Ordering::Relaxed);
            if answer.0 == 0 && notice.message == NIM_ADD && (asked || !known) {
                // Explorer refuses an icon it has. The program was asked to add it again and would take that for a failure.
                let mut again = data.to_vec();
                again[4..8].copy_from_slice(&NIM_MODIFY.to_le_bytes());
                let copy = COPYDATASTRUCT { dwData: 1, cbData: copy.cbData, lpData: again.as_mut_ptr() as *mut _ };
                answer = forward(WM_COPYDATA, wparam, LPARAM(&copy as *const _ as isize));
            }
            if answer.0 != 0 || notice.message == NIM_DELETE {
                tray().apply(&notice);
            }
            answer
        }
        3 => clicked_place(data).unwrap_or_else(|| forward(WM_COPYDATA, wparam, lparam)),
        _ => forward(WM_COPYDATA, wparam, lparam),
    }
}

/// The answer to "where is my icon": the top left corner for question 1, the bottom right one for question 2.
fn clicked_place(data: &[u8]) -> Option<LRESULT> {
    let guid = data.get(24..40).and_then(|g| <[u8; 16]>::try_from(g).ok()).filter(|g| *g != [0; 16]);
    let (hwnd, uid) = (handle_at(data, 16)?, u32_at(data, 20)?);
    let tray = tray();
    let (id, r) = tray.clicked?;
    let at = tray.position(hwnd, uid, guid)?;
    if tray.icons[at].id != id {
        return None;
    }
    let (x, y) = match u32_at(data, 4)? {
        1 => (r.left, r.top),
        2 => (r.right, r.bottom),
        _ => return None,
    };
    Some(LRESULT(pack(x, y) as isize))
}

fn pack(low: i32, high: i32) -> u32 {
    (low as u16 as u32) | ((high as u16 as u32) << 16)
}

/// Stays above Explorer's taskbar in the window order, and the same size for programs that ask where the taskbar is.
unsafe fn raise(host: HWND) {
    if FindWindowW(w!("Shell_TrayWnd"), None).ok() != Some(host) {
        let _ = SetWindowPos(host, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }
    let (mut ours, mut theirs) = (RECT::default(), RECT::default());
    if let Some(explorer) = explorer_taskbar() {
        if GetWindowRect(host, &mut ours).is_ok() && GetWindowRect(explorer, &mut theirs).is_ok() && ours != theirs {
            let _ = SetWindowPos(host, None, theirs.left, theirs.top, theirs.right - theirs.left, theirs.bottom - theirs.top, SWP_NOZORDER | SWP_NOACTIVATE);
        }
    }
}

/// Explorer's taskbar came above our window, by being shown or raised: an icon added now would go past Portik. The wait
/// joins the events of one change, and keeps two programs that both want the first place from taking turns nonstop.
unsafe extern "system" fn on_order_change(
    _: windows::Win32::UI::Accessibility::HWINEVENTHOOK, _: u32, _: HWND, object: i32, _: i32, _: u32, _: u32,
) {
    // The windows of the desktop, not the parts inside one.
    if object != OBJID_WINDOW.0 && object != OBJID_CLIENT.0 {
        return;
    }
    let host = HWND(HOST.load(Ordering::SeqCst) as *mut _);
    if !host.0.is_null() && FindWindowW(w!("Shell_TrayWnd"), None).ok() != Some(host) {
        SetTimer(Some(host), RAISE_SOON_TIMER, 10, None);
    }
}

unsafe extern "system" fn host_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match msg {
        WM_COPYDATA => on_copy_data(wparam, lparam),
        WM_TIMER if wparam.0 == RAISE_TIMER => {
            raise(hwnd);
            crate::taskbar_progress::stand_in();
            LRESULT(0)
        }
        WM_TIMER if wparam.0 == RAISE_SOON_TIMER => {
            let _ = KillTimer(Some(hwnd), RAISE_SOON_TIMER);
            raise(hwnd);
            LRESULT(0)
        }
        WM_TIMER if wparam.0 == MISSING_TIMER => {
            let _ = KillTimer(Some(hwnd), MISSING_TIMER);
            crate::tray_missing::refresh();
            LRESULT(0)
        }
        WM_TIMER if wparam.0 == ANNOUNCE_TIMER => {
            let _ = KillTimer(Some(hwnd), ANNOUNCE_TIMER);
            raise(hwnd);
            ANNOUNCED_UNTIL.store(crate::utils::get_now_ms() + 15_000, Ordering::Relaxed);
            OWN_ANNOUNCEMENT.store(true, Ordering::Relaxed);
            let _ = SendNotifyMessageW(HWND_BROADCAST, TASKBAR_CREATED.load(Ordering::Relaxed), WPARAM(0), LPARAM(0));
            SetTimer(Some(hwnd), MISSING_TIMER, 6000, None);
            LRESULT(0)
        }
        _ if msg == TASKBAR_CREATED.load(Ordering::Relaxed) && msg != 0 => {
            if !OWN_ANNOUNCEMENT.swap(false, Ordering::Relaxed) {
                // Explorer started again, above us: some icons went straight to it.
                raise(hwnd);
                SetTimer(Some(hwnd), ANNOUNCE_TIMER, 4000, None);
            }
            LRESULT(0)
        }
        // What other programs tell the taskbar, such as "show the desktop".
        WM_COMMAND | WM_SYSCOMMAND | WM_USER.. => forward(msg, wparam, lparam),
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

/// Starts with the first hiding of the taskbar and stays until Portik closes.
pub fn start() {
    static STARTED: std::sync::Once = std::sync::Once::new();
    STARTED.call_once(|| {
        let _ = std::thread::Builder::new().name("tray-host".into()).spawn(|| unsafe {
            if let Err(e) = run() {
                crate::diagnostics::log(&format!("tray host: not running, {e}"));
            }
            HOST.store(0, Ordering::SeqCst);
        });
    });
}

unsafe fn run() -> windows::core::Result<()> {
    TASKBAR_CREATED.store(RegisterWindowMessageW(w!("TaskbarCreated")), Ordering::Relaxed);
    let instance = windows::Win32::System::LibraryLoader::GetModuleHandleW(None)?.into();
    let class = WNDCLASSW { lpfnWndProc: Some(host_proc), hInstance: instance, lpszClassName: w!("Shell_TrayWnd"), ..Default::default() };
    if RegisterClassW(&class) == 0 {
        return Err(windows::core::Error::from_win32());
    }
    let host = CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_TOPMOST, w!("Shell_TrayWnd"), None, WS_POPUP, 0, 0, 0, 0, None, None, Some(instance), None)?;
    // With Portik run as administrator, ordinary programs could not reach the window otherwise.
    for msg in [WM_COPYDATA, TASKBAR_CREATED.load(Ordering::Relaxed)] {
        let _ = ChangeWindowMessageFilterEx(host, msg, MSGFLT_ALLOW, None);
    }
    raise(host);
    if let Err(e) = crate::taskbar_progress::start(host) {
        crate::diagnostics::log(&format!("taskbar progress: not running, {e}"));
    }
    SetTimer(Some(host), RAISE_TIMER, 1000, None);
    SetTimer(Some(host), ANNOUNCE_TIMER, 1500, None);
    HOST.store(host.0 as isize, Ordering::SeqCst);
    SetWinEventHook(EVENT_OBJECT_SHOW, EVENT_OBJECT_REORDER, None, Some(on_order_change), 0, 0, WINEVENT_OUTOFCONTEXT);
    crate::diagnostics::log("tray host: running");

    let mut msg = MSG::default();
    while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
        DispatchMessageW(&msg);
    }
    Ok(())
}

pub fn is_running() -> bool {
    HOST.load(Ordering::SeqCst) != 0
}

pub fn has_icons() -> bool {
    is_running() && tray().icons.iter().any(|i| i.shows() && unsafe { IsWindow(Some(HWND(i.hwnd as *mut _))) }.as_bool())
}

/// Whether the list shows this icon.
pub fn has(hwnd: isize, uid: u32, guid: Option<[u8; 16]>) -> bool {
    let tray = tray();
    tray.position(hwnd, uid, guid).is_some_and(|at| tray.icons[at].shows())
}

/// Asks single windows to add their icons again.
pub fn ask_again(windows: &[isize]) {
    ANNOUNCED_UNTIL.store(crate::utils::get_now_ms() + 15_000, Ordering::Relaxed);
    for &hwnd in windows {
        let _ = unsafe { PostMessageW(Some(HWND(hwnd as *mut _)), TASKBAR_CREATED.load(Ordering::Relaxed), WPARAM(0), LPARAM(0)) };
    }
}

#[derive(serde::Serialize)]
pub struct TrayItem {
    /// False for an icon that only Explorer can click.
    reachable: bool,
    id: u32,
    name: String,
    icon: Option<String>,
}

fn list() -> Vec<TrayItem> {
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
    unsafe { let _ = CoInitializeEx(None, COINIT_MULTITHREADED); }
    let fresh: Vec<(u32, u32, OwnIcon)> = {
        let mut tray = tray();
        tray.icons.retain(|i| unsafe { IsWindow(Some(HWND(i.hwnd as *mut _))) }.as_bool());
        // Copies, so converting doesn't keep the programs waiting.
        tray.icons.iter().filter(|i| i.picture.is_none()).filter_map(|i| Some((i.id, i.picture_no, OwnIcon::copy(i.icon.as_ref()?.0)?))).collect()
    };
    let pictures: Vec<_> = fresh
        .into_iter()
        .map(|(id, no, icon)| (id, no, unsafe { crate::utils::icon_to_png(HICON(icon.0 as *mut _)) }.map(|png| crate::utils::png_data_url(&png))))
        .collect();
    let items: Vec<(u32, isize, String, Option<String>)> = {
        let mut tray = tray();
        for (id, no, picture) in pictures {
            if let Some(icon) = tray.icons.iter_mut().find(|i| i.id == id && i.picture_no == no) { icon.picture = picture; }
        }
        tray.icons
            .iter()
            .filter(|i| i.shows())
            .map(|i| (i.id, i.hwnd, i.tip.clone(), i.picture.clone()))
            .collect()
    };
    let name = |hwnd: isize, tip: String| if tip.is_empty() { crate::commands::window_program_name(hwnd) } else { tip };
    let known = items.into_iter().map(|(id, hwnd, tip, icon)| TrayItem { reachable: true, id, name: name(hwnd, tip), icon });
    let missing = crate::tray_missing::found().into_iter().filter(|m| !has(m.hwnd, m.uid, m.guid)).map(|m| TrayItem {
        reachable: false,
        // Numbers of their own, the same every time.
        id: 0x8000_0000 | (m.hwnd as u32).rotate_left(8) ^ m.uid ^ m.guid.map_or(0, |g| u32::from_le_bytes([g[0], g[1], g[2], g[3]])),
        name: name(m.hwnd, m.tip),
        icon: Some(m.picture),
    });
    let all = known.chain(missing).collect();
    crate::tray_missing::refresh();
    all
}

/// None while Portik doesn't have the icons, so the caller opens Windows' own list.
#[tauri::command]
pub async fn tray_list() -> Option<Vec<TrayItem>> {
    if !is_running() {
        return None;
    }
    tauri::async_runtime::spawn_blocking(list).await.ok()
}

/// The messages of a click, in Explorer's order.
fn click_messages(button: &str, version: u32) -> Vec<u32> {
    let (mut messages, after) = match button {
        "right" => (vec![WM_RBUTTONDOWN, WM_RBUTTONUP], Some(WM_CONTEXTMENU)),
        "middle" => (vec![WM_MBUTTONDOWN, WM_MBUTTONUP], None),
        "double" => (vec![WM_LBUTTONDBLCLK, WM_LBUTTONUP], None),
        _ => (vec![WM_LBUTTONDOWN, WM_LBUTTONUP], Some(NIN_SELECT)),
    };
    messages.extend(after.filter(|_| version >= 3));
    messages
}

/// How a message reaches the program: before version 4 the icon's number and the message, from it on the pointer's
/// place and both of them together (Shell_NotifyIcon: "LOWORD(lParam) contains notification events", HIWORD the icon ID).
fn click_params(message: u32, version: u32, uid: u32, at: (i32, i32)) -> (usize, isize) {
    if version >= 4 {
        (pack(at.0, at.1) as usize, pack(message as i32, uid as i32) as i32 as isize)
    } else {
        (uid as usize, message as isize)
    }
}

fn click(app: &tauri::AppHandle, id: u32, button: &str) -> Result<(), String> {
    use tauri::Manager;
    let mut at = POINT::default();
    unsafe { let _ = GetCursorPos(&mut at); }
    let (hwnd, uid, callback, version) = {
        let mut tray = tray();
        let icon = tray.icons.iter().find(|i| i.id == id).ok_or("gone")?;
        let found = (HWND(icon.hwnd as *mut _), icon.uid, icon.callback, icon.version);
        tray.clicked = Some((id, RECT { left: at.x - 12, top: at.y - 12, right: at.x + 12, bottom: at.y + 12 }));
        found
    };
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    if pid == 0 {
        return Err("gone".into());
    }
    // The program needs to come to the front for its menu to close again on a click elsewhere. Only the program in
    // front may pass that on, and the dock never takes focus by itself.
    if unsafe { AllowSetForegroundWindow(pid) }.is_err() {
        let dock = app.get_webview_window("dock").and_then(|w| w.hwnd().ok()).map(|h| HWND(h.0 as *mut _));
        let front = dock.is_some_and(crate::tray_icons::restore_foreground);
        let allowed = unsafe { AllowSetForegroundWindow(pid) }.is_ok();
        crate::diagnostics::log(&format!("tray host: click with the dock in front: {front}, focus passed on: {allowed}"));
    }
    for message in std::iter::once(WM_MOUSEMOVE).chain(click_messages(button, version)) {
        let (wparam, lparam) = click_params(message, version, uid, (at.x, at.y));
        unsafe { SendNotifyMessageW(hwnd, callback, WPARAM(wparam), LPARAM(lparam)) }.map_err(|e| {
            crate::diagnostics::log(&format!("tray host: a click didn't get through, {}", e.code()));
            "refused".to_string()
        })?;
    }
    Ok(())
}

#[tauri::command]
pub async fn tray_click(app: tauri::AppHandle, id: u32, button: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || click(&app, id, &button)).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(message: u32, hwnd: u32, uid: u32, flags: u32, tip: &str) -> Vec<u8> {
        let mut data = vec![0u8; 8 + 956];
        let mut put = |at: usize, value: u32| data[at..at + 4].copy_from_slice(&value.to_le_bytes());
        put(0, TRAY_MAGIC);
        put(4, message);
        put(8, 956);
        put(12, hwnd);
        put(16, uid);
        put(20, flags);
        put(24, 0x8001);
        put(808, 4);
        for (i, unit) in tip.encode_utf16().enumerate() {
            data[32 + i * 2..34 + i * 2].copy_from_slice(&unit.to_le_bytes());
        }
        data
    }

    fn send(tray: &mut Tray, data: &[u8]) {
        tray.apply(&parse_notice(data).unwrap());
    }

    fn empty() -> Tray {
        Tray { icons: Vec::new(), next_id: 1, clicked: None }
    }

    #[test]
    fn icons_come_change_and_go() {
        let mut tray = empty();
        send(&mut tray, &message(NIM_ADD, 0x1234, 7, NIF_MESSAGE | NIF_TIP, "Gönderi"));
        send(&mut tray, &message(NIM_SETVERSION, 0x1234, 7, 0, ""));
        let icon = &tray.icons[0];
        assert_eq!((icon.hwnd, icon.uid, icon.callback, icon.version, icon.tip.as_str()), (0x1234, 7, 0x8001, 4, "Gönderi"));
        // Only what the flags name changes.
        send(&mut tray, &message(NIM_MODIFY, 0x1234, 7, NIF_TIP, "2 yeni"));
        assert_eq!((tray.icons.len(), tray.icons[0].callback, tray.icons[0].tip.as_str()), (1, 0x8001, "2 yeni"));
        // Another icon of the same program.
        send(&mut tray, &message(NIM_ADD, 0x1234, 8, NIF_MESSAGE, ""));
        send(&mut tray, &message(NIM_DELETE, 0x1234, 7, 0, ""));
        assert_eq!(tray.icons.iter().map(|i| (i.id, i.uid)).collect::<Vec<_>>(), [(2, 8)]);
    }

    #[test]
    fn a_guid_finds_the_icon_again_after_the_program_restarts() {
        let mut tray = empty();
        let mut first = message(NIM_ADD, 0x10, 1, NIF_MESSAGE | NIF_GUID, "");
        first[8 + 936..8 + 952].copy_from_slice(&[9; 16]);
        send(&mut tray, &first);
        let mut second = message(NIM_ADD, 0x20, 1, NIF_MESSAGE | NIF_GUID, "");
        second[8 + 936..8 + 952].copy_from_slice(&[9; 16]);
        send(&mut tray, &second);
        assert_eq!((tray.icons.len(), tray.icons[0].hwnd), (1, 0x20));
    }

    #[test]
    fn hidden_icons_and_bad_messages() {
        let mut tray = empty();
        let mut hide = message(NIM_ADD, 0x10, 1, NIF_STATE, "");
        hide[8 + 280] = NIS_HIDDEN as u8;
        hide[8 + 284] = NIS_HIDDEN as u8;
        send(&mut tray, &hide);
        assert!(tray.icons[0].hidden);
        assert_eq!(parse_notice(&[]), None);
        assert_eq!(parse_notice(&[0; 964]), None);
        // The short message of old programs.
        let old = message(NIM_ADD, 0xFFFF_FFF0, 1, NIF_TIP, "eski");
        let notice = parse_notice(&old[..8 + 24 + 128]).unwrap();
        assert_eq!((notice.tip.as_str(), notice.hwnd, notice.version), ("eski", -16, 0));
    }

    #[test]
    fn clicks_follow_the_programs_version() {
        assert_eq!(click_messages("left", 0), [WM_LBUTTONDOWN, WM_LBUTTONUP]);
        assert_eq!(click_messages("left", 4), [WM_LBUTTONDOWN, WM_LBUTTONUP, NIN_SELECT]);
        assert_eq!(click_messages("right", 4), [WM_RBUTTONDOWN, WM_RBUTTONUP, WM_CONTEXTMENU]);
        assert_eq!(click_params(WM_RBUTTONUP, 0, 7, (100, 200)), (7, WM_RBUTTONUP as isize));
        // A second screen left of the first has negative places.
        assert_eq!(click_params(WM_CONTEXTMENU, 4, 7, (-100, 200)), (0x00C8_FF9C, 0x0007_007B));
    }
}
