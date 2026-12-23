use base64::Engine;
use std::collections::HashSet;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use windows::ApplicationModel::AppDisplayInfo;
use windows::Foundation::Size;
use windows::Storage::Streams::DataReader;
use windows::UI::Notifications::Management::{UserNotificationListener, UserNotificationListenerAccessStatus};
use windows::UI::Notifications::{KnownNotificationBindings, NotificationKinds, UserNotification};

#[derive(Clone, serde::Serialize)]
struct Toast {
    app: String,
    title: String,
    body: String,
    icon: Option<String>,
    aumid: String,
}

fn icon(info: &AppDisplayInfo) -> Option<String> {
    let stream = info.GetLogo(Size { Width: 64.0, Height: 64.0 }).ok()?.OpenReadAsync().ok()?.get().ok()?;
    let mime = stream.ContentType().ok().map(|s| s.to_string()).filter(|s| !s.is_empty()).unwrap_or_else(|| "image/png".into());
    let reader = DataReader::CreateDataReader(&stream).ok()?;
    let mut bytes = Vec::new();
    loop {
        let n = reader.LoadAsync(65536).ok()?.get().ok()?;
        if n == 0 { break; }
        let mut chunk = vec![0u8; n as usize];
        reader.ReadBytes(&mut chunk).ok()?;
        bytes.extend_from_slice(&chunk);
    }
    (!bytes.is_empty()).then(|| format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

fn read(n: &UserNotification) -> Option<Toast> {
    let app_info = n.AppInfo().ok()?;
    let aumid = app_info.AppUserModelId().map(|s| s.to_string()).unwrap_or_default();
    let info = app_info.DisplayInfo().ok()?;
    let app = info.DisplayName().ok()?.to_string();
    let binding = n.Notification().ok()?.Visual().ok()?.GetBinding(&KnownNotificationBindings::ToastGeneric().ok()?).ok()?;
    let texts: Vec<String> = binding.GetTextElements().ok()?.into_iter().filter_map(|t| t.Text().ok().map(|s| s.to_string())).collect();
    let title = texts.first().cloned().unwrap_or_default();
    let body = texts.get(1..).map(|r| r.join("\n")).unwrap_or_default();
    Some(Toast { app, title, body, icon: icon(&info), aumid })
}

// ponytail: 2 s polling, the NotificationChanged event only fires for packaged (MSIX) apps.
pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        let Ok(listener) = UserNotificationListener::Current() else { return };
        let mut status = listener.GetAccessStatus().unwrap_or(UserNotificationListenerAccessStatus::Unspecified);
        if status == UserNotificationListenerAccessStatus::Unspecified {
            status = listener.RequestAccessAsync().and_then(|op| op.get()).unwrap_or(status);
        }
        if status != UserNotificationListenerAccessStatus::Allowed {
            crate::diagnostics::log(&format!("notifications: access {:?}", status));
            return;
        }
        let mut seen: Option<HashSet<u32>> = None;
        loop {
            // No notch is showing over a full-screen game, so don't poll Windows for toasts then.
            if crate::state::CURRENT_FOREGROUND_FULLSCREEN.load(std::sync::atomic::Ordering::Relaxed) {
                std::thread::sleep(Duration::from_secs(3));
                continue;
            }
            if let Ok(list) = listener.GetNotificationsAsync(NotificationKinds::Toast).and_then(|op| op.get()) {
                let now: Vec<UserNotification> = list.into_iter().collect();
                let ids: HashSet<u32> = now.iter().filter_map(|n| n.Id().ok()).collect();
                if let Some(prev) = &seen {
                    for n in now.iter().filter(|n| n.Id().is_ok_and(|id| !prev.contains(&id))) {
                        if let Some(t) = read(n) {
                            let _ = app.emit("notification-toast", t);
                        }
                    }
                }
                seen = Some(ids);
            }
            std::thread::sleep(Duration::from_secs(2));
        }
    });
}
