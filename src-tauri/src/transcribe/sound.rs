//! A file's sound, read a little at a time by Windows as 16 kHz mono, cut where it is quiet into parts of about five
//! minutes, and each part made a small MP3.
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use windows::core::{Interface, HSTRING};
use windows::Win32::Foundation::E_FAIL;
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

pub const RATE: u64 = 16_000;
const PART: usize = 300 * RATE as usize;
/// The cut is looked for in this much at the end of a part,
const LOOK: usize = 20 * RATE as usize;
/// in the middle of the quietest stretch this long.
const PAUSE: usize = RATE as usize * 3 / 10;
/// About -50 dBFS. A part that never gets louder is not sent: some models make up words for silence.
const AUDIBLE: u64 = 104;

/// Media Foundation, for as long as this lives.
pub struct Media;

impl Media {
    pub fn start() -> Result<Media, String> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            MFStartup(MF_VERSION, MFSTARTUP_FULL).map_err(|e| e.to_string())?;
        }
        Ok(Media)
    }
}

impl Drop for Media {
    fn drop(&mut self) {
        let _ = unsafe { MFShutdown() };
    }
}

fn loudness(samples: &[i16]) -> u64 {
    samples.iter().map(|s| (*s as i64 * *s as i64) as u64).sum()
}

/// Whether any tenth of a second is louder than silence.
pub fn speech(samples: &[i16]) -> bool {
    samples.chunks(RATE as usize / 10).any(|w| loudness(w) > AUDIBLE * AUDIBLE * w.len() as u64)
}

/// Where to cut a full part, so that a word is not cut in two.
fn cut(part: &[i16]) -> usize {
    let from = part.len().saturating_sub(LOOK);
    let starts = (from..=part.len().saturating_sub(PAUSE)).step_by(PAUSE / 6);
    starts.min_by_key(|&at| loudness(&part[at..at + PAUSE])).map_or(part.len(), |at| at + PAUSE / 2)
}

/// Turns PCM of any rate and channels into 16 kHz mono by averaging.
struct Down {
    rate: u64,
    channels: usize,
    phase: u64,
    sum: i64,
    count: i64,
}

impl Down {
    fn new(rate: u64, channels: usize) -> Down {
        Down { rate: rate.max(1), channels: channels.max(1), phase: 0, sum: 0, count: 0 }
    }

    fn take(&mut self, pcm: &[u8], out: &mut Vec<i16>) {
        for frame in pcm.chunks_exact(self.channels * 2) {
            let all: i64 = frame.chunks_exact(2).map(|s| i16::from_le_bytes([s[0], s[1]]) as i64).sum();
            self.sum += all / self.channels as i64;
            self.count += 1;
            self.phase += RATE;
            if self.phase >= self.rate {
                let value = (self.sum / self.count) as i16;
                while self.phase >= self.rate {
                    out.push(value);
                    self.phase -= self.rate;
                }
                (self.sum, self.count) = (0, 0);
            }
        }
    }
}

unsafe fn open(path: &Path) -> windows::core::Result<IMFSourceReader> {
    MFCreateSourceReaderFromURL(&HSTRING::from(path.as_os_str()), None)
}

/// How long the file is, where it says so.
pub fn seconds(path: &Path) -> Option<f64> {
    let _media = Media::start().ok()?;
    unsafe {
        let long = open(path).ok()?.GetPresentationAttribute(MF_SOURCE_READER_MEDIASOURCE.0 as u32, &MF_PD_DURATION).ok()?;
        Some(u64::try_from(&long).ok()? as f64 / 1e7)
    }
}

unsafe fn pcm(format: Option<(u32, u32)>) -> windows::core::Result<IMFMediaType> {
    let t = MFCreateMediaType()?;
    t.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)?;
    t.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_PCM)?;
    t.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16)?;
    if let Some((rate, channels)) = format {
        t.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, rate)?;
        t.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, channels)?;
        t.SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, channels * 2)?;
        t.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, rate * channels * 2)?;
    }
    Ok(t)
}

const SOUND: u32 = MF_SOURCE_READER_FIRST_AUDIO_STREAM.0 as u32;

/// What the reader gives now.
unsafe fn given(reader: &IMFSourceReader) -> windows::core::Result<Down> {
    let t = reader.GetCurrentMediaType(SOUND)?;
    Ok(Down::new(t.GetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND)? as u64, t.GetUINT32(&MF_MT_AUDIO_NUM_CHANNELS)? as usize))
}

