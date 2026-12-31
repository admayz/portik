//! Finds how far the picture moved between two captures of the same area and joins them into one tall picture.
//! Everything here works on numbers only, so it can be tested without a screen.

/// Width of one cell: a row of pixels is compared as the brightness of these pieces.
const CELL: usize = 16;
/// Differences in brightness up to this are the same picture (text can be drawn a touch differently after a scroll).
const SAME: u8 = 6;
/// A cell differing this much from the one above it is an edge worth looking for in the other picture.
const EDGE: u8 = 14;
const SAMPLES: usize = 3000;
const SHADOW: usize = 16;
const ROOM: usize = 12;

/// One capture: RGBA, and the brightness of its cells.
pub struct Frame {
    pub rgba: Vec<u8>,
    pub w: usize,
    pub h: usize,
    cells: Vec<u8>,
    across: usize,
}

impl Frame {
    pub fn new(rgba: Vec<u8>, w: usize, h: usize) -> Self {
        let across = w.div_ceil(CELL);
        let mut cells = Vec::with_capacity(across * h);
        for row in rgba.chunks_exact(w * 4).take(h) {
            for cell in row.chunks(CELL * 4) {
                let sum: u32 = cell.chunks_exact(4).map(|p| 2 * p[0] as u32 + 5 * p[1] as u32 + p[2] as u32).sum();
                cells.push((sum / (8 * (cell.len() / 4) as u32)) as u8);
            }
        }
        Self { rgba, w, h, cells, across }
    }

    fn cell(&self, y: usize, x: usize) -> u8 {
        self.cells[y * self.across + x]
    }

    fn row(&self, y: usize) -> &[u8] {
        &self.cells[y * self.across..(y + 1) * self.across]
    }

    /// Nothing moves between the two any more (a blinking caret or a clock does not count).
    pub fn still(&self, other: &Frame) -> bool {
        let changed = self.cells.iter().zip(&other.cells).filter(|(a, b)| a.abs_diff(**b) > SAME).count();
        changed * 300 <= self.cells.len()
    }

    /// Edges that are not in the same place in `other`: headers, side bars and other parts that stay are left out.
    fn moved_edges(&self, other: &Frame) -> Vec<(usize, usize)> {
        let mut found = Vec::new();
        for y in 1..self.h {
            for x in 0..self.across {
                let (above, here) = (self.cell(y - 1, x), self.cell(y, x));
                if here.abs_diff(above) > EDGE && (here.abs_diff(other.cell(y, x)) > SAME || above.abs_diff(other.cell(y - 1, x)) > SAME) {
                    found.push((y, x));
                }
            }
        }
        let step = found.len().div_ceil(SAMPLES).max(1);
        found.into_iter().step_by(step).collect()
    }
}

#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Moved {
    By(usize),
    /// The area shows the same as before.
    No,
    /// It changed, but not by scrolling down, or by too much to be followed.
    Unclear,
}

/// What a scroll should have done.
#[derive(Clone, Copy)]
pub enum Expected {
    /// As far as it went before.
    Known(usize),
    /// What is usual, before anything has been measured.
    Guess(usize),
}

