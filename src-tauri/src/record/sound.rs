//! The sound of a recording: what the computer plays and the microphone, each on or off while it runs. Each has its
//! own thread, because opening a Bluetooth headset can take seconds and the picture must not wait for it.
use super::{clock, TICKS};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use windows::Win32::Media::Audio::*;
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED};

pub const RATE: i64 = 48_000;
/// Sound is written this far behind the picture (100 ns units), so that late packets still find their place.
pub const LAG: i64 = TICKS / 5;
/// A packet further off than this belongs elsewhere: there was silence, or it is too late.
const SLACK: i64 = RATE / 25;
/// Less than SLACK but more than this is two clocks drifting apart; one frame a packet closes it unheard.
const DRIFT: i64 = RATE / 200;

pub struct Input {
    pub wanted: AtomicBool,
    /// Wanted, but Windows does not give it: no device, or no permission.
    pub failed: AtomicBool,
    flow: EDataFlow,
}

pub static COMPUTER: Input = Input { wanted: AtomicBool::new(false), failed: AtomicBool::new(false), flow: eRender };
pub static MICROPHONE: Input = Input { wanted: AtomicBool::new(false), failed: AtomicBool::new(false), flow: eCapture };

/// Stereo samples of one input, placed on the recording's clock. Positions count frames from its start.
#[derive(Default)]
struct Track {
    samples: VecDeque<i16>,
    from: i64,
}

impl Track {
    /// Adds a packet that was heard at `at`; without a time it follows the one before.
    fn put(&mut self, at: Option<i64>, mut data: &[i16]) {
        let end = self.from + self.samples.len() as i64 / 2;
        let gap = at.map_or(0, |at| at - end);
        if gap >= RATE * 5 {
            return; // the computer slept: `mix` has to catch up first
        } else if gap > SLACK {
            self.samples.extend(std::iter::repeat_n(0, gap as usize * 2));
        } else if gap < -SLACK {
            data = &data[data.len().min(-gap as usize * 2)..];
        } else if gap > DRIFT && gap <= SLACK && data.len() >= 2 {
            self.samples.extend(&data[..2]);
        } else if gap < -DRIFT && data.len() >= 2 {
            data = &data[2..];
        }
        self.samples.extend(data);
    }

    /// Adds everything up to the end of `out`, which starts at `from`, and lets go of it.
    fn mix(&mut self, from: i64, out: &mut [i32]) {
        let skip = ((from - self.from).max(0) as usize * 2).min(self.samples.len());
        self.samples.drain(..skip);
        let take = out.len().min(self.samples.len());
        for (to, sample) in out.iter_mut().zip(self.samples.drain(..take)) {
            *to += sample as i32;
        }
        self.from = from + out.len() as i64 / 2;
    }
}

struct Open {
    client: IAudioClient,
    capture: IAudioCaptureClient,
    id: String,
}

impl Drop for Open {
    fn drop(&mut self) {
        let _ = unsafe { self.client.Stop() };
    }
}

unsafe fn default_device(flow: EDataFlow) -> windows::core::Result<(IMMDevice, String)> {
    let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
    let device = devices.GetDefaultAudioEndpoint(flow, eConsole)?;
    let id = device.GetId()?;
    let name = id.to_string().unwrap_or_default();
    CoTaskMemFree(Some(id.0 as _));
    Ok((device, name))
}

impl Open {
    unsafe fn new(flow: EDataFlow, device: &IMMDevice, id: String) -> windows::core::Result<Self> {
        let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
        let format = WAVEFORMATEX { wFormatTag: 1, nChannels: 2, nSamplesPerSec: RATE as u32, nAvgBytesPerSec: RATE as u32 * 4, nBlockAlign: 4, wBitsPerSample: 16, cbSize: 0 };
        let mut flags = AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
        if flow == eRender {
            flags |= AUDCLNT_STREAMFLAGS_LOOPBACK;
        }
        client.Initialize(AUDCLNT_SHAREMODE_SHARED, flags, TICKS, 0, &format, None)?; // 1 s buffer
        let capture = client.GetService()?;
        client.Start()?;
        Ok(Self { client, capture, id })
    }

    unsafe fn read(&self, start: i64, track: &Mutex<Track>) -> windows::core::Result<()> {
        while self.capture.GetNextPacketSize()? > 0 {
            let (mut data, mut frames, mut flags, mut heard) = (std::ptr::null_mut(), 0u32, 0u32, 0u64);
            self.capture.GetBuffer(&mut data, &mut frames, &mut flags, None, Some(&mut heard))?;
            // Not the raw counter: Windows hands `heard` over in 100 ns units already, like clock().
            let at = (flags & AUDCLNT_BUFFERFLAGS_TIMESTAMP_ERROR.0 as u32 == 0).then(|| (heard as i64 - start) * RATE / TICKS);
            let len = frames as usize * 2;
            {
                let mut track = track.lock().unwrap_or_else(|e| e.into_inner());
                if flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 || data.is_null() {
                    track.put(at, &vec![0; len]);
                } else {
                    track.put(at, std::slice::from_raw_parts(data as *const i16, len));
                }
            }
            self.capture.ReleaseBuffer(frames)?;
        }
        Ok(())
    }
}

