//! Screen recording: the chosen part of the screen with the pointer, what the computer plays and, if wanted, the
//! microphone, as an MP4 (H.264 and AAC) in Videos\Portik. Windows' own encoders do the work, the graphics card's
//! where there is one, so nothing is installed and nothing runs unless a recording does. A small window with a stop
//! button stays out of the picture.
mod screen;
mod sound;

use screen::{Card, Gdi, Screen};
use sound::{Sound, COMPUTER, MICROPHONE};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use windows::core::HSTRING;
use windows::Win32::Foundation::E_FAIL;
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
use windows::Win32::System::Performance::{QueryPerformanceCounter, QueryPerformanceFrequency};
use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED};
use windows::Win32::UI::WindowsAndMessaging::*;

/// One second in the unit of Media Foundation and of sound packets (100 ns).
const TICKS: i64 = 10_000_000;
const FPS: i64 = 30;
/// An hour at the highest bit rate is under 3 GB, clear of the 4 GB some players and drives stop at.
const MAX_SECONDS: u32 = 3600;
const MAX_BITS: u64 = 6_000_000;
/// A recording ends rather than fill the disk.
const KEEP_FREE: u64 = 1 << 30;
const LABEL: &str = "rec";

static ACTIVE: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);
static SECONDS: AtomicU32 = AtomicU32::new(0);
/// The finished file, or why there is none.
static RESULT: Mutex<Option<Result<PathBuf, String>>> = Mutex::new(None);

pub fn active() -> bool {
    ACTIVE.load(Ordering::SeqCst)
}

pub fn stop() {
    STOP.store(true, Ordering::SeqCst);
}

/// Before Portik closes: an MP4 that is not finished cannot be played. Usually a moment; 15 s for a slow disk.
pub fn finish() {
    stop();
    for _ in 0..300 {
        if !active() {
            return;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// Now, on the clock Windows stamps sound packets with.
fn clock() -> i64 {
    let (mut now, mut per_second) = (0, 1);
    unsafe {
        let _ = QueryPerformanceCounter(&mut now);
        let _ = QueryPerformanceFrequency(&mut per_second);
    }
    (now as i128 * TICKS as i128 / per_second.max(1) as i128) as i64
}

fn free_space(dir: &Path) -> Option<u64> {
    let mut free = 0;
    unsafe { GetDiskFreeSpaceExW(&HSTRING::from(dir.as_os_str()), Some(&mut free), None, None) }.ok()?;
    Some(free)
}

/// Enough for sharp text; more than the old recordings only where the picture is large.
fn bit_rate(w: i32, h: i32) -> u32 {
    (w as u64 * h as u64 * FPS as u64 / 16).clamp(750_000, MAX_BITS) as u32
}

/// The turn after the one that began at `at`. Turns that were missed are skipped, not made up for.
fn next_turn(turn: i64, at: i64) -> i64 {
    (at * FPS / TICKS).max(turn) + 1
}

/// Inside the screen it is on, at least 64 pixels, and even: the encoder wants that.
fn fit(x: i32, y: i32, w: i32, h: i32, width: i32, height: i32) -> (i32, i32, i32, i32) {
    let w = (w.clamp(64, width.max(64))) & !1;
    let h = (h.clamp(64, height.max(64))) & !1;
    (x.clamp(0, (width - w).max(0)), y.clamp(0, (height - h).max(0)), w, h)
}

unsafe fn kind(format: &windows::core::GUID, w: i32, h: i32) -> windows::core::Result<IMFMediaType> {
    let t = MFCreateMediaType()?;
    t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)?;
    t.SetGUID(&MF_MT_SUBTYPE, format)?;
    t.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)?;
    t.SetUINT64(&MF_MT_FRAME_SIZE, (w as u64) << 32 | h as u64)?;
    t.SetUINT64(&MF_MT_FRAME_RATE, (FPS as u64) << 32 | 1)?;
    t.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, 1 << 32 | 1)?;
    Ok(t)
}

pub(crate) unsafe fn sound_kind(format: &windows::core::GUID, bytes_per_second: u32) -> windows::core::Result<IMFMediaType> {
    let t = MFCreateMediaType()?;
    t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)?;
    t.SetGUID(&MF_MT_SUBTYPE, format)?;
    t.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16)?;
    t.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, sound::RATE as u32)?;
    t.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, 2)?;
    t.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, bytes_per_second)?;
    Ok(t)
}

