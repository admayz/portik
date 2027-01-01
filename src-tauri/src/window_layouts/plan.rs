//! What goes where, without touching Windows, so it can be tested anywhere.
use serde::{Deserialize, Serialize};

/// x, y, width, height.
pub type Area = [i32; 4];

#[derive(Serialize, Deserialize, Clone)]
pub struct Placed {
    pub exe: String,
    pub title: String,
    pub rect: Area,
    pub max: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Screen {
    /// `\\?\DISPLAY#GSM5B08#5&1a2b&0&UID4353#{...}`: the model, then the socket it is on. Empty over remote desktop.
    pub id: String,
    pub rect: Area,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Layout {
    pub name: String,
    pub windows: Vec<Placed>,
    /// The screens that were there when it was saved. Empty in layouts from before 1.0.7.
    #[serde(default)]
    pub screens: Vec<Screen>,
    /// Applied by itself when those screens are there.
    #[serde(default)]
    pub auto: bool,
}

/// Which open window takes which saved place: same program, the same title first.
pub fn pair(saved: &[Placed], open: &[Placed]) -> Vec<(usize, usize)> {
    let mut taken = vec![false; open.len()];
    let mut done = vec![false; saved.len()];
    let mut out = Vec::new();
    for by_title in [true, false] {
        for (s, want) in saved.iter().enumerate() {
            if done[s] {
                continue;
            }
            let found = (0..open.len()).find(|&o| !taken[o] && open[o].exe.eq_ignore_ascii_case(&want.exe) && (!by_title || open[o].title == want.title));
            if let Some(o) = found {
                taken[o] = true;
                done[s] = true;
                out.push((s, o));
            }
        }
    }
    out
}

fn model(id: &str) -> Option<&str> {
    id.split('#').nth(1).filter(|m| !m.is_empty())
}

/// The screen of today each saved screen is: the same one on the same socket, then the same model, then the same place.
pub fn match_screens(saved: &[Screen], now: &[Screen]) -> Vec<Option<usize>> {
    let same: [fn(&Screen, &Screen) -> bool; 3] = [
        |a, b| !a.id.is_empty() && a.id.eq_ignore_ascii_case(&b.id),
        |a, b| model(&a.id).is_some() && model(&a.id) == model(&b.id),
        |a, b| a.id.is_empty() && b.id.is_empty() && a.rect == b.rect,
    ];
    let mut out = vec![None; saved.len()];
    for is_same in same {
        for s in 0..saved.len() {
            if out[s].is_none() {
                out[s] = (0..now.len()).find(|n| !out.contains(&Some(*n)) && is_same(&saved[s], &now[*n]));
            }
        }
    }
    out
}

/// True when exactly the screens it was saved with are there.
pub fn fits(saved: &[Screen], now: &[Screen]) -> bool {
    !saved.is_empty() && saved.len() == now.len() && match_screens(saved, now).iter().all(Option::is_some)
}

/// The screen most of the window is on.
pub fn screen_of(rect: &Area, screens: &[Screen]) -> Option<usize> {
    let shared = |s: &Screen| {
        let side = |i: usize| ((rect[i] + rect[i + 2]).min(s.rect[i] + s.rect[i + 2]) - rect[i].max(s.rect[i])).max(0) as i64;
        side(0) * side(1)
    };
    (0..screens.len()).filter(|&i| shared(&screens[i]) > 0).max_by_key(|&i| shared(&screens[i]))
}

/// Where a saved window belongs on today's screens, which may stand elsewhere or have another resolution.
/// None when its screen is not there.
pub fn target(rect: &Area, saved: &[Screen], now: &[Screen]) -> Option<Area> {
    if saved.is_empty() {
        return Some(*rect);
    }
    let from = screen_of(rect, saved)?;
    let (from, to) = (saved[from].rect, now[match_screens(saved, now)[from]?].rect);
    let scale = |v: i32, i: usize| if from[i] == to[i] { v } else { (v as i64 * to[i] as i64 / from[i].max(1) as i64) as i32 };
    Some([to[0] + scale(rect[0] - from[0], 2), to[1] + scale(rect[1] - from[1], 3), scale(rect[2], 2), scale(rect[3], 3)])
}

/// Only one layout can come back by itself for the same screens: the one at `keep`.
pub fn only_one(all: &mut [Layout], keep: usize) {
    let screens = all[keep].screens.clone();
    for (i, l) in all.iter_mut().enumerate() {
        if i != keep && fits(&l.screens, &screens) {
            l.auto = false;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LAPTOP: &str = r"\\?\DISPLAY#BOE0A1B#4&1&0&UID1#{e6}";
    const DELL: &str = r"\\?\DISPLAY#DEL4321#5&2&0&UID7#{e6}";

    fn screen(id: &str, rect: Area) -> Screen {
        Screen { id: id.into(), rect }
    }

    fn window(exe: &str, title: &str) -> Placed {
        Placed { exe: exe.into(), title: title.into(), rect: [0; 4], max: false }
    }

    #[test]
    fn saved_places_go_to_the_same_program_title_first() {
        let saved = [window("code.exe", "a"), window("code.exe", "b"), window("zen.exe", "x")];
        let open = [window("Code.exe", "b"), window("code.exe", "c")];
        assert_eq!(pair(&saved, &open), vec![(1, 0), (0, 1)]);
    }

    #[test]
    fn a_layout_fits_only_its_own_screens() {
        let both = [screen(LAPTOP, [0, 0, 1920, 1080]), screen(DELL, [1920, 0, 2560, 1440])];
        let swapped = [screen(DELL, [0, 0, 2560, 1440]), screen(LAPTOP, [2560, 0, 1920, 1080])];
        assert!(fits(&both, &swapped));
        assert!(!fits(&both, &both[..1]) && !fits(&both[..1], &both));
        assert!(!fits(&[], &[]) && !fits(&[], &both), "a layout without screens never comes back by itself");
        let other_socket = [both[0].clone(), screen(r"\\?\DISPLAY#DEL4321#5&9&0&UID9#{e6}", [1920, 0, 2560, 1440])];
        assert!(fits(&both, &other_socket));
        let other_model = [both[0].clone(), screen(r"\\?\DISPLAY#GSM0001#5&2&0&UID7#{e6}", [1920, 0, 2560, 1440])];
        assert!(!fits(&both, &other_model));
    }

    #[test]
    fn two_screens_of_one_model_keep_their_sockets() {
        let twin = r"\\?\DISPLAY#DEL4321#5&2&0&UID8#{e6}";
        let saved = [screen(DELL, [0, 0, 100, 100]), screen(twin, [100, 0, 100, 100])];
        let now = [screen(twin, [0, 0, 100, 100]), screen(DELL, [100, 0, 100, 100])];
        assert_eq!(match_screens(&saved, &now), vec![Some(1), Some(0)]);
    }

    #[test]
    fn a_window_follows_its_screen() {
        let saved = [screen(LAPTOP, [0, 0, 1920, 1080]), screen(DELL, [1920, 0, 2560, 1440])];
        let on_dell = [2020, 100, 800, 600];
        assert_eq!(target(&on_dell, &saved, &saved), Some(on_dell));
        let left = [screen(LAPTOP, [0, 0, 1920, 1080]), screen(DELL, [-2560, 0, 2560, 1440])];
        assert_eq!(target(&on_dell, &saved, &left), Some([-2460, 100, 800, 600]));
        let smaller = [screen(LAPTOP, [0, 0, 1920, 1080]), screen(DELL, [1920, 0, 1280, 720])];
        assert_eq!(target(&on_dell, &saved, &smaller), Some([1970, 50, 400, 300]));
        assert_eq!(target(&on_dell, &saved, &saved[..1]), None);
        assert_eq!(target(&on_dell, &[], &saved), Some(on_dell), "layouts from before 1.0.7");
        // A maximized window reaches a little over its screen's edges.
        assert_eq!(screen_of(&[1912, -8, 2576, 1456], &saved), Some(1));
    }

    #[test]
    fn one_layout_comes_back_for_one_set_of_screens() {
        let layout = |name: &str, screens: &[Screen]| Layout { name: name.into(), windows: vec![], screens: screens.to_vec(), auto: true };
        let (one, two) = (screen(LAPTOP, [0; 4]), screen(DELL, [0; 4]));
        let mut all = [layout("a", &[one.clone(), two.clone()]), layout("b", &[one.clone()]), layout("c", &[two, one])];
        only_one(&mut all, 2);
        assert_eq!(all.map(|l| l.auto), [false, true, true]);
    }

    #[test]
    fn layouts_saved_by_older_versions_are_read() {
        let old = r#"[{"name":"Kod","windows":[{"exe":"a.exe","title":"t","rect":[1,2,3,4],"max":true}]}]"#;
        let all: Vec<Layout> = serde_json::from_str(old).unwrap();
        assert!(all[0].screens.is_empty() && !all[0].auto && all[0].windows[0].max);
    }
}
