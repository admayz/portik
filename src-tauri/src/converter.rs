//! The converter window: pictures, PDF, video, sound and documents into other formats, on this computer.
//! Pictures go through shelf_convert, video and sound through the ffmpeg that comes with the download engine (old Windows
//! formats through Windows itself), documents through Word, Excel, PowerPoint or LibreOffice when one is installed.

use std::io::{BufRead, BufReader};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};

use crate::shelf_convert::reserve;

const NO_WINDOW: u32 = 0x0800_0000;
const DOCUMENT_WAIT: Duration = Duration::from_secs(180);
const GIF_SECONDS: u32 = 60;
const CANCELLED: &str = "Durduruldu";

static PENDING: Mutex<Vec<String>> = Mutex::new(Vec::new());
static CANCEL: AtomicBool = AtomicBool::new(false);
static FFMPEG_PID: AtomicU32 = AtomicU32::new(0);

#[derive(Clone, Copy, PartialEq, Debug)]
enum Kind { Picture, Pdf, Video, Audio, Document, Sheet, Slides, Text }

fn kind_of(ext: &str) -> Option<Kind> {
    Some(match ext {
        "png" | "jpg" | "jpeg" | "webp" | "bmp" | "gif" | "ico" | "tif" | "tiff" | "heic" | "heif" | "avif" => Kind::Picture,
        "pdf" => Kind::Pdf,
        "mp4" | "m4v" | "mov" | "mkv" | "webm" | "flv" | "ts" | "3gp" | "avi" | "wmv" | "asf" => Kind::Video,
        "mp3" | "m4a" | "aac" | "wav" | "flac" | "ogg" | "opus" | "ac3" | "wma" => Kind::Audio,
        "doc" | "docx" | "rtf" | "odt" => Kind::Document,
        "xls" | "xlsx" | "ods" | "csv" => Kind::Sheet,
        "ppt" | "pptx" | "odp" => Kind::Slides,
        "txt" | "md" | "html" | "htm" => Kind::Text,
        _ => return None,
    })
}

/// Formats the shipped ffmpeg can't read and Windows can.
fn for_windows(ext: &str) -> bool {
    matches!(ext, "avi" | "wmv" | "asf" | "wma")
}

/// What this computer has for the work that Portik does not do itself.
#[derive(Default)]
struct Tools { ffmpeg: Option<PathBuf>, word: bool, excel: bool, powerpoint: bool, libre: Option<PathBuf>, edge: Option<PathBuf> }

fn program_files(rest: &str) -> Option<PathBuf> {
    ["ProgramFiles", "ProgramFiles(x86)"].iter().filter_map(std::env::var_os).map(|dir| Path::new(&dir).join(rest)).find(|p| p.is_file())
}

fn registered(name: &str) -> bool {
    use windows::Win32::System::Com::CLSIDFromProgID;
    unsafe { CLSIDFromProgID(&windows_core::HSTRING::from(name)) }.is_ok()
}

fn tools() -> Tools {
    let zip = std::env::current_exe().ok().and_then(|exe| Some(exe.parent()?.join("mdm").join("ffmpeg").join("ffmpeg.zip")));
    Tools {
        ffmpeg: zip.filter(|p| p.is_file()),
        word: registered("Word.Application"),
        excel: registered("Excel.Application"),
        powerpoint: registered("PowerPoint.Application"),
        libre: program_files("LibreOffice\\program\\soffice.exe"),
        edge: program_files("Microsoft\\Edge\\Application\\msedge.exe"),
    }
}

/// The formats a file can become here, and what is missing when there are none.
fn targets(ext: &str, tools: &Tools) -> (Vec<&'static str>, &'static str) {
    let libre = tools.libre.is_some();
    let Some(kind) = kind_of(ext) else { return (vec![], "Bu dosya türü dönüştürülemiyor") };
    let (mut list, missing) = match kind {
        Kind::Picture => return (vec!["pdf", "jpg", "png", "webp", "ico", "gif", "bmp", "tiff"], ""),
        Kind::Pdf => (if tools.word { vec!["jpg", "png", "docx"] } else { vec!["jpg", "png"] }, ""),
        Kind::Video if for_windows(ext) => (vec!["mp4", "mp3", "m4a", "wav"], ""),
        Kind::Audio if for_windows(ext) => (vec!["mp3", "m4a", "wav"], ""),
        Kind::Video | Kind::Audio if tools.ffmpeg.is_none() => (vec![], "Video ve ses aracı bulunamadı, Portik'i yeniden kur"),
        // The same video format stays on offer: it can be made smaller
        Kind::Video => return (vec!["mp4", "mkv", "webm", "mov", "gif", "mp3", "m4a", "wav", "flac", "opus"], ""),
        Kind::Audio => (vec!["mp3", "m4a", "wav", "flac", "opus"], ""),
        Kind::Document if tools.word || libre => (vec!["pdf", "docx", "odt", "rtf", "txt"], ""),
        Kind::Document => (vec![], "Bunun için Word ya da LibreOffice kurulu olmalı"),
        Kind::Sheet if tools.excel || libre => (vec!["pdf", "xlsx", "ods", "csv"], ""),
        Kind::Sheet => (vec![], "Bunun için Excel ya da LibreOffice kurulu olmalı"),
        Kind::Slides if tools.powerpoint || libre => (vec!["pdf", "pptx", "odp"], ""),
        Kind::Slides => (vec![], "Bunun için PowerPoint ya da LibreOffice kurulu olmalı"),
        Kind::Text => {
            let mut list = vec![];
            if tools.edge.is_some() { list.push("pdf"); }
            if tools.word || libre { list.push("docx"); }
            if matches!(ext, "md" | "txt") { list.push("html"); }
            (list, "Bunun için Microsoft Edge kurulu olmalı")
        }
    };
    list.retain(|t| *t != ext);
    (list, missing)
}

fn ext_of(path: &Path) -> String {
    path.extension().unwrap_or_default().to_string_lossy().to_lowercase()
}

/// A scratch folder that goes away with its owner.
struct Scratch(PathBuf);