/// Hands `each` one part after the other, with the sample it ends at, leaving out the first `from` samples.
pub fn parts(path: &Path, from: u64, go: &dyn Fn() -> bool, each: &mut dyn FnMut(&[i16], u64) -> Result<(), String>) -> Result<(), String> {
    const UNREADABLE: &str = "Bu dosya okunamadı";
    let failed = |_: windows::core::Error| UNREADABLE.to_string();
    unsafe {
        let reader = open(path).map_err(failed)?;
        reader.SetStreamSelection(MF_SOURCE_READER_ALL_STREAMS.0 as u32, false).map_err(failed)?;
        reader.SetStreamSelection(SOUND, true).map_err(|_| "Bu dosyada ses yok")?;
        let wanted = pcm(Some((RATE as u32, 1))).map_err(failed)?;
        if reader.SetCurrentMediaType(SOUND, None, &wanted).is_err() {
            reader.SetCurrentMediaType(SOUND, None, &pcm(None).map_err(failed)?).map_err(failed)?;
        }
        let mut down = given(&reader).map_err(failed)?;
        let (mut held, mut skip, mut done) = (Vec::new(), from, from);
        loop {
            if !go() {
                return Err(String::new());
            }
            let (mut flags, mut found) = (0, None);
            reader.ReadSample(SOUND, 0, None, Some(&mut flags), None, Some(&mut found)).map_err(failed)?;
            if flags & MF_SOURCE_READERF_ERROR.0 as u32 != 0 {
                return Err(UNREADABLE.into());
            }
            if flags & MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED.0 as u32 != 0 {
                down = given(&reader).map_err(failed)?;
            }
            if let Some(sample) = found {
                let buffer = sample.ConvertToContiguousBuffer().map_err(failed)?;
                let (mut data, mut length) = (std::ptr::null_mut(), 0);
                buffer.Lock(&mut data, None, Some(&mut length)).map_err(failed)?;
                down.take(std::slice::from_raw_parts(data, length as usize), &mut held);
                let _ = buffer.Unlock();
            }
            let skipped = skip.min(held.len() as u64);
            held.drain(..skipped as usize);
            skip -= skipped;
            if done + held.len() as u64 > super::MAX_SECONDS * RATE {
                return Err(super::TOO_LONG.into());
            }
            while held.len() >= PART {
                let at = cut(&held[..PART]);
                done += at as u64;
                each(&held[..at], done)?;
                held.drain(..at);
            }
            if flags & MF_SOURCE_READERF_ENDOFSTREAM.0 as u32 != 0 {
                break;
            }
        }
        // Less than a tenth of a second is not worth a request.
        if held.len() >= RATE as usize / 10 {
            each(&held, done + held.len() as u64)?;
        }
    }
    Ok(())
}

/// A file in the temp folder that goes away with its owner.
struct Scratch(PathBuf);

