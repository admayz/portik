//! Break reminder: after a chosen time at the computer without a real pause, a card in the notch.
//! It has no thread of its own; the reminder thread calls `tick` every ten seconds.
use tauri::{AppHandle, Emitter};

const SETTING: &str = "portik-break-reminder";
const MINUTE: i64 = 60_000;
/// This long without the keyboard or mouse, or asleep, counts as a break.
const BREAK: i64 = 5 * MINUTE;
/// Away for this long, but not yet a break: the card waits.
const AWAY: i64 = MINUTE;

#[derive(Default)]
pub struct Breaks {
    since: Option<i64>,
    due: i64,
    seen: i64,
    every: i64,
}

impl Breaks {
    /// The minutes at the computer, when it is time to say so. `hold` keeps the card back for now.
    fn step(&mut self, now: i64, idle: i64, every: i64, hold: bool) -> Option<i64> {
        let slept = now - self.seen >= BREAK;
        self.seen = now;
        if every == 0 || slept || idle >= BREAK {
            self.since = None;
        }
        if every == 0 || idle >= BREAK {
            return None;
        }
        if every != self.every {
            self.every = every;
            self.due = self.since.map_or(0, |since| since + every);
        }
        let since = match self.since {
            Some(since) => since,
            None => {
                self.since = Some(now);
                self.due = now + every;
                now
            }
        };
        if now < self.due || idle >= AWAY || hold {
            return None;
        }
        // Ignored, it comes back after the same time.
        self.due = now + every;
        Some((now - since) / MINUTE)
    }

    pub fn tick(&mut self, app: &AppHandle, now: i64) {
        let every = crate::utils::get_setting_str(app, SETTING).and_then(|v| v.parse::<i64>().ok()).map_or(0, |m| m.clamp(0, 24 * 60) * MINUTE);
        // Without a way to see the pauses there is nothing to count.
        let Some(idle) = idle_ms() else { return };
        // A card under a full screen game or film would be lost.
        let hold = crate::state::CURRENT_FOREGROUND_FULLSCREEN.load(std::sync::atomic::Ordering::Relaxed);
        let Some(minutes) = self.step(now, idle, every, hold) else { return };
        let title = crate::i18n::tr(app, "alerts.breakTitle");
        let body = crate::i18n::tr(app, "alerts.breakBody").replace("{n}", &minutes.to_string());
        // `quiet`: unlike an event, it can wait, so focus mode only keeps it in the list. No sound either.
        let _ = app.emit(
            "notification-toast",
            serde_json::json!({ "app": crate::i18n::tr(app, "alerts.break"), "title": title, "body": body, "icon": null, "aumid": "", "reminder": true, "quiet": true }),
        );
    }
}

#[cfg(windows)]
fn idle_ms() -> Option<i64> {
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut info = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
    unsafe { GetLastInputInfo(&mut info).as_bool().then(|| i64::from(GetTickCount().wrapping_sub(info.dwTime))) }
}

#[cfg(not(windows))]
fn idle_ms() -> Option<i64> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    const EVERY: i64 = 30 * MINUTE;

    /// Ticks every ten seconds from `from` to `to`, and returns when the card came.
    fn run(b: &mut Breaks, from: i64, to: i64, idle: i64, hold: bool) -> Vec<(i64, i64)> {
        (from * 6..to * 6).filter_map(|t| b.step(t * 10_000, idle, EVERY, hold).map(|m| (t / 6, m))).collect()
    }

    #[test]
    fn rings_after_the_time_and_again_if_ignored() {
        let mut b = Breaks::default();
        assert_eq!(run(&mut b, 0, 70, 0, false), [(30, 30), (60, 60)]);
    }

    #[test]
    fn a_pause_or_sleep_starts_over() {
        let mut b = Breaks::default();
        assert!(run(&mut b, 0, 20, 0, false).is_empty());
        assert!(b.step(20 * MINUTE, BREAK, EVERY, false).is_none());
        assert_eq!(run(&mut b, 21, 60, 0, false), [(51, 30)]);
        // Asleep from minute 60 to 90.
        assert_eq!(run(&mut b, 90, 125, 0, false), [(120, 30)]);
    }

    #[test]
    fn waits_while_away_or_full_screen() {
        let mut b = Breaks::default();
        assert!(run(&mut b, 0, 40, AWAY, false).is_empty());
        assert!(run(&mut b, 40, 45, 0, true).is_empty());
        assert_eq!(run(&mut b, 45, 50, 0, false), [(45, 45)]);
    }

    #[test]
    fn a_new_time_counts_from_the_last_pause_and_off_forgets() {
        let mut b = Breaks::default();
        run(&mut b, 0, 25, 0, false);
        assert_eq!(b.step(25 * MINUTE, 0, 20 * MINUTE, false), Some(25));
        assert_eq!(b.step(25 * MINUTE + 10_000, 0, 0, false), None);
        assert_eq!(b.step(26 * MINUTE, 0, 20 * MINUTE, false), None);
    }
}