/// How many rows `next` is further down than `last`. `expected` decides between equally good answers (a table of equal
/// rows) and, when it is known, where there is nothing to go by (a blank stretch).
pub fn moved(last: &Frame, next: &Frame, expected: Expected) -> Moved {
    let (Expected::Known(usual) | Expected::Guess(usual)) = expected;
    let (new_edges, old_edges) = (next.moved_edges(last), last.moved_edges(next));
    let same = |a: u8, b: u8| a.abs_diff(b) <= SAME;
    // What has gone under a header or a bottom bar, or into its shadow, cannot be found there.
    let (head, foot) = bars(last, next);
    let shadow = |bar: usize| if bar > 0 { bar + SHADOW } else { 0 };
    let open = shadow(head) + 1..last.h.saturating_sub(shadow(foot));
    // (share of edges found again, distance)
    let mut good: Vec<(f32, usize)> = Vec::new();
    for d in 1..last.h.saturating_sub(8) {
        let (mut seen, mut hit) = (0usize, 0usize);
        for &(y, x) in new_edges.iter().take_while(|e| e.0 + d < open.end) {
            seen += 1;
            hit += (same(next.cell(y, x), last.cell(y + d, x)) && same(next.cell(y - 1, x), last.cell(y + d - 1, x))) as usize;
        }
        for &(y, x) in old_edges.iter().rev().take_while(|e| e.0 >= d + open.start) {
            seen += 1;
            hit += (same(last.cell(y, x), next.cell(y - d, x)) && same(last.cell(y - 1, x), next.cell(y - d - 1, x))) as usize;
        }
        if hit >= 16 && hit * 2 >= seen {
            good.push((hit as f32 / seen as f32, d));
        }
    }
    let best = good.iter().map(|g| g.0).fold(0.0, f32::max);
    // Rows that look alike may still differ a little, as by their numbers, so of these only the most exact count.
    let close: Vec<(f64, usize)> = good.iter().filter(|g| g.0 >= best - 0.03).map(|g| (off(last, next, g.1, &open), g.1)).collect();
    let least = close.iter().map(|c| c.0).fold(f64::MAX, f64::min);
    if let Some(&(_, d)) = close.iter().filter(|c| c.0 <= least * 1.05 + 0.0005).min_by_key(|c| c.1.abs_diff(usual)) {
        return Moved::By(d);
    }
    match expected {
        _ if last.still(next) => Moved::No,
        Expected::Known(d) if d > 0 && d < last.h && fits(last, next, d, open) => Moved::By(d),
        _ => Moved::Unclear,
    }
}

/// How different the two are on average at this distance, leaving out what did not change in its place.
fn off(last: &Frame, next: &Frame, d: usize, open: &std::ops::Range<usize>) -> f64 {
    let rows = open.start..open.end.saturating_sub(d);
    let cells = (rows.len() * last.across).max(1);
    let sum: u64 = rows
        .flat_map(|y| next.row(y).iter().zip(last.row(y + d)).zip(last.row(y)))
        .filter(|((here, _), before)| here != before)
        .map(|((here, there), _)| here.abs_diff(*there) as u64)
        .sum();
    sum as f64 / cells as f64
}

/// Rows at the top and at the bottom that show the same in both, up to the last one that has something in it: plain
/// rows stay the same when the page moves too.
fn bars(last: &Frame, next: &Frame) -> (usize, usize) {
    let stays = |y: &usize| last.row(*y).iter().zip(next.row(*y)).all(|(a, b)| a.abs_diff(*b) <= SAME);
    let plain = |a: usize, b: usize| last.row(a).iter().zip(last.row(b)).all(|(a, b)| a.abs_diff(*b) <= SAME);
    let end = last.h - 1;
    let mut head = (0..last.h).take_while(stays).count();
    while head > 0 && plain(head - 1, head.saturating_sub(2)) {
        head -= 1;
    }
    let mut foot = (0..last.h).rev().take_while(stays).count();
    while foot > 0 && plain(end + 1 - foot, (end + 2 - foot).min(end)) {
        foot -= 1;
    }
    (head, foot)
}

/// The part both pictures would share at this distance is the same, though too plain to have been found by its edges.
fn fits(last: &Frame, next: &Frame, d: usize, open: std::ops::Range<usize>) -> bool {
    let mut rows = open.start..open.end.saturating_sub(d);
    if rows.is_empty() {
        rows = 0..last.h - d; // those were no bars, only plain rows
    }
    let shared = rows.len() * last.across;
    let off = rows.flat_map(|y| last.row(y + d).iter().zip(next.row(y))).filter(|(a, b)| a.abs_diff(**b) > SAME).count();
    shared > 0 && off * 25 <= shared
}

/// The tall picture, RGB. It always ends with the whole of the newest capture.
pub struct Tall {
    pub rgb: Vec<u8>,
    pub w: usize,
    /// Row of the tall picture where the newest capture starts.
    top: usize,
    /// Row of the captures where they were last joined.
    seam: Option<usize>,
    /// For each cell of the captures, how often it stayed where the page should have moved.
    held: Vec<u8>,
}

impl Tall {
    pub fn new(first: &Frame) -> Self {
        let mut tall = Self { rgb: Vec::new(), w: first.w, top: 0, seam: None, held: vec![0; first.cells.len()] };
        tall.push_rows(first, 0);
        tall
    }