impl Scratch {
    fn new(ext: &str) -> Scratch {
        static NEXT: AtomicU32 = AtomicU32::new(0);
        Scratch(std::env::temp_dir().join(format!("portik-transcript-{}-{}.{ext}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed))))
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

/// Windows' own MP3 encoder, at about 64 kbit/s.
unsafe fn mp3(samples: &[i16], path: &Path) -> windows::core::Result<()> {
    let offered = MFTranscodeGetAudioOutputAvailableTypes(&MFAudioFormat_MP3, MFT_ENUM_FLAG_ALL.0 as u32, None)?;
    let out = (0..offered.GetElementCount()?)
        .filter_map(|i| offered.GetElement(i).ok()?.cast::<IMFMediaType>().ok())
        .filter(|t| t.GetUINT32(&MF_MT_AUDIO_NUM_CHANNELS).ok() == Some(1) && t.GetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND).ok() == Some(RATE as u32))
        .min_by_key(|t| t.GetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND).map_or(u32::MAX, |bytes| bytes.abs_diff(8000)))
        .ok_or(E_FAIL)?;
    let writer = MFCreateSinkWriterFromURL(&HSTRING::from(path.as_os_str()), None, None)?;
    let stream = writer.AddStream(&out)?;
    writer.SetInputMediaType(stream, &pcm(Some((RATE as u32, 1)))?, None)?;
    writer.BeginWriting()?;
    for (second, chunk) in samples.chunks(RATE as usize).enumerate() {
        let bytes: Vec<u8> = chunk.iter().flat_map(|s| s.to_le_bytes()).collect();
        let sample = crate::record::sample(&bytes)?;
        sample.SetSampleTime(second as i64 * 10_000_000)?;
        sample.SetSampleDuration(chunk.len() as i64 * 10_000_000 / RATE as i64)?;
        writer.WriteSample(stream, &sample)?;
    }
    writer.Finalize()
}

fn wav(samples: &[i16]) -> Vec<u8> {
    let size = samples.len() as u32 * 2;
    let mut out = b"RIFF".to_vec();
    out.extend((36 + size).to_le_bytes());
    out.extend(b"WAVEfmt \x10\0\0\0\x01\0\x01\0");
    out.extend((RATE as u32).to_le_bytes());
    out.extend((RATE as u32 * 2).to_le_bytes());
    out.extend(b"\x02\0\x10\0data");
    out.extend(size.to_le_bytes());
    out.extend(samples.iter().flat_map(|s| s.to_le_bytes()));
    out
}

/// A part as the bytes to send, and whether they are MP3: WAV where Windows has no encoder for it.
pub fn encode(samples: &[i16]) -> (Vec<u8>, bool) {
    let file = Scratch::new("mp3");
    match unsafe { mp3(samples, &file.0) }.map_err(|e| e.code()).and_then(|()| std::fs::read(&file.0).map_err(|_| E_FAIL)) {
        Ok(bytes) if !bytes.is_empty() => (bytes, true),
        other => {
            crate::diagnostics::log(&format!("transcript: no MP3 ({:?})", other.err()));
            (wav(samples), false)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(seconds: usize) -> Vec<i16> {
        (0..seconds * RATE as usize).map(|i| ((i as f64 * 0.17).sin() * 9000.0) as i16).collect()
    }

    #[test]
    fn a_part_is_cut_where_it_is_quiet() {
        let mut part = tone(300);
        let quiet = 287 * RATE as usize;
        part[quiet..quiet + RATE as usize / 2].fill(0);
        // Quieter still, but too early to cut at.
        part[100 * RATE as usize..101 * RATE as usize].fill(0);
        let at = cut(&part);
        assert!((quiet..quiet + RATE as usize / 2).contains(&at), "{at}");
    }

    #[test]
    fn silence_is_not_speech() {
        assert!(!speech(&vec![0; RATE as usize]));
        assert!(!speech(&vec![60; RATE as usize]));
        let mut one_word = vec![0; 60 * RATE as usize];
        one_word[RATE as usize..2 * RATE as usize].fill(2000);
        assert!(speech(&one_word));
    }

    #[test]
    fn any_rate_and_channels_become_16_khz_mono() {
        let second = |rate: u64, channels: usize| {
            let mut out = Vec::new();
            let pcm: Vec<u8> = std::iter::repeat_n(1000i16.to_le_bytes(), rate as usize * channels).flatten().collect();
            Down::new(rate, channels).take(&pcm, &mut out);
            assert!(out.iter().all(|s| *s == 1000));
            out.len()
        };
        for (rate, channels) in [(48_000, 2), (44_100, 2), (16_000, 1), (8_000, 1), (48_000, 6)] {
            assert_eq!(second(rate, channels), RATE as usize, "{rate} {channels}");
        }
    }

    /// The samples Windows reads out of a file.
    fn read_back(path: &Path) -> usize {
        let mut all = 0;
        parts(path, 0, &|| true, &mut |samples, _| {
            all += samples.len();
            Ok(())
        })
        .unwrap();
        all
    }

    #[test]
    fn a_long_file_is_read_cut_and_made_mp3() {
        let _media = Media::start().unwrap();
        let mut long = tone(312);
        let quiet = 291 * RATE as usize;
        long[quiet..quiet + RATE as usize].fill(0);
        let source = Scratch::new("wav");
        std::fs::write(&source.0, wav(&long)).unwrap();
        assert!((311.0..313.0).contains(&seconds(&source.0).unwrap()));
        let mut got = Vec::new();
        parts(&source.0, 0, &|| true, &mut |samples, end| {
            got.push((samples.len(), end));
            let (bytes, mp3) = encode(samples);
            assert!(mp3 && bytes.len() < samples.len(), "{} bytes", bytes.len());
            let back = Scratch::new("mp3");
            std::fs::write(&back.0, bytes).unwrap();
            assert!(read_back(&back.0).abs_diff(samples.len()) < RATE as usize);
            Ok(())
        })
        .unwrap();
        assert_eq!(got.len(), 2);
        assert!((quiet..quiet + RATE as usize).contains(&got[0].0), "{got:?}");
        assert_eq!(got[1].1, long.len() as u64);
        // Going on after the first part gives the second one again.
        let mut again = Vec::new();
        parts(&source.0, got[0].1, &|| true, &mut |samples, end| {
            again.push((samples.len(), end));
            Ok(())
        })
        .unwrap();
        assert_eq!(again, got[1..]);
    }

    #[test]
    fn the_sound_of_an_mp4_is_read() {
        let _media = Media::start().unwrap();
        let file = Scratch::new("mp4");
        unsafe {
            let writer = MFCreateSinkWriterFromURL(&HSTRING::from(file.0.as_os_str()), None, None).unwrap();
            let stream = writer.AddStream(&crate::record::sound_kind(&MFAudioFormat_AAC, 20_000).unwrap()).unwrap();
            let input = crate::record::sound_kind(&MFAudioFormat_PCM, 192_000).unwrap();
            input.SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, 4).unwrap();
            writer.SetInputMediaType(stream, &input, None).unwrap();
            writer.BeginWriting().unwrap();
            for second in 0..2 {
                let bytes: Vec<u8> = (0..48_000 * 2).flat_map(|i| (((i as f64 * 0.05).sin() * 9000.0) as i16).to_le_bytes()).collect();
                let sample = crate::record::sample(&bytes).unwrap();
                sample.SetSampleTime(second * 10_000_000).unwrap();
                sample.SetSampleDuration(10_000_000).unwrap();
                writer.WriteSample(stream, &sample).unwrap();
            }
            writer.Finalize().unwrap();
        }
        assert!(read_back(&file.0).abs_diff(2 * RATE as usize) < RATE as usize / 4);
    }
}