pub(crate) unsafe fn sample(bytes: &[u8]) -> windows::core::Result<IMFSample> {
    let buffer = MFCreateMemoryBuffer(bytes.len() as u32)?;
    let mut to = std::ptr::null_mut();
    buffer.Lock(&mut to, None, None)?;
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), to, bytes.len());
    buffer.Unlock()?;
    buffer.SetCurrentLength(bytes.len() as u32)?;
    let sample = MFCreateSample()?;
    sample.AddBuffer(&buffer)?;
    Ok(sample)
}

unsafe fn write_sound(writer: &IMFSinkWriter, stream: u32, sound: &mut Sound, until: i64) -> windows::core::Result<()> {
    while let Some((at, data)) = sound.take(until) {
        let sample = sample(std::slice::from_raw_parts(data.as_ptr() as *const u8, data.len() * 2))?;
        sample.SetSampleTime(at)?;
        sample.SetSampleDuration(data.len() as i64 / 2 * TICKS / sound::RATE)?;
        writer.WriteSample(stream, &sample)?;
    }
    Ok(())
}

/// Why a recording ended by itself.
type Ended = Option<&'static str>;

unsafe fn record(path: &Path, (left, top, w, h): (i32, i32, i32, i32), on_card: bool) -> windows::core::Result<Ended> {
    let mut how = None;
    MFCreateAttributes(&mut how, 2)?;
    let how = how.ok_or(E_FAIL)?;
    let mut screen = if on_card {
        let card = Card::new(left, top, w, h)?;
        how.SetUINT32(&MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, 1)?;
        how.SetUnknown(&MF_SINK_WRITER_D3D_MANAGER, &card.manager)?;
        Screen::Card(Box::new(card))
    } else {
        Screen::Gdi(Gdi::new(left, top, w, h)?)
    };
    let writer = MFCreateSinkWriterFromURL(&HSTRING::from(path.as_os_str()), None, &how)?;
    let out = kind(&MFVideoFormat_H264, w, h)?;
    out.SetUINT32(&MF_MT_AVG_BITRATE, bit_rate(w, h))?;
    let pictures = writer.AddStream(&out)?;
    let input = kind(if on_card { &MFVideoFormat_ARGB32 } else { &MFVideoFormat_RGB32 }, w, h)?;
    input.SetUINT32(&MF_MT_DEFAULT_STRIDE, (w * 4) as u32)?; // positive: rows run top to bottom
    writer.SetInputMediaType(pictures, &input, None)?;
    if let Screen::Card(card) = &mut screen {
        card.prepare(&input)?;
    }
    // There even while both inputs are off, because either can be turned on later.
    let sounds = writer.AddStream(&sound_kind(&MFAudioFormat_AAC, 20_000)?)?;
    let pcm = sound_kind(&MFAudioFormat_PCM, sound::RATE as u32 * 4)?;
    pcm.SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, 4)?;
    writer.SetInputMediaType(sounds, &pcm, None)?;
    writer.BeginWriting()?;

    let start = clock();
    let mut sound = Sound::start(start);
    let written = (|| -> windows::core::Result<Ended> {
        let (mut turn, mut checked) = (0, 0);
        let ended = loop {
            let wait = start + turn * TICKS / FPS - clock();
            std::thread::sleep(Duration::from_micros(wait.max(0) as u64 / 10));
            let at = clock() - start;
            let seconds = (at / TICKS) as u32;
            SECONDS.store(seconds, Ordering::Relaxed);
            if STOP.load(Ordering::SeqCst) {
                break None;
            }
            if seconds >= MAX_SECONDS {
                break Some("1 saatlik sınır doldu");
            }
            if seconds >= checked + 5 {
                checked = seconds;
                if path.parent().and_then(free_space).is_some_and(|free| free < KEEP_FREE) {
                    break Some("Diskte yer azaldı");
                }
            }
            if let Some(picture) = screen.frame()? {
                picture.SetSampleTime(at)?;
                picture.SetSampleDuration(TICKS / FPS)?;
                writer.WriteSample(pictures, &picture)?;
            }
            write_sound(&writer, sounds, &mut sound, at - sound::LAG)?;
            turn = next_turn(turn, at);
        };
        // The last moments of sound are still on their way.
        let end = clock() - start;
        std::thread::sleep(Duration::from_millis(120));
        write_sound(&writer, sounds, &mut sound, end)?;
        Ok(ended)
    })();
    // Also after an error, or everything recorded so far could not be played.
    let closed = writer.Finalize();
    written.and_then(|ended| closed.map(|_| ended))
}

/// On the graphics card first; when that fails at the start, once more without it.
unsafe fn record_somehow(path: &Path, area: (i32, i32, i32, i32)) -> windows::core::Result<Ended> {
    match record(path, area, true) {
        Err(e) if SECONDS.load(Ordering::Relaxed) < 3 => {
            crate::diagnostics::log(&format!("recording without the graphics card: {e}"));
            record(path, area, false)
        }
        done => done,
    }
}

