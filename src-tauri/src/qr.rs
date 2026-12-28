//! QR codes: one for a link or a piece of text floats on the screen for a phone to read, and one inside a chosen
//! part of the screen is read onto the clipboard.
use tauri::{AppHandle, Emitter};

fn toast(app: &AppHandle, title: &str, body: &str, url: Option<&str>) {
    let _ = app.emit("notification-toast", serde_json::json!({ "app": "QR kod", "title": title, "body": body, "icon": null, "aumid": "", "url": url }));
}

/// Black squares on white with the quiet border phones need, as PNG.
pub fn picture(text: &str) -> Option<Vec<u8>> {
    let code = qrcode::QrCode::new(text.as_bytes()).ok()?;
    let (n, cells) = (code.width(), code.to_colors());
    let scale = (360 / (n + 8)).max(3);
    let side = ((n + 8) * scale) as u32;
    let drawn = image::GrayImage::from_fn(side, side, |x, y| {
        let (cx, cy) = ((x as usize / scale).wrapping_sub(4), (y as usize / scale).wrapping_sub(4));
        image::Luma([if cx < n && cy < n && cells[cy * n + cx] == qrcode::Color::Dark { 0 } else { 255 }])
    });
    let mut png = std::io::Cursor::new(Vec::new());
    drawn.write_to(&mut png, image::ImageFormat::Png).ok()?;
    Some(png.into_inner())
}

/// The first QR code found in a PNG.
pub fn read(png: &[u8]) -> Option<String> {
    let grey = image::load_from_memory_with_format(png, image::ImageFormat::Png).ok()?.to_luma8();
    let (w, h) = (grey.width() as usize, grey.height() as usize);
    let mut prepared = rqrr::PreparedImage::prepare_from_greyscale(w, h, |x, y| grey.get_pixel(x as u32, y as u32).0[0]);
    prepared.detect_grids().iter().find_map(|g| g.decode().ok().map(|(_, text)| text))
}

/// Copies what a code in the picture says. A web address can be opened by clicking the card, never by itself.
pub fn copy_from(app: AppHandle, png: Vec<u8>) {
    std::thread::spawn(move || match read(&png) {
        Some(text) if crate::clipboard::copy_to_clipboard(text.clone()) => {
            let url = (text.starts_with("https://") || text.starts_with("http://")).then_some(text.as_str());
            toast(&app, "QR kopyalandı", &text.chars().take(120).collect::<String>(), url);
        }
        _ => toast(&app, "QR okunamadı", "Seçilen alanda QR kod bulunamadı", None),
    });
}

#[tauri::command]
pub fn qr_show(app: AppHandle, text: String) {
    match picture(&text) {
        Some(png) => crate::shot::pin_centred(app, png),
        None => toast(&app, "QR yapılamadı", "Yazı QR koda sığmayacak kadar uzun", None),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_code_reads_back() {
        let text = "https://ss.example.com/1/AbCdEfGhIjKlMnOpQrStUv/deneme%20dosyas%C4%B1.txt çş";
        assert_eq!(super::read(&super::picture(text).unwrap()).as_deref(), Some(text));
        assert!(super::picture(&"x".repeat(5000)).is_none());
    }
}