    pub fn height(&self) -> usize {
        self.rgb.len() / (self.w * 3)
    }

    /// Joins `next`, which is `d` rows further down than `last`, the capture joined before it.
    /// Every capture gives the `d` rows from the seam down. Of what both show, the seam is put where those rows hold
    /// the least that stays in place, so a bar or a floating button is not repeated all the way down.
    pub fn add(&mut self, last: &Frame, next: &Frame, d: usize) {
        let h = next.h;
        let (head, foot) = bars(last, next);
        let lowest = h.saturating_sub(foot + d);
        let (from, to) = if head <= lowest { (head, lowest) } else { (0, h - d) };
        // Cells that have not changed for a while, though the page would have shown something else there at least twice.
        // Once can be chance, as when lines of text fall on each other's place.
        let mut stays = vec![0usize; h + 1]; // how many up to each row
        let same = |a: u8, b: u8| a.abs_diff(b) <= SAME;
        let before = self.held.clone();
        for y in 0..h {
            stays[y + 1] = stays[y];
            for x in 0..next.across {
                let (here, held) = (next.cell(y, x), &mut self.held[y * next.across + x]);
                // The page there is not known where something that stays lies over it.
                let page = |on: &Frame, at: usize| same(here, on.cell(at, x)) || before[at * next.across + x] >= 2;
                let scrolled = (y + d < h && page(last, y + d)) || (y >= d && page(next, y - d));
                *held = match (same(here, last.cell(y, x)), scrolled) {
                    (false, _) => 0,
                    (true, true) => *held,
                    (true, false) => held.saturating_add(1),
                };
                stays[y + 1] += (*held >= 2) as usize;
            }
        }
        // It moves only for a clear gain: at every move, what it moves over is kept once more.
        // With a little room on both sides, for round and soft edges.
        let cost = |s: usize| stays[(s + d + ROOM).min(h)] - stays[s.saturating_sub(ROOM)];
        let usual = self.seam.unwrap_or((h - d) / 2).clamp(from, to);
        let best = (from..=to).min_by_key(|s| (cost(*s), s.abs_diff(usual))).unwrap_or(usual);
        let seam = if cost(best) + 12 < cost(usual) { best } else { usual };
        self.seam = Some(seam);
        self.top += d;
        self.rgb.truncate((self.top + seam) * self.w * 3);
        self.push_rows(next, seam);
    }

