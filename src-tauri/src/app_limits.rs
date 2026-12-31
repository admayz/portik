//! A daily time limit per app: a card in the notch when it is used up. Nothing is closed or blocked.
//! The time is the one `usage` counts, so it only runs while the app is in front.
use std::collections::{BTreeMap, HashMap};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

/// {"exe name": minutes a day}, set in System assistant › Usage.
const SETTING: &str = "portik-app-limits";
const FILE: &str = "app-limits-warned.json";

/// The apps whose card is due now, as (name, minutes). `warned` keeps each card to once a day;
/// a changed limit counts anew.
fn due(limits: &HashMap<String, u64>, used: &BTreeMap<String, crate::usage::App>, day: &str, warned: &mut HashMap<String, String>) -> Vec<(String, u64)> {
    let mut out = Vec::new();
    for (exe, app) in used {
        let Some(&minutes) = limits.get(exe) else { continue };
        if minutes == 0 || app.secs < minutes.saturating_mul(60) {
            continue;
        }
        let mark = format!("{day}|{minutes}");
        if warned.insert(exe.clone(), mark.clone()) != Some(mark) {
            out.push((app.name.clone(), minutes));
        }
    }
    out
}

fn watch(app: AppHandle) {
    // The notch has to be there to show a card.
    std::thread::sleep(Duration::from_secs(20));
    let file = app.path().app_data_dir().ok().map(|d| d.join(FILE));
    let mut warned: HashMap<String, String> = file.as_deref().map(crate::usage::read).unwrap_or_default();
    loop {
        std::thread::sleep(Duration::from_secs(5));
        // A card under a full screen game or film would be lost, so it waits.
        if crate::state::CURRENT_FOREGROUND_FULLSCREEN.load(std::sync::atomic::Ordering::Relaxed) {
            continue;
        }
        let Some(limits) = crate::utils::get_setting_str(&app, SETTING).and_then(|v| serde_json::from_str::<HashMap<String, u64>>(&v).ok()) else { continue };
        if limits.is_empty() {
            continue;
        }
        let day = crate::usage::today();
        let cards = due(&limits, &crate::usage::day_apps(&day), &day, &mut warned);
        if cards.is_empty() {
            continue;
        }
        for (name, minutes) in cards {
            let title = crate::i18n::tr(&app, "alerts.limitTitle").replace("{app}", &name);
            let body = crate::i18n::tr(&app, "alerts.limitBody").replace("{n}", &minutes.to_string());
            let _ = app.emit(
                "notification-toast",
                serde_json::json!({ "app": crate::i18n::tr(&app, "alerts.limit"), "title": title, "body": body, "icon": null, "aumid": "", "reminder": true }),
            );
        }
        if let Some(file) = &file {
            crate::usage::write(file, &warned);
        }
    }
}

pub fn start(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || watch(app));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn used(secs: u64) -> BTreeMap<String, crate::usage::App> {
        [("game".to_string(), crate::usage::App { name: "Game".into(), path: String::new(), secs })].into()
    }

    #[test]
    fn warns_once_a_day_when_the_limit_is_reached() {
        let limits = HashMap::from([("game".to_string(), 30)]);
        let mut warned = HashMap::new();
        assert!(due(&limits, &used(30 * 60 - 1), "2027-01-01", &mut warned).is_empty());
        assert_eq!(due(&limits, &used(30 * 60), "2027-01-01", &mut warned), [("Game".to_string(), 30)]);
        assert!(due(&limits, &used(50 * 60), "2027-01-01", &mut warned).is_empty());
        assert_eq!(due(&limits, &used(40 * 60), "2027-01-02", &mut warned).len(), 1);
    }

    #[test]
    fn a_changed_limit_counts_anew_and_other_apps_are_left_alone() {
        let mut warned = HashMap::new();
        let limit = |minutes| HashMap::from([("game".to_string(), minutes)]);
        assert_eq!(due(&limit(30), &used(3600), "d", &mut warned).len(), 1);
        assert_eq!(due(&limit(60), &used(3600), "d", &mut warned).len(), 1);
        assert!(due(&limit(90), &used(3600), "d", &mut warned).is_empty());
        assert!(due(&HashMap::from([("other".to_string(), 1)]), &used(3600), "d", &mut warned).is_empty());
        assert!(due(&limit(0), &used(3600), "d", &mut warned).is_empty());
    }
}
