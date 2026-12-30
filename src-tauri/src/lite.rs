//! Lite Mode, for weak computers: the parts of it that live outside the windows' style sheets.
//! Same keys as `src/lite.ts`. It overrides settings without writing over them.

const KEY: &str = "portik-lite";
const OFF_KEY: &str = "portik-lite-off";
/// Left out when the user has not chosen: what `lite.ts` calls `DEFAULT_OFF`.
const DEFAULT_OFF: [&str; 3] = ["bars", "meters", "previews"];

pub fn on(app: &tauri::AppHandle) -> bool {
    crate::utils::get_setting_str(app, KEY).as_deref() == Some("true")
}

/// Whether Lite Mode is on and turns `choice` off.
pub fn hides(app: &tauri::AppHandle, choice: &str) -> bool {
    on(app) && listed(crate::utils::get_setting_str(app, OFF_KEY).as_deref(), choice)
}

fn listed(saved: Option<&str>, choice: &str) -> bool {
    match saved.and_then(|s| serde_json::from_str::<Vec<String>>(s).ok()) {
        Some(list) => list.iter().any(|c| c == choice),
        None => DEFAULT_OFF.contains(&choice),
    }
}

#[cfg(test)]
mod tests {
    use super::listed;

    #[test]
    fn widgets_stay_unless_asked() {
        assert!(listed(None, "bars"));
        assert!(!listed(None, "widgets"));
        assert!(listed(Some(r#"["widgets"]"#), "widgets"));
        assert!(!listed(Some(r#"["widgets"]"#), "bars"));
        assert!(!listed(Some("[]"), "bars"));
        assert!(listed(Some("bozuk"), "previews"));
    }
}
