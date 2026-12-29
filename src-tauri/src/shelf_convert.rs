//! Turns pictures into PDF or another picture format, for the shelf and the converter window. Results go next to the original, which is never touched.
//! The PDF writer is adapted from Kiro (GPLv3, https://github.com/fruyorsan/kiro).

use std::path::{Path, PathBuf};

use image::{DynamicImage, ImageDecoder, ImageFormat, RgbImage};

const PAGE_POINTS: f64 = 842.0; // the long side of A4

/// JPEG quality and the longest side left after shrinking.
fn size_of(size: &str) -> (u8, Option<u32>) {
    match size {
        "medium" => (82, Some(2560)),
        "small" => (70, Some(1600)),
        _ => (92, None),
    }
}

/// HEIC and AVIF photos, with the picture codecs of Windows.
fn open_with_windows(path: &Path) -> windows_core::Result<DynamicImage> {
    use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapDecoder, BitmapPixelFormat, BitmapTransform, ColorManagementMode, ExifOrientationMode};
    use windows::Storage::{FileAccessMode, StorageFile};
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
    let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let file = StorageFile::GetFileFromPathAsync(&windows_core::HSTRING::from(path.as_os_str()))?.get()?;
    let decoder = BitmapDecoder::CreateAsync(&file.OpenAsync(FileAccessMode::Read)?.get()?)?.get()?;
    let (w, h) = (decoder.OrientedPixelWidth()?, decoder.OrientedPixelHeight()?);
    let pixels = decoder.GetPixelDataTransformedAsync(BitmapPixelFormat::Rgba8, BitmapAlphaMode::Straight, &BitmapTransform::new()?, ExifOrientationMode::RespectExifOrientation, ColorManagementMode::ColorManageToSRgb)?.get()?.DetachPixelData()?;
    image::RgbaImage::from_raw(w, h, pixels.to_vec()).map(DynamicImage::ImageRgba8).ok_or_else(|| windows::Win32::Foundation::E_FAIL.into())
}

fn shrink(img: DynamicImage, longest: Option<u32>) -> DynamicImage {
    match longest {
        Some(side) if img.width().max(img.height()) > side => img.resize(side, side, image::imageops::FilterType::Lanczos3),
        _ => img,
    }
}

fn open(path: &Path, longest: Option<u32>) -> Result<DynamicImage, String> {
    if path.extension().is_some_and(|e| ["heic", "heif", "avif"].iter().any(|x| e.eq_ignore_ascii_case(x))) {
        return open_with_windows(path).map(|img| shrink(img, longest)).map_err(|_| "Windows bu resmi açamıyor. Microsoft Store'dan HEIF, HEVC ya da AV1 uzantısı gerekebilir".into());
    }
    let mut reader = image::ImageReader::open(path).and_then(|r| r.with_guessed_format()).map_err(|e| e.to_string())?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(20_000);
    limits.max_image_height = Some(20_000);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().map_err(|e| e.to_string())?;
    let turn = decoder.orientation().map_err(|e| e.to_string())?;
    let mut img = DynamicImage::from_decoder(decoder).map_err(|e| e.to_string())?;
    img.apply_orientation(turn); // phone photos are stored sideways
    Ok(shrink(img, longest))
}

/// JPEG and PDF have no transparency: it becomes white.
fn on_white(img: &DynamicImage) -> RgbImage {
    if !img.color().has_alpha() {
        return img.to_rgb8();
    }
    let rgba = img.to_rgba8();
    RgbImage::from_fn(rgba.width(), rgba.height(), |x, y| {
        let [r, g, b, a] = rgba.get_pixel(x, y).0;
        let mix = |c: u8| ((c as u32 * a as u32 + 255 * (255 - a as u32)) / 255) as u8;
        image::Rgb([mix(r), mix(g), mix(b)])
    })
}

pub fn jpeg(img: &DynamicImage, quality: u8) -> Result<(Vec<u8>, u32, u32), String> {
    let rgb = on_white(img);
    let mut out = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, quality).encode_image(&rgb).map_err(|e| e.to_string())?;
    Ok((out, rgb.width(), rgb.height()))
}

fn encode(img: &DynamicImage, format: ImageFormat, quality: u8) -> Result<Vec<u8>, String> {
    if format == ImageFormat::Jpeg {
        return jpeg(img, quality).map(|(bytes, ..)| bytes);
    }
    let img = match format {
        ImageFormat::Ico => DynamicImage::ImageRgba8(img.thumbnail(256, 256).to_rgba8()),
        _ if img.color().has_alpha() => DynamicImage::ImageRgba8(img.to_rgba8()),
        _ => DynamicImage::ImageRgb8(img.to_rgb8()),
    };
    let mut out = std::io::Cursor::new(Vec::new());
    img.write_to(&mut out, format).map_err(|e| e.to_string())?;
    Ok(out.into_inner())
}