    fn push_rows(&mut self, frame: &Frame, from: usize) {
        let rows = &frame.rgba[from * frame.w * 4..frame.h * frame.w * 4];
        let need = rows.len() / 4 * 3;
        if self.rgb.capacity() < self.rgb.len() + need {
            // In fixed steps: doubling would hold twice the picture at its largest.
            self.rgb.reserve_exact(need.max(4000 * self.w * 3));
        }
        self.rgb.extend(rows.chunks_exact(4).flat_map(|p| [p[0], p[1], p[2]]));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const W: usize = 320;
    const H: usize = 400;

    /// A made-up page: lines of "words" that are different on every line, with blank rows between.
    fn page(rows: usize) -> Vec<u8> {
        let mut seed = 7u32;
        let mut out = vec![255u8; W * rows * 4];
        for line in 0..rows / 20 {
            for x in 10..W - 10 {
                seed = seed.wrapping_mul(1_103_515_245).wrapping_add(12345);
                if (seed >> 16) % 3 == 0 || (x / 16 + line * 7) % 5 == 0 {
                    for y in line * 20 + 4..line * 20 + 14 {
                        out[(y * W + x) * 4..][..3].fill(20);
                    }
                }
            }
        }
        out
    }

    fn view(page: &[u8], at: usize) -> Vec<u8> {
        page[at * W * 4..(at + H) * W * 4].to_vec()
    }

    fn paint(view: &mut [u8], rows: std::ops::Range<usize>, columns: std::ops::Range<usize>, colour: u8) {
        for y in rows {
            for x in columns.clone() {
                view[(y * W + x) * 4..][..3].fill(colour);
            }
        }
    }

    fn rgb(rgba: &[u8]) -> Vec<u8> {
        rgba.chunks_exact(4).flat_map(|p| [p[0], p[1], p[2]]).collect()
    }

    fn join(views: Vec<Vec<u8>>) -> Tall {
        let mut frames = views.into_iter().map(|v| Frame::new(v, W, H));
        let mut last = frames.next().unwrap();
        let mut tall = Tall::new(&last);
        for next in frames {
            let Moved::By(d) = moved(&last, &next, Expected::Guess(100)) else { panic!("not followed") };
            tall.add(&last, &next, d);
            last = next;
        }
        tall
    }

    #[test]
    fn a_scrolled_page_comes_back_whole() {
        let page = page(1500);
        let tall = join([0, 137, 330, 531, 700, 903, 1100].map(|at| view(&page, at)).into());
        assert_eq!(tall.height(), 1500);
        assert!(tall.rgb == rgb(&page), "the joined picture differs from the page");
    }

    #[test]
    fn a_header_and_a_floating_button_are_there_once() {
        let page = page(1500);
        let tall = join([0, 180, 360, 540].map(|at| {
            let mut v = view(&page, at);
            paint(&mut v, 0..50, 0..W, 90); // header
            paint(&mut v, 340..370, 270..300, 120); // button
            paint(&mut v, 385..400, 0..W, 60); // footer
            v
        }).into());
        let mut want = page[..940 * W * 4].to_vec();
        paint(&mut want, 0..50, 0..W, 90);
        paint(&mut want, 880..910, 270..300, 120);
        paint(&mut want, 925..940, 0..W, 60);
        assert!(tall.rgb == rgb(&want));
    }

    #[test]
    fn a_button_halfway_down_is_not_repeated() {
        let page = page(2100);
        let tall = join([0, 173, 346, 519, 692, 865, 1038, 1211, 1384, 1557].map(|at| {
            let mut v = view(&page, at);
            paint(&mut v, 185..215, 270..300, 120);
            v
        }).into());
        assert_eq!(tall.height(), 1957);
        // Once before it is known to stay, once where the seam passes it; not at each of the ten captures.
        let rows = (0..1957).filter(|y| tall.rgb[(y * W + 280) * 3] == 120).count();
        assert!(rows <= 60, "{rows}");
    }

    #[test]
    fn the_end_and_a_different_page_are_told_apart() {
        let long = page(1500);
        let a = Frame::new(view(&long, 100), W, H);
        let mut caret = view(&long, 100);
        paint(&mut caret, 200..212, 60..62, 0);
        assert_eq!(moved(&a, &Frame::new(caret, W, H), Expected::Guess(100)), Moved::No);
        assert_eq!(moved(&a, &Frame::new(view(&long, 100 + H), W, H), Expected::Known(200)), Moved::Unclear);
        // Scrolled up, not down.
        assert_eq!(moved(&a, &Frame::new(view(&long, 0), W, H), Expected::Guess(100)), Moved::Unclear);
    }

    #[test]
    fn equal_rows_and_blank_stretches_go_by_the_expected_distance() {
        // Every 20 rows the same.
        let mut table = vec![255u8; W * 1200 * 4];
        for line in 0..60 {
            paint(&mut table, line * 20..line * 20 + 6, 0..W, 0);
        }
        let (a, b) = (Frame::new(view(&table, 0), W, H), Frame::new(view(&table, 105), W, H));
        assert_eq!(moved(&a, &b, Expected::Guess(100)), Moved::By(105));

        // Only a small number tells the rows apart: it decides, also against the expected distance.
        for line in 0..60 {
            paint(&mut table, line * 20 + 9..line * 20 + 15, 10 + line * 5..15 + line * 5, 0);
        }
        let (a, b) = (Frame::new(view(&table, 0), W, H), Frame::new(view(&table, 120), W, H));
        assert_eq!(moved(&a, &b, Expected::Known(200)), Moved::By(120));

        let mut blank = vec![255u8; W * 1200 * 4];
        paint(&mut blank, 100..140, 50..200, 0);
        paint(&mut blank, 480..500, 50..200, 0);
        let (a, b) = (Frame::new(view(&blank, 0), W, H), Frame::new(view(&blank, 200), W, H));
        assert_eq!(moved(&a, &b, Expected::Known(200)), Moved::By(200));
        assert_eq!(moved(&a, &b, Expected::Guess(200)), Moved::Unclear);
    }
}