fn listen(input: &'static Input, start: i64, track: &Mutex<Track>, over: &AtomicBool) {
    unsafe {
        let com = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let mut open: Option<Open> = None;
        let mut look = 0;
        while !over.load(Ordering::SeqCst) {
            if !input.wanted.load(Ordering::SeqCst) {
                (open, look) = (None, 0);
                input.failed.store(false, Ordering::SeqCst);
            } else if clock() >= look {
                // Headphones may be plugged in or out while it records: follow the default device.
                look = clock() + 2 * TICKS;
                match default_device(input.flow) {
                    Ok((_, id)) if open.as_ref().is_some_and(|o| o.id == id) => {}
                    Ok((device, id)) => {
                        drop(open.take());
                        open = Open::new(input.flow, &device, id).ok();
                    }
                    Err(_) => open = None,
                }
                input.failed.store(open.is_none(), Ordering::SeqCst);
            }
            if open.as_ref().is_some_and(|o| o.read(start, track).is_err()) {
                (open, look) = (None, 0);
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        drop(open);
        if com {
            CoUninitialize();
        }
    }
}

/// Both inputs of a running recording. They are let go with it.
pub struct Sound {
    tracks: [Arc<Mutex<Track>>; 2],
    over: Arc<AtomicBool>,
    written: i64,
}

impl Sound {
    pub fn start(start: i64) -> Self {
        let over = Arc::new(AtomicBool::new(false));
        let tracks = [&COMPUTER, &MICROPHONE].map(|input| {
            let track = Arc::new(Mutex::new(Track::default()));
            let (to, over) = (track.clone(), over.clone());
            std::thread::spawn(move || listen(input, start, &to, &over));
            track
        });
        Self { tracks, over, written: 0 }
    }

    /// The sound from where the last call ended up to `until` (100 ns units), a second at most, and when it begins.
    /// Silence where there was none.
    pub fn take(&mut self, until: i64) -> Option<(i64, Vec<i16>)> {
        let from = self.written;
        let frames = (until * RATE / TICKS - from).min(RATE);
        if frames <= 0 {
            return None;
        }
        let mut sum = vec![0i32; frames as usize * 2];
        for track in &self.tracks {
            track.lock().unwrap_or_else(|e| e.into_inner()).mix(from, &mut sum);
        }
        self.written += frames;
        Some((from * TICKS / RATE, sum.into_iter().map(|s| s.clamp(i16::MIN as i32, i16::MAX as i32) as i16).collect()))
    }
}

impl Drop for Sound {
    fn drop(&mut self) {
        self.over.store(true, Ordering::SeqCst);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn heard(track: &mut Track, from: i64, frames: usize) -> Vec<i32> {
        let mut out = vec![0; frames * 2];
        track.mix(from, &mut out);
        out
    }

    #[test]
    fn a_packet_after_silence_lands_where_it_was_heard() {
        let mut t = Track::default();
        t.put(Some(9600), &[7; 4]);
        let out = heard(&mut t, 0, 9602);
        assert!(out[..19200].iter().all(|s| *s == 0));
        assert_eq!(out[19200..], [7; 4]);
    }

    #[test]
    fn small_jitter_does_not_tear_the_sound() {
        let mut t = Track::default();
        t.put(Some(3), &[1; 960]);
        t.put(Some(470), &[2; 960]);
        t.put(None, &[3; 2]);
        assert_eq!(t.samples.len(), 1922);
        assert!(!t.samples.contains(&0));
    }

    #[test]
    fn drifting_clocks_are_pulled_together() {
        let mut t = Track::default();
        for i in 0..2000i64 {
            t.put(Some(i * 480 + i / 4 + 400), &[1; 960]); // 520 ppm apart, and off from the start
        }
        let off = 2000 * 480 + 500 + 400 - t.samples.len() as i64 / 2;
        assert!(off.abs() <= DRIFT + 2, "{off}");
        assert!(!t.samples.contains(&0));
    }

    #[test]
    fn what_comes_too_late_is_dropped() {
        let mut t = Track::default();
        heard(&mut t, 0, 48_000);
        t.put(Some(40_000), &[5; 960]);
        assert!(t.samples.is_empty());
        t.put(Some(48_000), &[6; 4]);
        assert_eq!(heard(&mut t, 48_000, 3), [6, 6, 6, 6, 0, 0]);
        t.put(Some(RATE * 3600), &[7; 4]);
        assert!(t.samples.is_empty());
    }

    #[test]
    fn two_loud_inputs_do_not_wrap_around() {
        let mut s = Sound { tracks: Default::default(), over: Default::default(), written: 0 };
        for t in &s.tracks {
            t.lock().unwrap().put(Some(0), &[30_000, -30_000]);
        }
        assert_eq!(s.take(TICKS / 1000).map(|(at, d)| (at, d[0], d[1], d.len())), Some((0, i16::MAX, i16::MIN, 96)));
        assert_eq!(s.take(TICKS / 1000), None);
        assert_eq!(s.take(TICKS / 500).map(|(at, _)| at), Some(TICKS / 1000));
        assert_eq!(s.take(TICKS * 3600).map(|(_, d)| d.len()), Some(RATE as usize * 2)); // after sleep, in pieces
    }
}
