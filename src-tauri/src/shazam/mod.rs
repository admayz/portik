//! "Which song is this?": listens to what the computer is playing for a few seconds, turns it into a fingerprint
//! on this machine and asks Shazam (its unofficial API) which track it is. Only the fingerprint is sent, and only
//! when the button is pressed.
mod algorithm;
mod hanning;
mod signature;

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

const RATE: u32 = 16_000;
const LISTEN: Duration = Duration::from_secs(10);

#[derive(Serialize)]
pub struct Song {
    title: String,
    artist: String,
    cover: Option<String>,
    url: Option<String>,
}

/// What the default output plays, as 16 kHz mono (Windows converts for us). Silence produces no packets at all.
fn record() -> windows::core::Result<Vec<i16>> {
    use windows::Win32::Media::Audio::*;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let client: IAudioClient = devices.GetDefaultAudioEndpoint(eRender, eConsole)?.Activate(CLSCTX_ALL, None)?;
        let format = WAVEFORMATEX { wFormatTag: 1, nChannels: 1, nSamplesPerSec: RATE, nAvgBytesPerSec: RATE * 2, nBlockAlign: 2, wBitsPerSample: 16, cbSize: 0 };
        let flags = AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
        client.Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 10_000_000, 0, &format, None)?; // 1 s buffer
        let capture: IAudioCaptureClient = client.GetService()?;
        client.Start()?;
        let mut out: Vec<i16> = Vec::new();
        let start = Instant::now();
        while start.elapsed() < LISTEN {
            std::thread::sleep(Duration::from_millis(100));
            while capture.GetNextPacketSize()? > 0 {
                let (mut data, mut frames, mut flags) = (std::ptr::null_mut(), 0u32, 0u32);
                capture.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                if flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32) != 0 {
                    out.resize(out.len() + frames as usize, 0);
                } else {
                    out.extend_from_slice(std::slice::from_raw_parts(data as *const i16, frames as usize));
                }
                capture.ReleaseBuffer(frames)?;
            }
        }
        client.Stop()?;
        Ok(out)
    }
}

fn audible(samples: &[i16]) -> bool {
    samples.len() >= RATE as usize * 3 && samples.iter().any(|s| s.unsigned_abs() > 300)
}

fn ask(samples: &[i16]) -> Result<Option<Song>, String> {
    let sig = algorithm::SignatureGenerator::make_signature_from_buffer(samples);
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e| e.to_string())?.as_millis() as u64;
    let body = serde_json::json!({
        "geolocation": { "altitude": 300, "latitude": 45, "longitude": 2 },
        "signature": { "samplems": sig.number_samples * 1000 / RATE, "timestamp": now as u32, "uri": sig.encode_to_uri().map_err(|e| e.to_string())? },
        "timestamp": now as u32,
        "timezone": "Europe/Paris"
    });
    // The API wants two ids per request; they only need to differ.
    let url = format!(
        "https://amp.shazam.com/discovery/v5/en/US/android/-/tag/{:08X}-{:04X}-4000-8000-{:012X}/{:08x}-{:04x}-4000-9000-{:012x}?sync=true&webv3=true&sampling=true&connected=&shazamapiversion=v3&sharehub=true&video=v3",
        now as u32, now >> 32, now, (now >> 3) as u32, now >> 40, now ^ 0x5555_5555
    );
    let response = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .and_then(|c| c.post(url).header("User-Agent", "Dalvik/2.1.0 (Linux; U; Android 8.0.0; SM-G930F Build/R16NW)").header("Content-Language", "en_US").header("Content-Type", "application/json").body(body.to_string()).send())
        .map_err(|_| "Shazam'a ulaşılamadı".to_string())?;
    if !response.status().is_success() {
        return Err(format!("Shazam yanıt vermedi ({})", response.status().as_u16()));
    }
    let text = response.text().map_err(|e| e.to_string())?;
    Ok(parse(&serde_json::from_str(&text).map_err(|_| "Shazam yanıtı okunamadı".to_string())?))
}

fn parse(json: &serde_json::Value) -> Option<Song> {
    let track = json.get("track")?;
    let text = |v: &serde_json::Value| v.as_str().map(str::to_string);
    Some(Song {
        title: text(&track["title"])?,
        artist: text(&track["subtitle"]).unwrap_or_default(),
        cover: text(&track["images"]["coverart"]),
        url: text(&track["url"]),
    })
}

static BUSY: AtomicBool = AtomicBool::new(false);

/// `Ok(None)` means it listened but Shazam does not know the song.
#[tauri::command]
pub async fn recognize_song() -> Result<Option<Song>, String> {
    if BUSY.swap(true, Ordering::SeqCst) {
        return Err("Zaten dinliyor".into());
    }
    let out = tauri::async_runtime::spawn_blocking(|| {
        let samples = record().map_err(|_| "Ses yakalanamadı".to_string())?;
        if !audible(&samples) {
            return Err("Bilgisayardan ses gelmiyor".into());
        }
        ask(&samples)
    })
    .await
    .unwrap_or_else(|e| Err(e.to_string()));
    BUSY.store(false, Ordering::SeqCst);
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_melody_gives_a_signature_with_peaks() {
        let samples: Vec<i16> = (0..16_000 * 5)
            .map(|i| {
                let hz = [440.0, 880.0, 1760.0, 660.0][(i / 4000) % 4] as f32;
                ((i as f32 * hz * std::f32::consts::TAU / 16_000.0).sin() * 12_000.0) as i16
            })
            .collect();
        let sig = super::algorithm::SignatureGenerator::make_signature_from_buffer(&samples);
        assert!(sig.frequency_band_to_sound_peaks.values().map(Vec::len).sum::<usize>() > 0);
        let bin = sig.encode_to_binary().unwrap();
        assert_eq!(bin[0..4], [0x80, 0x25, 0xfe, 0xca]);
    }

    /// Talks to Shazam, so it only runs on request: `cargo test --release shazam_accepts -- --ignored`.
    #[test]
    #[ignore]
    fn shazam_accepts_the_request() {
        let noise: Vec<i16> = (0..16_000u32 * 10).map(|i| (((i.wrapping_mul(7919) ^ (i >> 3)) % 20_000) as i32 - 10_000) as i16).collect();
        assert!(super::ask(&noise).unwrap().is_none());
    }

    #[test]
    fn silence_is_not_sent() {
        assert!(!super::audible(&[0; 16_000 * 10]));
        assert!(!super::audible(&[5000; 100])); // too short
    }

    #[test]
    fn reads_a_match_and_a_miss() {
        let hit = serde_json::json!({ "track": { "title": "T", "subtitle": "A", "images": { "coverart": "c" } } });
        let song = super::parse(&hit).unwrap();
        assert_eq!((song.title.as_str(), song.artist.as_str()), ("T", "A"));
        assert!(super::parse(&serde_json::json!({ "matches": [] })).is_none());
    }
}