/// One page per JPEG, each as large as its picture and at most as long as A4.
fn pdf(pages: &[(Vec<u8>, u32, u32)]) -> Vec<u8> {
    let mut out = b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n".to_vec();
    let mut offsets = Vec::new();
    let mut object = |out: &mut Vec<u8>, head: String, stream: Option<&[u8]>| {
        offsets.push(out.len());
        out.extend(format!("{} 0 obj\n{head}\n", offsets.len()).bytes());
        if let Some(bytes) = stream {
            out.extend(b"stream\n");
            out.extend(bytes);
            out.extend(b"\nendstream\n");
        }
        out.extend(b"endobj\n");
    };
    let kids: Vec<String> = (0..pages.len()).map(|i| format!("{} 0 R", 3 + i * 3)).collect();
    object(&mut out, "<< /Type /Catalog /Pages 2 0 R >>".into(), None);
    object(&mut out, format!("<< /Type /Pages /Kids [{}] /Count {} >>", kids.join(" "), pages.len()), None);
    for (i, (bytes, w, h)) in pages.iter().enumerate() {
        let id = 3 + i * 3;
        let fit = (PAGE_POINTS / *w.max(h) as f64).min(1.0);
        let (pw, ph) = (*w as f64 * fit, *h as f64 * fit);
        object(&mut out, format!("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {pw:.2} {ph:.2}] /Resources << /XObject << /Im0 {} 0 R >> >> /Contents {} 0 R >>", id + 1, id + 2), None);
        object(&mut out, format!("<< /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length {} >>", bytes.len()), Some(bytes));
        let draw = format!("q {pw:.2} 0 0 {ph:.2} 0 0 cm /Im0 Do Q");
        object(&mut out, format!("<< /Length {} >>", draw.len()), Some(draw.as_bytes()));
    }
    let xref = out.len();
    out.extend(format!("xref\n0 {}\n0000000000 65535 f \n", offsets.len() + 1).bytes());
    for offset in &offsets {
        out.extend(format!("{offset:010} 00000 n \n").bytes());
    }
    out.extend(format!("trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n", offsets.len() + 1).bytes());
    out
}

/// Creates an empty `stem.ext`, or `stem (2).ext` when that name is taken, never over another file.
pub fn reserve(dir: &Path, stem: &str, ext: &str) -> std::io::Result<PathBuf> {
    for n in 1.. {
        let path = dir.join(if n == 1 { format!("{stem}.{ext}") } else { format!("{stem} ({n}).{ext}") });
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(_) => return Ok(path),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e),
        }
    }
    unreachable!()
}

fn write_new(dir: &Path, stem: &str, ext: &str, bytes: &[u8]) -> std::io::Result<PathBuf> {
    let path = reserve(dir, stem, ext)?;
    std::fs::write(&path, bytes).map(|()| path.clone()).inspect_err(|_| { let _ = std::fs::remove_file(&path); })
}

#[derive(serde::Serialize, Default, Debug)]
pub struct Converted {
    paths: Vec<String>,
    /// The pictures that could not be read or written.
    failed: Vec<String>,
    /// Why the first of them failed.
    #[serde(skip)]
    why: Option<String>,
}

/// `fallback` takes the result when the picture's own folder can't be written to.
pub fn convert(paths: &[String], target: &str, size: &str, fallback: Option<&Path>) -> Result<Converted, String> {
    let (quality, longest) = size_of(size);
    let format = match target {
        "pdf" => None,
        "jpg" => Some(ImageFormat::Jpeg),
        "png" => Some(ImageFormat::Png),
        "webp" => Some(ImageFormat::WebP),
        "ico" => Some(ImageFormat::Ico),
        "gif" => Some(ImageFormat::Gif),
        "bmp" => Some(ImageFormat::Bmp),
        "tiff" => Some(ImageFormat::Tiff),
        _ => return Err(format!("unknown format: {target}")),
    };
    let mut done = Converted::default();
    let save = |source: &Path, bytes: &[u8]| {
        let stem = source.file_stem().unwrap_or_default().to_string_lossy();
        write_new(source.parent().unwrap_or(Path::new(".")), &stem, target, bytes)
            .or_else(|e| fallback.ok_or(e).and_then(|dir| write_new(dir, &stem, target, bytes)))
            .map(|path| path.to_string_lossy().into_owned())
            .map_err(|e| e.to_string())
    };
    let mut why = None;
    let mut pages = Vec::new();
    let mut first = None;
    for source in paths.iter().map(Path::new) {
        let result = open(source, longest).and_then(|img| match format {
            Some(format) => encode(&img, format, quality).and_then(|bytes| save(source, &bytes)).map(|path| done.paths.push(path)),
            None => jpeg(&img, quality).map(|page| {
                pages.push(page);
                first.get_or_insert(source);
            }),
        });
        if let Err(e) = result {
            why.get_or_insert(e);
            done.failed.push(source.to_string_lossy().into_owned());
        }
    }
    if let Some(first) = first {
        done.paths.push(save(first, &pdf(&pages))?);
    }
    done.why = why;
    Ok(done)
}