/// The stop button's window: below the middle of the screen, and left out of what is recorded.
fn show_controls(app: &AppHandle, screen: windows::Win32::Foundation::RECT) {
    if let Some(old) = app.get_webview_window(LABEL) {
        let _ = old.destroy();
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(100)).await; // let an old one go
        let built = tauri::WebviewWindowBuilder::new(&app, LABEL, tauri::WebviewUrl::App("shot.html".into()))
            .additional_browser_args(crate::webview_args::get())
            .title("Portik recording")
            .decorations(false)
            .transparent(true)
            .resizable(false)
            .maximizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false)
            .focused(false)
            .visible(false)
            .build();
        match built {
            Ok(win) => {
                let scale = win.scale_factor().unwrap_or(1.0);
                let (w, h) = ((540.0 * scale) as i32, (56.0 * scale) as i32);
                let _ = win.set_size(tauri::PhysicalSize::new(w as u32, h as u32));
                let _ = win.set_position(tauri::PhysicalPosition::new((screen.left + screen.right - w) / 2, screen.bottom - h - (90.0 * scale) as i32));
                if let Ok(hwnd) = win.hwnd() {
                    let _ = unsafe { SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE) };
                }
                let _ = win.show();
                win.on_window_event(|e| {
                    if matches!(e, tauri::WindowEvent::Destroyed) {
                        stop();
                    }
                });
            }
            Err(e) => {
                crate::diagnostics::log(&format!("recording window: {e}"));
                stop();
            }
        }
    });
}

/// Which sounds are recorded; also while it runs.
#[tauri::command]
pub fn record_sound(sound: bool, mic: bool) {
    COMPUTER.wanted.store(sound, Ordering::SeqCst);
    MICROPHONE.wanted.store(mic, Ordering::SeqCst);
}

/// Records the part `x, y, w, h` of the screen the overlay was on, until stopped.
#[tauri::command]
pub fn record_start(app: AppHandle, x: i32, y: i32, w: i32, h: i32, sound: bool, mic: bool) {
    let Some(screen) = crate::shot::captured_screen() else { return };
    if ACTIVE.swap(true, Ordering::SeqCst) {
        return;
    }
    STOP.store(false, Ordering::SeqCst);
    SECONDS.store(0, Ordering::Relaxed);
    record_sound(sound, mic);
    *RESULT.lock().unwrap_or_else(|e| e.into_inner()) = None;
    let (x, y, w, h) = fit(x, y, w, h, screen.right - screen.left, screen.bottom - screen.top);
    let dir = app.path().video_dir().map(|d| d.join("Portik"));
    show_controls(&app, screen);
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(400)); // the overlay has to be gone
        let done = dir.map_err(|e| e.to_string()).and_then(|dir| {
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            if free_space(&dir).is_some_and(|free| free < KEEP_FREE) {
                return Err("Diskte yer az".into());
            }
            let path = dir.join(format!("Portik_{}.mp4", chrono::Local::now().format("%Y-%m-%d_%H-%M-%S")));
            unsafe {
                let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
                MFStartup(MF_VERSION, MFSTARTUP_FULL).map_err(|e| e.to_string())?;
                SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED); // or a long one goes dark
                let result = record_somehow(&path, (screen.left + x, screen.top + y, w, h));
                SetThreadExecutionState(ES_CONTINUOUS);
                let _ = MFShutdown();
                if let Some(why) = result.map_err(|e| e.to_string())? {
                    let _ = app.emit("notification-toast", serde_json::json!({ "app": "Ekran kaydı", "title": "Kayıt durdu ve kaydedildi", "body": why, "icon": null, "aumid": "" }));
                }
            }
            Ok(path)
        });
        if let Err(e) = &done {
            crate::diagnostics::log(&format!("recording: {e}"));
        }
        *RESULT.lock().unwrap_or_else(|e| e.into_inner()) = Some(done);
        ACTIVE.store(false, Ordering::SeqCst);
    });
}

#[tauri::command]
pub fn record_stop() {
    stop();
}

/// What the little window shows: seconds while recording, then the file or the reason there is none.
#[tauri::command]
pub fn record_status() -> serde_json::Value {
    let result = RESULT.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let (file, error, size) = match result {
        Some(Ok(p)) => (p.file_name().map(|n| n.to_string_lossy().into_owned()), None, std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0)),
        Some(Err(e)) => (None, Some(e), 0),
        None => (None, None, 0),
    };
    let failed = |input: &sound::Input| input.failed.load(Ordering::SeqCst);
    serde_json::json!({ "seconds": SECONDS.load(Ordering::Relaxed), "file": file, "error": error, "size": size, "soundFailed": failed(&COMPUTER), "micFailed": failed(&MICROPHONE) })
}