impl Scratch {
    fn new() -> Result<Self, String> {
        static NEXT: AtomicU32 = AtomicU32::new(0);
        let dir = std::env::temp_dir().join(format!("portik-convert-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        Ok(Self(dir))
    }
    fn join(&self, name: &str) -> PathBuf {
        self.0.join(name)
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// An empty file waiting for its result, deleted again unless it is kept.
struct Place { path: PathBuf, kept: bool }

impl Place {
    /// Beside the original, or in `fallback` when that folder can't be written to.
    fn beside(source: &Path, ext: &str, fallback: Option<&Path>) -> Result<Self, String> {
        let stem = source.file_stem().unwrap_or_default().to_string_lossy();
        reserve(source.parent().unwrap_or(Path::new(".")), &stem, ext)
            .or_else(|e| fallback.ok_or(e).and_then(|dir| reserve(dir, &stem, ext)))
            .map(|path| Self { path, kept: false })
            .map_err(|e| e.to_string())
    }
    fn keep(mut self) -> Result<PathBuf, String> {
        if std::fs::metadata(&self.path).map_or(0, |m| m.len()) == 0 {
            return Err("Sonuç boş çıktı".into());
        }
        self.kept = true;
        Ok(self.path.clone())
    }
}

impl Drop for Place {
    fn drop(&mut self) {
        if !self.kept {
            let _ = std::fs::remove_file(&self.path);
        }
    }
}

/// Runs a program to its end, at most DOCUMENT_WAIT long. The error is the last thing it said. `stops`: Stop ends it at
/// once; Office is left to finish instead, or a hidden Word would stay open.
fn run(command: &mut Command, stops: bool, scratch: &Scratch) -> Result<(), String> {
    let said = scratch.join("said.txt");
    let log = std::fs::File::create(&said).map_err(|e| e.to_string())?;
    let mut child = command.creation_flags(NO_WINDOW).stdin(Stdio::null()).stdout(Stdio::null()).stderr(log).spawn().map_err(|e| e.to_string())?;
    let start = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            break status;
        }
        let stopped = stops && CANCEL.load(Ordering::SeqCst);
        if stopped || start.elapsed() > DOCUMENT_WAIT {
            let _ = Command::new("taskkill").args(["/PID", &child.id().to_string(), "/T", "/F"]).creation_flags(NO_WINDOW).status();
            let _ = child.wait();
            return Err(if stopped { CANCELLED } else { "Çok uzun sürdü, durduruldu" }.into());
        }
        std::thread::sleep(Duration::from_millis(100));
    };
    if status.success() { Ok(()) } else { Err(last_words(&said)) }
}

fn last_words(file: &Path) -> String {
    let bytes = std::fs::read(file).unwrap_or_default();
    let text = String::from_utf8_lossy(&bytes);
    let line = text.lines().map(str::trim).filter(|l| !l.is_empty()).next_back().unwrap_or("Dosya okunamadı");
    line.chars().take(200).collect()
}

// ── Video and sound ──

fn find(dir: &Path, name: &str) -> Option<PathBuf> {
    std::fs::read_dir(dir).ok()?.flatten().find_map(|e| {
        let path = e.path();
        if path.is_dir() { find(&path, name) } else { (e.file_name() == name).then_some(path) }
    })
}

/// Unpacks the shipped ffmpeg the first time. The folder is named after the zip's size, so a newer one is unpacked again.
fn unpack_ffmpeg(zip: &Path, home: &Path) -> Result<PathBuf, String> {
    static ONE: Mutex<()> = Mutex::new(());
    let _one = ONE.lock().map_err(|e| e.to_string())?;
    let size = std::fs::metadata(zip).map_err(|e| e.to_string())?.len();
    let dir = home.join(format!("ffmpeg-{size}"));
    if let Some(exe) = find(&dir, "ffmpeg.exe") {
        return Ok(exe);
    }
    let _ = std::fs::remove_dir_all(home);
    let fresh = home.join("unpacking");
    std::fs::create_dir_all(&fresh).map_err(|e| e.to_string())?;
    let tar = Path::new(&std::env::var_os("SystemRoot").unwrap_or("C:\\Windows".into())).join("System32").join("tar.exe");
    run(Command::new(tar).arg("-xf").arg(zip).arg("-C").arg(&fresh), true, &Scratch::new()?)?;
    std::fs::rename(&fresh, &dir).map_err(|e| e.to_string())?;
    find(&dir, "ffmpeg.exe").ok_or("Video ve ses aracı açılamadı".into())
}

#[derive(Default, Debug, PartialEq)]
struct Probe { seconds: f64, video: Option<String>, size: (u32, u32), audio: Option<String> }

/// Reads what `ffmpeg -i` says about a file.
fn read_probe(text: &str) -> Probe {
    let mut probe = Probe::default();
    for line in text.lines().map(str::trim) {
        if let Some(rest) = line.strip_prefix("Duration: ") {
            let clock: Vec<f64> = rest.split(',').next().unwrap_or("").split(':').filter_map(|p| p.parse().ok()).collect();
            if let [h, m, s] = clock[..] { probe.seconds = h * 3600.0 + m * 60.0 + s; }
        } else if line.starts_with("Stream #") {
            let codec = |rest: &str| rest.split([' ', ',']).next().map(str::to_string);
            if let Some((_, rest)) = line.split_once(" Video: ") {
                if probe.video.is_none() && !line.contains("attached pic") {
                    probe.video = codec(rest);
                    probe.size = rest.split([' ', ',']).filter_map(|w| w.split_once('x')).find_map(|(w, h)| Some((w.parse().ok()?, h.parse().ok()?)).filter(|(w, h)| *w >= 16 && *h >= 16)).unwrap_or((1280, 720));
                }
            } else if let Some((_, rest)) = line.split_once(" Audio: ") {
                if probe.audio.is_none() { probe.audio = codec(rest); }
            }
        }
    }
    probe
}

/// The longest side a video keeps.
fn longest(target: &str, size: &str) -> Option<u32> {
    match (target, size) {
        ("gif", "small") => Some(320),
        ("gif", "medium") => Some(480),
        ("gif", _) => Some(640),
        (_, "small") => Some(854),
        (_, "medium") => Some(1280),
        _ => None,
    }
}

/// Keeps the streams as they are when the new format takes them, which is instant and loses nothing.
fn media_args(target: &str, size: &str, probe: &Probe) -> Vec<String> {
    let video = probe.video.as_deref().unwrap_or("");
    let audio = probe.audio.as_deref().unwrap_or("");
    let mut args: Vec<String> = vec![];
    let mut add = |list: &[&str]| args.extend(list.iter().map(|s| s.to_string()));
    let sound = matches!(target, "mp3" | "m4a" | "wav" | "flac" | "opus");
    if sound {
        add(&["-map", "0:a:0", "-vn"]);
        match target {
            "mp3" if audio == "mp3" => add(&["-c:a", "copy"]),
            "mp3" => add(&["-c:a", "libmp3lame", "-q:a", "2"]),
            "m4a" if audio == "aac" => add(&["-c:a", "copy"]),
            "m4a" => add(&["-c:a", "aac", "-b:a", "192k"]),
            "wav" => add(&["-c:a", "pcm_s16le"]),
            "flac" => add(&["-c:a", "flac"]),
            _ => add(&["-c:a", "libopus", "-b:a", "128k"]),
        }
        return args;
    }
    let side = longest(target, size);
    let scale = match side {
        Some(n) => format!("scale=w='if(gt(iw,ih),min({n},trunc(iw/2)*2),-2)':h='if(gt(iw,ih),-2,min({n},trunc(ih/2)*2))'"),
        None => "scale=w='trunc(iw/2)*2':h='trunc(ih/2)*2'".into(),
    };
    add(&["-map", "0:v:0"]);
    if target == "gif" {
        add(&["-t", &GIF_SECONDS.to_string(), "-r", "12", "-vf", &scale, "-c:v", "mjpeg", "-q:v", "3"]);
        return args;
    }
    add(&["-map", "0:a:0?", "-sn", "-dn"]);
    let keeps = side.is_none() && match target {
        "mkv" => true,
        "webm" => matches!(video, "vp8" | "vp9" | "av1"),
        _ => matches!(video, "h264" | "hevc"),
    };
    if keeps {
        add(&["-c:v", "copy"]);
        if video == "hevc" && target != "mkv" { add(&["-tag:v", "hvc1"]); }
    } else {
        // Neither encoder here picks a good size by itself, so it follows the picture's.
        let (w, h) = (probe.size.0 as f64, probe.size.1 as f64);
        let shrink = side.map_or(1.0, |n| (n as f64 / w.max(h)).min(1.0));
        let pixels = w * h * shrink * shrink;
        let rate = ((pixels * if target == "webm" { 2.0 } else { 3.0 }) as u64).clamp(400_000, 25_000_000).to_string();
        add(&["-vf", &scale, "-pix_fmt", "yuv420p"]);
        if target == "webm" {
            add(&["-c:v", "libvpx-vp9", "-b:v", &rate, "-deadline", "realtime", "-cpu-used", "5", "-row-mt", "1"]);
        } else {
            add(&["-c:v", "libopenh264", "-b:v", &rate]);
        }
    }
    match target {
        "mkv" => add(&["-c:a", "copy"]),
        "webm" if matches!(audio, "opus" | "vorbis") => add(&["-c:a", "copy"]),
        "webm" => add(&["-c:a", "libopus", "-b:a", "128k"]),
        _ if matches!(audio, "aac" | "mp3") => add(&["-c:a", "copy"]),
        _ => add(&["-c:a", "aac", "-b:a", "192k"]),
    }
    if matches!(target, "mp4" | "mov") { add(&["-movflags", "+faststart"]); }
    args
}

fn media(exe: &Path, source: &Path, target: &str, size: &str, out: &Path, progress: &dyn Fn(f64)) -> Result<(), String> {
    let heard = Command::new(exe).args(["-hide_banner", "-nostdin", "-i"]).arg(source).creation_flags(NO_WINDOW).output().map_err(|e| e.to_string())?;
    let probe = read_probe(&String::from_utf8_lossy(&heard.stderr));
    let sound = matches!(target, "mp3" | "m4a" | "wav" | "flac" | "opus");
    if sound && probe.audio.is_none() { return Err("Bu dosyada ses yok".into()); }
    if !sound && probe.video.is_none() { return Err("Bu dosyada görüntü yok".into()); }

    let scratch = Scratch::new()?;
    let result = if target == "gif" { scratch.join("%05d.jpg") } else { out.to_path_buf() };
    let said = scratch.join("said.txt");
    let log = std::fs::File::create(&said).map_err(|e| e.to_string())?;
    let mut child = Command::new(exe)
        .args(["-hide_banner", "-nostdin", "-v", "error", "-nostats", "-progress", "pipe:1", "-y", "-i"]).arg(source)
        .args(media_args(target, size, &probe)).arg(&result)
        .creation_flags(NO_WINDOW).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(log)
        .spawn().map_err(|e| e.to_string())?;
    FFMPEG_PID.store(child.id(), Ordering::SeqCst);
    if CANCEL.load(Ordering::SeqCst) { let _ = child.kill(); } // asked for before there was anything to stop
    let total = if target == "gif" { probe.seconds.min(GIF_SECONDS as f64) } else { probe.seconds };
    for line in child.stdout.take().into_iter().flat_map(|out| BufReader::new(out).lines()).map_while(Result::ok) {
        if let Some(us) = line.strip_prefix("out_time_us=").and_then(|v| v.parse::<f64>().ok()) {
            if total > 0.0 { progress((us / 1e6 / total).clamp(0.0, 1.0)); }
        }
    }
    let status = child.wait();
    FFMPEG_PID.store(0, Ordering::SeqCst);
    if CANCEL.load(Ordering::SeqCst) { return Err(CANCELLED.into()); }
    if !status.map_err(|e| e.to_string())?.success() { return Err(last_words(&said)); }
    if target == "gif" { gif(&scratch.0, out) } else { Ok(()) }
}

fn gif(frames: &Path, out: &Path) -> Result<(), String> {
    use image::codecs::gif::{GifEncoder, Repeat};
    let mut files: Vec<PathBuf> = std::fs::read_dir(frames).map_err(|e| e.to_string())?.flatten().map(|e| e.path()).filter(|p| ext_of(p) == "jpg").collect();
    files.sort();
    let file = std::fs::File::create(out).map_err(|e| e.to_string())?;
    let mut encoder = GifEncoder::new_with_speed(std::io::BufWriter::new(file), 15);
    encoder.set_repeat(Repeat::Infinite).map_err(|e| e.to_string())?;
    for path in files {
        if CANCEL.load(Ordering::SeqCst) { return Err(CANCELLED.into()); }
        let picture = image::open(path).map_err(|e| e.to_string())?.to_rgba8();
        let frame = image::Frame::from_parts(picture, 0, 0, image::Delay::from_numer_denom_ms(1000, 12));
        encoder.encode_frame(frame).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn storage_file(path: &Path) -> windows_core::Result<windows::Storage::StorageFile> {
    windows::Storage::StorageFile::GetFileFromPathAsync(&windows_core::HSTRING::from(path.as_os_str()))?.get()
}

/// AVI, WMV and WMA, with the decoders of Windows.
fn windows_media(source: &Path, target: &str, size: &str, out: &Path, progress: &dyn Fn(f64)) -> Result<(), String> {
    use windows_future::{AsyncActionProgressHandler, AsyncStatus};
    use windows::Media::MediaProperties::{AudioEncodingQuality, MediaEncodingProfile, VideoEncodingQuality};
    use windows::Media::Transcoding::MediaTranscoder;
    let work = || -> windows_core::Result<Option<()>> {
        let profile = match target {
            "mp3" => MediaEncodingProfile::CreateMp3(AudioEncodingQuality::High)?,
            "m4a" => MediaEncodingProfile::CreateM4a(AudioEncodingQuality::High)?,
            "wav" => MediaEncodingProfile::CreateWav(AudioEncodingQuality::High)?,
            _ => MediaEncodingProfile::CreateMp4(match size { "small" => VideoEncodingQuality::Wvga, "medium" => VideoEncodingQuality::HD720p, _ => VideoEncodingQuality::Auto })?,
        };
        let ready = MediaTranscoder::new()?.PrepareFileTranscodeAsync(&storage_file(source)?, &storage_file(out)?, &profile)?.get()?;
        if !ready.CanTranscode()? { return Ok(None); }
        let job = ready.TranscodeAsync()?;
        let (tell, told) = std::sync::mpsc::channel();
        job.SetProgress(&AsyncActionProgressHandler::new(move |_, percent| { let _ = tell.send(*percent); Ok(()) }))?;
        while job.Status()? == AsyncStatus::Started {
            if CANCEL.load(Ordering::SeqCst) { let _ = job.Cancel(); }
            if let Ok(percent) = told.recv_timeout(Duration::from_millis(100)) { progress(percent / 100.0); }
        }
        job.GetResults().map(Some)
    };
    let done = work();
    if CANCEL.load(Ordering::SeqCst) { return Err(CANCELLED.into()); }
    done.map_err(|e| e.message())?.ok_or("Windows bu dosyayı açamıyor".into())
}

// ── PDF ──

/// One picture per page; more than one page goes into a folder of its own.
fn pdf_pages(source: &Path, target: &str, size: &str, fallback: Option<&Path>, progress: &dyn Fn(f64)) -> Result<PathBuf, String> {
    use windows::Data::Pdf::{PdfDocument, PdfPageRenderOptions};
    use windows::Storage::Streams::{DataReader, InMemoryRandomAccessStream};
    let document = storage_file(source).and_then(|file| PdfDocument::LoadFromFileAsync(&file)?.get()).map_err(|_| "PDF açılamadı; bozuk ya da parolalı olabilir")?;
    let count = document.PageCount().map_err(|e| e.message())?;
    let draw = |index: u32| -> windows_core::Result<Vec<u8>> {
        let page = document.GetPage(index)?;
        let area = page.Size()?;
        // Pages are measured at 96 dots an inch: about 200, 144 and 96 come out.
        let zoom = match size { "small" => 1.0, "medium" => 1.5, _ => 2.1 };
        let zoom = f32::min(zoom, 8000.0 / area.Width.max(area.Height).max(1.0));
        let options = PdfPageRenderOptions::new()?;
        options.SetDestinationWidth((area.Width * zoom).max(1.0) as u32)?;
        options.SetDestinationHeight((area.Height * zoom).max(1.0) as u32)?;
        let stream = InMemoryRandomAccessStream::new()?;
        page.RenderWithOptionsToStreamAsync(&stream, &options)?.get()?;
        let length = stream.Size()? as u32;
        let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
        reader.LoadAsync(length)?.get()?;
        let mut bytes = vec![0; length as usize];
        reader.ReadBytes(&mut bytes)?;
        Ok(bytes)
    };
    let picture = |index: u32| -> Result<Vec<u8>, String> {
        let png = draw(index).map_err(|e| e.message())?;
        if target == "png" { return Ok(png); }
        let page = image::load_from_memory(&png).map_err(|e| e.to_string())?;
        crate::shelf_convert::jpeg(&page, 90).map(|(bytes, ..)| bytes)
    };
    if count == 1 {
        let place = Place::beside(source, target, fallback)?;
        std::fs::write(&place.path, picture(0)?).map_err(|e| e.to_string())?;
        return place.keep();
    }
    let stem = source.file_stem().unwrap_or_default().to_string_lossy();
    let dir = new_folder(source.parent().unwrap_or(Path::new(".")), &stem).or_else(|e| fallback.ok_or(e).and_then(|d| new_folder(d, &stem))).map_err(|e| e.to_string())?;
    let digits = count.to_string().len();
    for index in 0..count {
        let page = if CANCEL.load(Ordering::SeqCst) { Err(CANCELLED.into()) } else { picture(index) };
        let written = page.and_then(|bytes| std::fs::write(dir.join(format!("{stem}-{:0digits$}.{target}", index + 1)), bytes).map_err(|e| e.to_string()));
        if let Err(e) = written {
            let _ = std::fs::remove_dir_all(&dir); // made a moment ago, only holds these pages
            return Err(e);
        }
        progress((index + 1) as f64 / count as f64);
    }
    Ok(dir)
}

fn new_folder(parent: &Path, stem: &str) -> std::io::Result<PathBuf> {
    for n in 1.. {
        let dir = parent.join(if n == 1 { stem.to_string() } else { format!("{stem} ({n})") });
        match std::fs::create_dir(&dir) {
            Ok(()) => return Ok(dir),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e),
        }
    }
    unreachable!()
}

// ── Documents ──

/// Macros stay off and nothing is asked. A new Word or Excel is started each time; should Windows ever hand over the
/// user's own, or PowerPoint's only one, it is not hidden or closed and gets its settings back. A made-up password turns
/// the password question of a locked file into an error.
const WORD: &str = r#"
$a = New-Object -ComObject Word.Application
$had = $a.Documents.Count; $s = $a.AutomationSecurity; $q = $a.DisplayAlerts
try { if ($had -eq 0) { $a.Visible = $false }; $a.DisplayAlerts = 0; $a.AutomationSecurity = 3
  $d = $a.Documents.Open($env:PORTIK_IN, $false, $true, $false, 'portik')
  $d.SaveAs2($env:PORTIK_OUT, [int]$env:PORTIK_FORMAT); $d.Close(0)
} finally { if ($had -eq 0) { $a.Quit(0) } else { $a.AutomationSecurity = $s; $a.DisplayAlerts = $q } }"#;
const EXCEL: &str = r#"
$a = New-Object -ComObject Excel.Application
$had = $a.Workbooks.Count; $s = $a.AutomationSecurity; $q = $a.DisplayAlerts; $m = [Type]::Missing
try { if ($had -eq 0) { $a.Visible = $false }; $a.DisplayAlerts = $false; $a.AutomationSecurity = 3
  if ($env:PORTIK_SPLIT) {
    $a.Workbooks.OpenText($env:PORTIK_IN, 65001, 1, 1, 1, $false, $false, ($env:PORTIK_SPLIT -eq ';'), ($env:PORTIK_SPLIT -eq ','))
    $b = $a.ActiveWorkbook
  } else { $b = $a.Workbooks.Open($env:PORTIK_IN, 0, $true, $m, 'portik', $m, $true) }
  if ($env:PORTIK_FORMAT -eq '0') { $b.ExportAsFixedFormat(0, $env:PORTIK_OUT) } else { $b.SaveAs($env:PORTIK_OUT, [int]$env:PORTIK_FORMAT) }
  $b.Close($false)
} finally { if ($had -eq 0) { $a.Quit() } else { $a.AutomationSecurity = $s; $a.DisplayAlerts = $q } }"#;
const POWERPOINT: &str = r#"
$a = New-Object -ComObject PowerPoint.Application
$had = $a.Presentations.Count; $s = $a.AutomationSecurity
try { $a.AutomationSecurity = 3
  $p = $a.Presentations.Open($env:PORTIK_IN, -1, 0, 0)
  $p.SaveCopyAs($env:PORTIK_OUT, [int]$env:PORTIK_FORMAT); $p.Close() } finally { $a.AutomationSecurity = $s; if ($had -eq 0) { $a.Quit() } }"#;

fn office(script: &str, source: &Path, out: &Path, format: u32, split: &str, scratch: &Scratch) -> Result<(), String> {
    let shell = Path::new(&std::env::var_os("SystemRoot").unwrap_or("C:\\Windows".into())).join("System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    let script = format!("$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.Encoding]::UTF8; try {{ {script} }} catch {{ [Console]::Error.WriteLine($_.Exception.Message); exit 1 }}");
    run(Command::new(shell).args(["-NoProfile", "-NonInteractive", "-Sta", "-Command", &script])
        .env("PORTIK_IN", source).env("PORTIK_OUT", out).env("PORTIK_FORMAT", format.to_string()).env("PORTIK_SPLIT", split), false, scratch)
}

/// `reads` names how to read a file whose name does not say it well enough.
fn libre_office(exe: &Path, source: &Path, target: &str, reads: Option<&str>, scratch: &Scratch) -> Result<PathBuf, String> {
    let out = scratch.join("out");
    std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    // A profile of its own: with the user's, a LibreOffice that is already open takes the job and nothing comes out.
    let profile = file_url(&scratch.join("profile"))?;
    let to = match target {
        "csv" => "csv:Text - txt - csv (StarCalc):44,34,76",
        "txt" => "txt:Text (encoded):UTF8",
        "docx" => "docx:MS Word 2007 XML",
        t => t,
    };
    let mut command = Command::new(exe);
    command.arg(format!("-env:UserInstallation={profile}")).args(["--headless", "--norestore"]);
    if let Some(filter) = reads { command.arg(format!("--infilter={filter}")); }
    run(command.args(["--convert-to", to, "--outdir"]).arg(&out).arg(source), true, scratch)?;
    std::fs::read_dir(&out).ok().and_then(|mut d| d.next()?.ok()).map(|e| e.path()).ok_or("LibreOffice bu dosyayı açamadı".into())
}

fn file_url(path: &Path) -> Result<String, String> {
    reqwest::Url::from_file_path(path).map(|u| u.to_string()).map_err(|_| "Dosya yolu okunamadı".into())
}

/// UTF-8, UTF-16 or the code page of this Windows.
fn text_of(bytes: &[u8]) -> String {
    use windows::Win32::Globalization::{MultiByteToWideChar, CP_ACP, MULTI_BYTE_TO_WIDE_CHAR_FLAGS};
    let wide = |b: &[u8], read: fn([u8; 2]) -> u16| String::from_utf16_lossy(&b.chunks_exact(2).map(|c| read([c[0], c[1]])).collect::<Vec<_>>());
    match bytes {
        [0xFF, 0xFE, rest @ ..] => wide(rest, u16::from_le_bytes),
        [0xFE, 0xFF, rest @ ..] => wide(rest, u16::from_be_bytes),
        _ => match std::str::from_utf8(bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes)) {
            Ok(text) => text.into(),
            Err(_) => {
                let mut out = vec![0u16; bytes.len()];
                let n = unsafe { MultiByteToWideChar(CP_ACP, MULTI_BYTE_TO_WIDE_CHAR_FLAGS(0), bytes, Some(&mut out)) };
                String::from_utf16_lossy(&out[..n.max(0) as usize])
            }
        },
    }
}

/// A page for a text or Markdown file. Scripts in it never run.
fn page_of(text: &str, ext: &str, title: &str, base: &str) -> String {
    let plain = |s: &str| s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;");
    let mut body = String::new();
    if ext == "md" {
        use pulldown_cmark::{html, Options, Parser};
        html::push_html(&mut body, Parser::new_ext(text, Options::ENABLE_TABLES | Options::ENABLE_STRIKETHROUGH | Options::ENABLE_TASKLISTS));
    } else {
        body = format!("<pre>{}</pre>", plain(text));
    }
    let base = if base.is_empty() { String::new() } else { format!("<base href=\"{}\">", plain(base)) };
    format!("<!doctype html>\n<html><head><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"script-src 'none'\">{base}<title>{}</title><style>\
body {{ font: 11pt/1.55 'Segoe UI', sans-serif; color: #111; max-width: 780px; margin: 0 auto; }} pre {{ font: 10pt/1.5 Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }} \
img {{ max-width: 100%; }} table {{ border-collapse: collapse; }} th, td {{ border: 1px solid #bbb; padding: 4px 9px; }} blockquote {{ margin-left: 0; padding-left: 14px; border-left: 3px solid #ccc; }}\
</style></head><body>\n{body}\n</body></html>\n", plain(title))
}

fn print_page(edge: &Path, page: &Path, out: &Path, scratch: &Scratch) -> Result<(), String> {
    let mut print = std::ffi::OsString::from("--print-to-pdf=");
    print.push(out);
    let mut profile = std::ffi::OsString::from("--user-data-dir=");
    profile.push(scratch.join("edge"));
    run(Command::new(edge).args(["--headless", "--disable-gpu", "--no-first-run", "--disable-extensions", "--no-pdf-header-footer"]).arg(profile).arg(print).arg(file_url(page)?), true, scratch)?;
    // Edge can hand the page to a second process and leave first.
    for _ in 0..50 {
        if std::fs::metadata(out).is_ok_and(|m| m.len() > 0) { return Ok(()); }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err("Microsoft Edge PDF'i yazamadı".into())
}

fn document(source: &Path, ext: &str, kind: Kind, target: &str, tools: &Tools, fallback: Option<&Path>) -> Result<PathBuf, String> {
    let scratch = Scratch::new()?;
    let made = scratch.join(&format!("made.{target}"));
    let title = source.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let read = || std::fs::read(source).map(|b| text_of(&b)).map_err(|e| e.to_string());
    let base = source.parent().map(|p| p.join("x")).map(|p| file_url(&p)).transpose()?.unwrap_or_default();
    let missing = || Err("Bu dönüştürme için gereken program bulunamadı".to_string());
    let made = match kind {
        Kind::Text if target == "html" => {
            std::fs::write(&made, page_of(&read()?, ext, &title, "")).map_err(|e| e.to_string())?;
            made
        }
        Kind::Text => {
            // A web page is read where it lies, so that its pictures are found.
            let page = if matches!(ext, "html" | "htm") { source.to_path_buf() } else {
                let page = scratch.join("page.html");
                std::fs::write(&page, page_of(&read()?, ext, &title, &base)).map_err(|e| e.to_string())?;
                page
            };
            if target == "pdf" {
                print_page(tools.edge.as_deref().ok_or("Bunun için Microsoft Edge kurulu olmalı")?, &page, &made, &scratch)?;
                made
            } else if tools.word {
                office(WORD, &page, &made, 16, "", &scratch)?;
                made
            } else if let Some(libre) = &tools.libre {
                libre_office(libre, &page, target, Some("HTML (StarWriter)"), &scratch)?
            } else { return missing() }
        }
        Kind::Document | Kind::Pdf if tools.word => {
            let format = match target { "pdf" => 17, "docx" => 16, "odt" => 23, "rtf" => 6, _ => 7 };
            office(WORD, source, &made, format, "", &scratch)?;
            if target == "txt" {
                let text = text_of(&std::fs::read(&made).map_err(|e| e.to_string())?); // Word's plain text is UTF-16
                std::fs::write(&made, text).map_err(|e| e.to_string())?;
            }
            made
        }
        Kind::Sheet => {
            // Turkish Windows separates with semicolons, most programs with commas: the file's first line tells. Excel
            // listens to that only when the file isn't called .csv.
            let (mut input, mut split) = (source.to_path_buf(), "");
            if ext == "csv" {
                let text = read()?;
                let first = text.lines().next().unwrap_or("");
                split = if first.matches(';').count() > first.matches(',').count() { ";" } else { "," };
                input = scratch.join(if tools.excel { "in.txt" } else { "in.csv" });
                std::fs::write(&input, format!("\u{feff}{text}")).map_err(|e| e.to_string())?;
            }
            if tools.excel {
                office(EXCEL, &input, &made, match target { "pdf" => 0, "xlsx" => 51, "ods" => 60, _ => 62 }, split, &scratch)?;
                made
            } else if let Some(libre) = &tools.libre {
                let reads = format!("CSV:{},34,76", if split == ";" { 59 } else { 44 });
                libre_office(libre, &input, target, (ext == "csv").then_some(&reads), &scratch)?
            } else { return missing() }
        }
        Kind::Slides if tools.powerpoint => {
            office(POWERPOINT, source, &made, match target { "pdf" => 32, "pptx" => 24, _ => 35 }, "", &scratch)?;
            made
        }
        Kind::Document | Kind::Slides => match &tools.libre {
            Some(libre) => libre_office(libre, source, target, None, &scratch)?,
            None => return missing(),
        },
        _ => return missing(),
    };
    if CANCEL.load(Ordering::SeqCst) { return Err(CANCELLED.into()); }
    let place = Place::beside(source, target, fallback)?;
    std::fs::copy(&made, &place.path).map_err(|e| e.to_string())?;
    place.keep()
}

// ── Commands ──

fn convert(paths: &[String], target: &str, size: &str, tools: &Tools, home: &Path, fallback: Option<&Path>, progress: &dyn Fn(f64)) -> Result<PathBuf, String> {
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let source = Path::new(paths.first().ok_or("Dosya seçilmedi")?);
    let ext = ext_of(source);
    let kind = kind_of(&ext).ok_or("Bu dosya türü dönüştürülemiyor")?;
    if !targets(&ext, tools).0.contains(&target) { return Err("Bu dosya o biçime dönüştürülemiyor".into()); }
    match kind {
        Kind::Picture => crate::shelf_convert::convert_all(paths, target, size, fallback),
        Kind::Pdf if target != "docx" => pdf_pages(source, target, size, fallback, progress),
        Kind::Video | Kind::Audio => {
            let place = Place::beside(source, target, fallback)?;
            if for_windows(&ext) {
                windows_media(source, target, size, &place.path, progress)?;
            } else {
                let zip = tools.ffmpeg.as_deref().ok_or("Video ve ses aracı bulunamadı, Portik'i yeniden kur")?;
                media(&unpack_ffmpeg(zip, home)?, source, target, size, &place.path, progress)?;
            }
            place.keep()
        }
        kind => document(source, &ext, kind, target, tools, fallback),
    }
}

#[derive(serde::Serialize)]
pub struct Look { path: String, name: String, bytes: u64, kind: String, targets: Vec<&'static str>, note: &'static str }

/// What each file is and what it can become on this computer.
#[tauri::command]
pub async fn converter_look(paths: Vec<String>) -> Vec<Look> {
    tauri::async_runtime::spawn_blocking(move || {
        let tools = tools();
        paths.into_iter().filter_map(|path| {
            let file = Path::new(&path);
            let info = std::fs::metadata(file).ok().filter(|m| m.is_file())?;
            let ext = ext_of(file);
            let (targets, note) = targets(&ext, &tools);
            let kind = kind_of(&ext).map_or("other".into(), |k| format!("{k:?}").to_lowercase());
            Some(Look { name: file.file_name()?.to_string_lossy().into_owned(), bytes: info.len(), kind, note: if targets.is_empty() { note } else { "" }, targets, path })
        }).collect()
    }).await.unwrap_or_default()
}

/// One file (several pictures for one PDF) into one format. `id` comes back with every `converter-progress`.
#[tauri::command]
pub async fn converter_run(app: AppHandle, id: String, paths: Vec<String>, target: String, size: String) -> Result<String, String> {
    CANCEL.store(false, Ordering::SeqCst);
    let home = app.path().app_data_dir().map_err(|e| e.to_string())?.join("converter");
    tauri::async_runtime::spawn_blocking(move || {
        let last = std::cell::Cell::new(-1i32);
        let progress = |done: f64| {
            let percent = (done * 100.0) as i32;
            if last.replace(percent) != percent {
                let _ = app.emit_to(crate::on_demand_windows::CONVERTER, "converter-progress", (&id, percent));
            }
        };
        convert(&paths, &target, &size, &tools(), &home, crate::dock_extras::downloads_dir().as_deref().map(Path::new), &progress)
    }).await.map_err(|e| e.to_string())?.map(|path| path.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn converter_cancel() {
    CANCEL.store(true, Ordering::SeqCst);
    let pid = FFMPEG_PID.load(Ordering::SeqCst);
    if pid != 0 {
        let _ = Command::new("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"]).creation_flags(NO_WINDOW).status();
    }
}

#[tauri::command]
pub async fn converter_reveal(path: String) -> Result<(), String> {
    tauri_plugin_opener::reveal_item_in_dir(&path).map_err(|e| e.to_string())
}

/// Opens the window, with files to put in its list if there are any.
#[tauri::command]
pub fn converter_open(app: AppHandle, paths: Option<Vec<String>>) {
    if let Ok(mut pending) = PENDING.lock() {
        pending.extend(paths.unwrap_or_default());
    }
    crate::on_demand_windows::open(&app, crate::on_demand_windows::CONVERTER);
    let _ = app.emit_to(crate::on_demand_windows::CONVERTER, "converter-files", ());
}

#[tauri::command]
pub fn converter_take() -> Vec<String> {
    PENDING.lock().map(|mut p| std::mem::take(&mut *p)).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    const QUIET: &dyn Fn(f64) = &|_| {};

    fn text(path: &Path) -> String {
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn a_file_is_offered_only_what_this_computer_can_make() {
        let none = Tools::default();
        assert_eq!(targets("docx", &none).0, Vec::<&str>::new());
        assert!(targets("docx", &none).1.contains("Word"));
        assert!(targets("mp4", &none).0.is_empty());
        assert_eq!(targets("wmv", &none).0, ["mp4", "mp3", "m4a", "wav"]);
        let word = Tools { word: true, ..Default::default() };
        assert_eq!(targets("docx", &word).0, ["pdf", "odt", "rtf", "txt"]);
        assert_eq!(targets("pdf", &word).0, ["jpg", "png", "docx"]);
        assert_eq!(targets("pdf", &none).0, ["jpg", "png"]);
        assert!(targets("exe", &word).0.is_empty());
    }

    #[test]
    fn streams_are_kept_when_the_new_format_takes_them() {
        let said = "Input #0, matroska,webm, from 'a.mkv':\n  Duration: 00:01:02.50, start: 0.000000, bitrate: 1 kb/s\n  Stream #0:0: Video: h264 (High) (avc1 / 0x31637661), yuv420p(progressive), 1920x1080 [SAR 1:1 DAR 16:9], 30 fps\n  Stream #0:1(tur): Audio: opus, 48000 Hz, stereo, fltp\n  Stream #0:2: Video: mjpeg, yuvj420p, 300x300 (attached pic)";
        let probe = read_probe(said);
        assert_eq!(probe, Probe { seconds: 62.5, video: Some("h264".into()), size: (1920, 1080), audio: Some("opus".into()) });
        let line = |target, size| media_args(target, size, &probe).join(" ");
        assert!(line("mp4", "full").contains("-c:v copy") && line("mp4", "full").contains("-c:a aac"));
        assert!(line("mp4", "small").contains("libopenh264") && line("mp4", "small").contains("min(854"));
        assert!(line("webm", "full").contains("libvpx-vp9") && line("webm", "full").contains("-c:a copy"));
        assert!(line("mp3", "full").contains("libmp3lame"));
    }

    #[test]
    fn text_of_any_encoding_becomes_a_page_without_scripts() {
        assert_eq!(text_of("\u{feff}ığ".as_bytes()), "ığ");
        assert_eq!(text_of(&[0xFF, 0xFE, 0x31, 0x01]), "ı");
        assert!(page_of("a <b>", "txt", "t", "").contains("<pre>a &lt;b&gt;</pre>"));
        let page = page_of("# Başlık\n\n| a |\n|---|\n| 1 |", "md", "t", "file:///C:/x");
        assert!(page.contains("<h1>Başlık</h1>") && page.contains("<table>") && page.contains("script-src 'none'"));
    }

    #[test]
    fn a_markdown_file_becomes_a_pdf_and_the_pdf_becomes_pictures() {
        let dir = Scratch::new().unwrap();
        let source = dir.join("not ığ.md");
        std::fs::write(&source, format!("# Bir\n\n{}", "satır\n\n".repeat(120))).unwrap();
        let tools = Tools { edge: program_files("Microsoft\\Edge\\Application\\msedge.exe"), ..Default::default() };
        assert!(tools.edge.is_some(), "Edge is part of Windows");
        CANCEL.store(false, Ordering::SeqCst);
        let pdf = convert(&[text(&source)], "pdf", "full", &tools, &dir.0, None, QUIET).unwrap();
        assert!(std::fs::read(&pdf).unwrap().starts_with(b"%PDF"));
        let pages = convert(&[text(&pdf)], "jpg", "medium", &tools, &dir.0, None, QUIET).unwrap();
        assert!(pages.is_dir(), "several pages go into a folder");
        let first = std::fs::read_dir(&pages).unwrap().flatten().next().unwrap().path();
        assert!(image::open(first).unwrap().width() > 800);
        // One page stays one file
        let picture = dir.join("one.png");
        image::RgbImage::from_pixel(300, 200, image::Rgb([200, 30, 30])).save(&picture).unwrap();
        let single = convert(&[text(&picture)], "pdf", "full", &tools, &dir.0, None, QUIET).unwrap();
        let back = convert(&[text(&single)], "png", "full", &tools, &dir.0, None, QUIET).unwrap();
        assert_eq!(back, dir.join("one (2).png"));
        let red = image::open(back).unwrap().to_rgb8().get_pixel(20, 20).0;
        assert!(red[0] > 170 && red[1] < 70, "{red:?}");
    }

    /// Needs the engine (scripts/get-engine.ps1); the test workflow fetches it.
    #[test]
    fn the_shipped_ffmpeg_makes_every_video_and_sound_format() {
        let zip = Path::new(env!("CARGO_MANIFEST_DIR")).join("../engine/mdm/ffmpeg/ffmpeg.zip");
        if !zip.is_file() {
            assert!(std::env::var_os("PORTIK_ENGINE").is_none(), "the engine is missing");
            return;
        }
        let dir = Scratch::new().unwrap();
        let home = dir.join("home");
        let exe = unpack_ffmpeg(&zip, &home).unwrap();
        // A second of moving picture and a tone, written by hand
        for n in 0..25u32 {
            image::RgbImage::from_fn(322, 182, |x, y| image::Rgb([(x + n * 9) as u8, y as u8, 90])).save(dir.join(&format!("in{n:02}.png"))).unwrap();
        }
        let sound: Vec<u8> = (0..44100).flat_map(|i| (((i as f64 * 0.06).sin() * 9000.0) as i16).to_le_bytes()).collect();
        let mut wav = b"RIFF".to_vec();
        wav.extend((36 + sound.len() as u32).to_le_bytes());
        wav.extend(b"WAVEfmt \x10\0\0\0\x01\0\x01\0");
        wav.extend(44100u32.to_le_bytes());
        wav.extend(88200u32.to_le_bytes());
        wav.extend(b"\x02\0\x10\0data");
        wav.extend((sound.len() as u32).to_le_bytes());
        wav.extend(sound);
        std::fs::write(dir.join("tone.wav"), wav).unwrap();
        // The way for old Windows files, on a thread of its own like in the app
        let (tone, out) = (dir.join("tone.wav"), dir.join("windows.m4a"));
        std::fs::write(&out, "").unwrap();
        let place = out.clone();
        std::thread::spawn(move || windows_media(&tone, "m4a", "full", &place, QUIET)).join().unwrap().unwrap();
        let heard = Command::new(&exe).args(["-hide_banner", "-i"]).arg(&out).output().unwrap();
        assert_eq!(read_probe(&String::from_utf8_lossy(&heard.stderr)).audio.as_deref(), Some("aac"));
        let clip = dir.join("clip.mkv");
        let made = Command::new(&exe).args(["-y", "-v", "error", "-framerate", "25", "-i"]).arg(dir.join("in%02d.png")).arg("-i").arg(dir.join("tone.wav"))
            .args(["-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-c:a", "libopus"]).arg(&clip).output().unwrap();
        assert!(made.status.success(), "{}", String::from_utf8_lossy(&made.stderr));

        let tools = Tools { ffmpeg: Some(zip), ..Default::default() };
        CANCEL.store(false, Ordering::SeqCst);
        let mut failed = vec![];
        for (source, list) in [(&clip, targets("mkv", &tools).0), (&dir.join("tone.wav"), targets("wav", &tools).0)] {
            for target in list {
                for size in ["full", "small"] {
                    match convert(&[text(source)], target, size, &tools, &home, None, QUIET) {
                        Err(e) => failed.push(format!("{target} {size}: {e}")),
                        Ok(path) => {
                            let heard = Command::new(&exe).args(["-hide_banner", "-i"]).arg(&path).output().unwrap();
                            let probe = read_probe(&String::from_utf8_lossy(&heard.stderr));
                            let sound = matches!(target, "mp3" | "m4a" | "wav" | "flac" | "opus");
                            let good = if target == "gif" { image::open(&path).is_ok_and(|i| i.width() == 322 || i.width() == 320) } else { probe.audio.is_some() && (sound || probe.video.is_some()) };
                            if !good { failed.push(format!("{target} {size}: {probe:?}")); }
                        }
                    }
                }
            }
        }
        assert!(failed.is_empty(), "{failed:#?}");
    }
}