/// One picture into one file, or all of them into one PDF; every one must work.
pub fn convert_all(paths: &[String], target: &str, size: &str, fallback: Option<&Path>) -> Result<PathBuf, String> {
    let paths = if target == "pdf" { paths } else { &paths[..1] };
    let done = convert(paths, target, size, fallback)?;
    match (done.paths.first(), done.failed.first()) {
        (Some(path), None) => Ok(path.into()),
        (made, failed) => {
            if let Some(path) = made { let _ = std::fs::remove_file(path); } // a PDF with pictures missing
            let name = failed.and_then(|f| Path::new(f).file_name()).unwrap_or_default().to_string_lossy();
            Err(format!("{name}: {}", done.why.unwrap_or_default()))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("portik-convert-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn picture(dir: &Path, name: &str, w: u32, h: u32) -> String {
        let path = dir.join(name);
        image::RgbaImage::from_fn(w, h, |x, _| image::Rgba([200, 30, 30, if x < w / 2 { 0 } else { 255 }])).save(&path).unwrap();
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn every_format_is_written_next_to_the_picture_and_opens_again() {
        let dir = folder("formats");
        let source = picture(&dir, "a.png", 600, 300);
        for (target, w) in [("jpg", 600), ("webp", 600), ("ico", 256), ("gif", 600), ("bmp", 600), ("tiff", 600), ("png", 600)] {
            let done = convert(&[source.clone()], target, "full", None).unwrap();
            assert!(done.failed.is_empty(), "{target}: {done:?}");
            let name = if target == "png" { "a (2).png".into() } else { format!("a.{target}") };
            assert_eq!(done.paths, [dir.join(name).to_string_lossy()]);
            assert_eq!(image::open(&done.paths[0]).unwrap().width(), w, "{target}");
        }
        let jpg = image::open(dir.join("a.jpg")).unwrap().to_rgb8();
        assert!(jpg.get_pixel(20, 20).0.iter().all(|c| *c > 245), "clear parts turn white");
        assert_eq!(image::open(&source).unwrap().width(), 600, "the original stays");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn pictures_become_one_pdf_whose_table_points_at_every_object() {
        let dir = folder("pdf");
        let broken = dir.join("b.png");
        std::fs::write(&broken, "not a picture").unwrap();
        let paths = [picture(&dir, "one.png", 2000, 1000), broken.to_string_lossy().into_owned(), picture(&dir, "two.png", 40, 80)];
        let done = convert(&paths, "pdf", "small", None).unwrap();
        assert_eq!((done.paths.len(), done.failed.as_slice()), (1, [broken.to_string_lossy().into_owned()].as_slice()));
        let bytes = std::fs::read(&done.paths[0]).unwrap();
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("/Count 2") && text.contains("[0 0 842.00 421.00]") && text.contains("[0 0 40.00 80.00]") && text.contains("/Width 1600"));
        let at = |needle: &[u8]| bytes.windows(needle.len()).rposition(|w| w == needle).unwrap();
        let table = String::from_utf8(bytes[at(b"\nxref\n") + 1..].to_vec()).unwrap();
        for (i, line) in table.lines().skip(3).take(8).enumerate() {
            let offset: usize = line[..10].parse().unwrap();
            assert!(bytes[offset..].starts_with(format!("{} 0 obj", i + 1).as_bytes()), "object {}", i + 1);
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_folder_that_cannot_be_written_uses_the_other_one() {
        let dir = folder("fallback");
        assert!(write_new(&dir.join("missing"), "a", "png", b"x").is_err());
        assert_eq!(write_new(&dir, "a", "png", b"x").unwrap(), dir.join("a.png"));
        assert!(convert(&[], "exe", "full", None).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