fn finished() -> Option<PathBuf> {
    RESULT.lock().unwrap_or_else(|e| e.into_inner()).clone().and_then(Result::ok)
}

#[tauri::command]
pub fn record_share(app: AppHandle, days: u32) {
    if let Some(path) = finished() {
        crate::share::share_file(app, path, days);
    }
}

#[tauri::command]
pub fn record_reveal() {
    if let Some(path) = finished() {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("explorer.exe").raw_arg(format!("/select,\"{}\"", path.display())).spawn();
    }
}

#[tauri::command]
pub async fn record_transcript(app: AppHandle) {
    if let Some(path) = finished() {
        crate::transcribe::open(app, Some(path), false).await;
    }
}

#[tauri::command]
pub fn record_close(window: tauri::Window) {
    stop();
    if window.label() == LABEL {
        let _ = window.destroy();
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn the_recorded_part_stays_on_screen_and_even() {
        assert_eq!(super::fit(10, 10, 301, 201, 1920, 1080), (10, 10, 300, 200));
        assert_eq!(super::fit(1900, -5, 5000, 3, 1920, 1080), (0, 0, 1920, 64));
        assert_eq!(super::fit(1900, 1070, 100, 100, 1920, 1080), (1820, 980, 100, 100));
    }

    #[test]
    fn a_slow_moment_skips_pictures_instead_of_rushing_after_them() {
        use super::{next_turn, FPS, TICKS};
        assert_eq!(next_turn(0, 0), 1);
        // The start of a turn is rounded down, and must not come twice.
        assert!((0..100).all(|t| next_turn(t, t * TICKS / FPS) == t + 1));
        assert_eq!(next_turn(3, TICKS), FPS + 1);
    }

    #[test]
    fn an_hour_stays_under_4_gb() {
        let bytes = (super::bit_rate(7680, 4320) as u64 / 8 + 20_000) * super::MAX_SECONDS as u64;
        assert!(bytes < 3_000_000_000);
        assert_eq!(super::bit_rate(1920, 1080), 3_888_000);
    }

    /// Records for real, both ways, and reads back what came out.
    #[test]
    fn a_recording_has_picture_and_sound() {
        use super::*;
        use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
        let path = std::env::temp_dir().join("portik-recording-test.mp4");
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            MFStartup(MF_VERSION, MFSTARTUP_FULL).unwrap();
            for on_card in [true, false] {
                STOP.store(false, Ordering::SeqCst);
                SECONDS.store(0, Ordering::SeqCst);
                // 3 s of recording, however long a busy machine takes to begin.
                let (over, ended) = std::sync::mpsc::channel::<()>();
                let stopper = std::thread::spawn(move || {
                    let begun = std::time::Instant::now();
                    while SECONDS.load(Ordering::SeqCst) < 3 && begun.elapsed() < Duration::from_secs(60) {
                        if ended.recv_timeout(Duration::from_millis(50)) != Err(std::sync::mpsc::RecvTimeoutError::Timeout) {
                            return;
                        }
                    }
                    stop();
                });
                let done = record(&path, (0, 0, 640, 360), on_card);
                drop(over);
                stopper.join().unwrap();
                if let Err(e) = done {
                    assert!(on_card, "{e}");
                    println!("no recording on this machine's graphics card: {e}");
                    continue;
                }
                let reader = MFCreateSourceReaderFromURL(&HSTRING::from(path.as_os_str()), None).unwrap();
                for (stream, least) in [(MF_SOURCE_READER_FIRST_VIDEO_STREAM, 45), (MF_SOURCE_READER_FIRST_AUDIO_STREAM, 100)] {
                    let (mut count, mut last) = (0, 0);
                    loop {
                        let (mut flags, mut at, mut found) = (0, 0, None);
                        reader.ReadSample(stream.0 as u32, 0, None, Some(&mut flags), Some(&mut at), Some(&mut found)).unwrap();
                        if found.is_some() {
                            (count, last) = (count + 1, at);
                        }
                        if flags & MF_SOURCE_READERF_ENDOFSTREAM.0 as u32 != 0 {
                            break;
                        }
                    }
                    println!("card {on_card}, stream {:x}: {count} samples, last at {last}", stream.0);
                    assert!(count >= least, "{count}");
                    assert!((2 * TICKS..4 * TICKS).contains(&last), "{last}");
                }
            }
            let _ = MFShutdown();
        }
        let _ = std::fs::remove_file(path);
    }
}
