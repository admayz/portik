//! The page a phone on the same network opens to exchange files and text with this computer
//! and to control its music, sound, screen and slides. One phone at a time:
//! the QR code holds a key that works once, and the phone gets in only after a person here agrees to its code.
use std::collections::HashMap;
use std::fs::{File, OpenOptions};
use std::io::{self, Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex, MutexGuard,
};
use std::time::{Duration, Instant};

const HEAD_MAX: usize = 16 * 1024;
const HEAD_TIME: Duration = Duration::from_secs(5);
const TEXT_MAX: u64 = 64 * 1024;
const FILE_MAX: u64 = 4 * 1024 * 1024 * 1024;
const LIST_MAX: usize = 100;
const CONNECTIONS: usize = 24;
const CONNECTIONS_EACH: usize = 8;
/// How long a phone waits to be let in.
const ANSWER_TIME: Duration = Duration::from_secs(90);
/// The page asks for news every few seconds, so this passes only once the phone has left.
const IDLE: Duration = Duration::from_secs(10 * 60);

pub struct Hooks {
    pub random: fn() -> Option<String>,
    pub folder: PathBuf,
    /// Something to show has changed.
    pub changed: Box<dyn Fn() + Send + Sync>,
    pub text: Box<dyn Fn(&str) + Send + Sync>,
    pub saved: Box<dyn Fn(&Path) + Send + Sync>,
    /// What plays, how loud and how bright, for the remote.
    pub playing: Box<dyn Fn() -> serde_json::Value + Send + Sync>,
    /// Does what a button of the remote says; false when there is no such thing.
    pub act: Box<dyn Fn(&str, u32) -> bool + Send + Sync>,
}

#[derive(serde::Serialize, Clone)]
pub struct Phone {
    pub name: String,
    pub code: String,
    pub allowed: bool,
    #[serde(skip)]
    token: String,
    #[serde(skip)]
    ip: IpAddr,
    #[serde(skip)]
    asked: Instant,
}

/// A file or text in the list. Texts have no path.
#[derive(serde::Serialize, Clone)]
pub struct Item {
    pub id: String,
    pub name: String,
    pub size: u64,
    pub path: Option<PathBuf>,
}

struct State {
    key: String,
    phone: Option<Phone>,
    sent: Vec<Item>,
    got: Vec<Item>,
    seen: Instant,
    open: HashMap<IpAddr, usize>,
}

#[derive(serde::Serialize)]
pub struct View {
    pub url: String,
    pub phone: Option<Phone>,
    pub sent: Vec<Item>,
    pub got: Vec<Item>,
}

pub struct Server {
    address: SocketAddr,
    page: String,
    hooks: Hooks,
    state: Mutex<State>,
    closed: AtomicBool,
}

/// Compares without giving away how much of the start was right.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |d, (x, y)| d | (x ^ y)) == 0
}

/// A name that is safe to create in a Windows folder, whatever the phone called it.
fn safe_name(raw: &str) -> String {
    let last = raw.rsplit(['/', '\\']).next().unwrap_or("");
    // Marks that reverse the reading direction can make "exe" look like "jpg".
    let hidden = |c: char| matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}');
    let clean: String = last.chars().filter(|c| !c.is_control() && !hidden(*c)).map(|c| if "<>:\"|?*".contains(c) { '_' } else { c }).collect();
    let clean = clean.trim().trim_end_matches(['.', ' ']);
    let (stem, ext) = clean.rsplit_once('.').filter(|(s, e)| !s.is_empty() && e.chars().count() <= 12).unwrap_or((clean, ""));
    let mut stem: String = stem.chars().take(100).collect();
    let device = stem.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    let numbered = |p: &str| device.strip_prefix(p).is_some_and(|n| n.chars().count() == 1 && n.chars().all(|c| "0123456789¹²³".contains(c)));
    if matches!(device.as_str(), "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$") || numbered("COM") || numbered("LPT") {
        stem.insert(0, '_');
    }
    match (stem.is_empty(), ext.is_empty()) {
        (true, _) => "telefon".into(),
        (_, true) => stem,
        _ => format!("{stem}.{ext}"),
    }
}

fn percent_decode(text: &str) -> String {
    let (bytes, mut out, mut i) = (text.as_bytes(), Vec::new(), 0);
    while i < bytes.len() {
        let hex = (bytes[i] == b'%').then(|| bytes.get(i + 1..i + 3)).flatten().and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok());
        out.push(hex.unwrap_or(bytes[i]));
        i += if hex.is_some() { 3 } else { 1 };
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn percent_encode(text: &str) -> String {
    text.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-._~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// Moves a finished file to its name, or to "name (2)" when that is taken.
fn settle(part: &Path, folder: &Path, name: &str) -> io::Result<PathBuf> {
    let (stem, ext) = name.rsplit_once('.').map_or((name, String::new()), |(s, e)| (s, format!(".{e}")));
    for n in 1..1000 {
        let to = folder.join(if n == 1 { name.to_string() } else { format!("{stem} ({n}){ext}") });
        match OpenOptions::new().write(true).create_new(true).open(&to) {
            Ok(_) => {
                return std::fs::rename(part, &to).map(|_| to.clone()).inspect_err(|_| {
                    let _ = std::fs::remove_file(&to);
                })
            }
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e),
        }
    }
    Err(io::ErrorKind::AlreadyExists.into())
}

struct Request {
    method: String,
    path: String,
    query: String,
    headers: HashMap<String, String>,
    /// The start of the body, when it came along with the head.
    rest: Vec<u8>,
}

fn read_head(stream: &mut TcpStream) -> Option<Request> {
    let (start, mut buf, mut chunk) = (Instant::now(), Vec::new(), [0u8; 4096]);
    let end = loop {
        let n = stream.read(&mut chunk).ok().filter(|n| *n > 0)?;
        buf.extend_from_slice(&chunk[..n]);
        if let Some(at) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            break at;
        }
        if buf.len() > HEAD_MAX || start.elapsed() > HEAD_TIME {
            return None;
        }
    };
    let head = String::from_utf8_lossy(&buf[..end]).into_owned();
    let mut lines = head.split("\r\n");
    let mut first = lines.next()?.split(' ');
    let (method, target) = (first.next()?.to_string(), first.next()?);
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    let headers = lines.filter_map(|l| l.split_once(':')).map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_string())).collect();
    Some(Request { method, path: path.into(), query: query.into(), headers, rest: buf[end + 4..].to_vec() })
}

fn reply(stream: &mut TcpStream, status: &str, kind: &str, extra: &str, body: &[u8]) {
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nReferrer-Policy: no-referrer\r\n{extra}Connection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(head.as_bytes()).and_then(|_| stream.write_all(body));
}

fn json(stream: &mut TcpStream, value: serde_json::Value) {
    reply(stream, "200 OK", "application/json", "", value.to_string().as_bytes());
}

fn refuse(stream: &mut TcpStream, status: &str) {
    reply(stream, status, "text/plain", "", b"");
    // Closing with unread data resets the connection, and the phone would never see the answer.
    let _ = stream.shutdown(std::net::Shutdown::Write);
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let _ = io::copy(&mut Read::by_ref(stream).take(1024 * 1024), &mut io::sink());
}

impl Server {
    pub fn open(ip: Ipv4Addr, page: String, hooks: Hooks) -> io::Result<Arc<Server>> {
        let listener = TcpListener::bind((ip, 0))?;
        listener.set_nonblocking(true)?;
        let key = (hooks.random)().ok_or(io::ErrorKind::Other)?;
        let state = State { key, phone: None, sent: Vec::new(), got: Vec::new(), seen: Instant::now(), open: HashMap::new() };
        let server = Arc::new(Server { address: listener.local_addr()?, page, hooks, state: Mutex::new(state), closed: AtomicBool::new(false) });
        let own = server.clone();
        std::thread::spawn(move || own.listen(listener));
        Ok(server)
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn listen(self: Arc<Self>, listener: TcpListener) {
        while !self.is_closed() {
            match listener.accept() {
                Ok((stream, from)) => {
                    let ip = from.ip();
                    {
                        let mut s = self.state();
                        if s.open.values().sum::<usize>() >= CONNECTIONS || s.open.get(&ip).is_some_and(|n| *n >= CONNECTIONS_EACH) {
                            continue;
                        }
                        *s.open.entry(ip).or_default() += 1;
                    }
                    let own = self.clone();
                    std::thread::spawn(move || {
                        own.answer_to(stream, ip);
                        let mut s = own.state();
                        if let Some(n) = s.open.get_mut(&ip) {
                            *n -= 1;
                            if *n == 0 {
                                s.open.remove(&ip);
                            }
                        }
                    });
                }
                Err(_) => {
                    self.tidy();
                    std::thread::sleep(Duration::from_millis(100));
                }
            }
        }
    }

    /// Turns away a phone nobody answered, and closes once the phone has been gone for a while.
    fn tidy(&self) {
        let (late, idle) = {
            let s = self.state();
            (s.phone.as_ref().is_some_and(|p| !p.allowed && p.asked.elapsed() > ANSWER_TIME), s.seen.elapsed() > IDLE)
        };
        if late {
            self.answer(false);
        }
        if idle {
            self.close();
        }
    }

    pub fn close(&self) {
        if !self.closed.swap(true, Ordering::SeqCst) {
            (self.hooks.changed)();
        }
    }

    pub fn is_closed(&self) -> bool {
        self.closed.load(Ordering::SeqCst)
    }

    pub fn view(&self) -> View {
        let s = self.state();
        View { url: format!("http://{}/#{}", self.address, s.key), phone: s.phone.clone(), sent: s.sent.clone(), got: s.got.clone() }
    }

    /// Lets the waiting phone in, or sends it away and makes a new code for the next one.
    pub fn answer(&self, allow: bool) {
        {
            let mut s = self.state();
            if allow {
                if let Some(p) = s.phone.as_mut() {
                    p.allowed = true;
                }
            } else {
                s.phone = None;
                s.key = (self.hooks.random)().unwrap_or_default();
            }
            s.seen = Instant::now();
        }
        (self.hooks.changed)();
    }

    pub fn send_files(&self, paths: Vec<PathBuf>) {
        for path in paths {
            let (Ok(meta), Some(name), Some(id)) = (std::fs::metadata(&path), path.file_name(), (self.hooks.random)()) else { continue };
            let mut s = self.state();
            if meta.is_file() && s.sent.len() < LIST_MAX && !s.sent.iter().any(|i| i.path.as_ref() == Some(&path)) {
                let name = name.to_string_lossy().into_owned();
                s.sent.push(Item { id, name, size: meta.len(), path: Some(path) });
            }
        }
        (self.hooks.changed)();
    }

    pub fn send_text(&self, text: String) {
        if let Some(id) = (self.hooks.random)() {
            let mut s = self.state();
            // Sending the shelf again must not list its texts twice.
            if s.sent.len() < LIST_MAX && !text.trim().is_empty() && !s.sent.iter().any(|i| i.path.is_none() && i.name == text) {
                s.sent.push(Item { id, size: text.len() as u64, name: text, path: None });
            }
        }
        (self.hooks.changed)();
    }

    pub fn take_back(&self, id: &str) {
        self.state().sent.retain(|i| i.id != id);
        (self.hooks.changed)();
    }

    fn received(&self, name: String, size: u64, path: Option<PathBuf>) {
        {
            let mut s = self.state();
            let id = (self.hooks.random)().unwrap_or_default();
            s.got.insert(0, Item { id, name, size, path });
            s.got.truncate(LIST_MAX);
        }
        (self.hooks.changed)();
    }

    fn answer_to(&self, mut stream: TcpStream, ip: IpAddr) {
        let _ = stream.set_nonblocking(false);
        let _ = stream.set_read_timeout(Some(HEAD_TIME));
        let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
        let Some(mut req) = read_head(&mut stream) else { return };
        let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
        let header = |name: &str| req.headers.get(name).map(String::as_str).unwrap_or("");

        // Another site in the phone's browser must not reach in, under this address or under a name of its own.
        let here = self.address.to_string();
        let origin = header("origin");
        if header("host") != here || !(origin.is_empty() || origin == format!("http://{here}")) {
            return refuse(&mut stream, "403 Forbidden");
        }
        let length = header("content-length").parse::<u64>().unwrap_or(0);
        let token = header("x-key").to_string();
        let rest = std::mem::take(&mut req.rest);
        let route = (req.method.as_str(), req.path.as_str());

        if route == ("GET", "/") {
            let nonce = (self.hooks.random)().unwrap_or_default();
            let policy = format!("Content-Security-Policy: default-src 'none'; style-src 'nonce-{nonce}'; script-src 'nonce-{nonce}'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\r\n");
            return reply(&mut stream, "200 OK", "text/html; charset=utf-8", &policy, self.page.replace("{{nonce}}", &nonce).as_bytes());
        }
        if route == ("POST", "/hello") {
            return match self.hello(&token, ip, header("user-agent")) {
                Some((token, code)) => json(&mut stream, serde_json::json!({ "token": token, "code": code })),
                None => refuse(&mut stream, "403 Forbidden"),
            };
        }

        let phone = self.state().phone.clone().filter(|p| p.ip == ip);
        // A link to a file can't carry the key; its id is just as hard to guess.
        if let (true, Some(id)) = (req.method == "GET", req.path.strip_prefix("/file/")) {
            return match phone.filter(|p| p.allowed) {
                Some(_) => self.give(&mut stream, id),
                None => refuse(&mut stream, "403 Forbidden"),
            };
        }
        let Some(phone) = phone.filter(|p| same(&p.token, &token)) else { return refuse(&mut stream, "403 Forbidden") };
        self.state().seen = Instant::now();
        if route == ("GET", "/state") {
            if !phone.allowed {
                return json(&mut stream, serde_json::json!({ "code": phone.code }));
            }
            let sent: Vec<_> = self.state().sent.iter().map(|i| serde_json::json!({ "id": i.id, "name": i.name, "size": i.size, "file": i.path.is_some() })).collect();
            return json(&mut stream, serde_json::json!({ "sent": sent, "now": (self.hooks.playing)() }));
        }
        if !phone.allowed {
            return refuse(&mut stream, "403 Forbidden");
        }
        let limit = if req.path == "/file" { FILE_MAX } else { TEXT_MAX };
        if length > limit {
            return refuse(&mut stream, "413 Payload Too Large");
        }
        let Ok(incoming) = stream.try_clone() else { return };
        let mut body = rest.as_slice().chain(incoming).take(length);
        match route {
            ("POST", "/text") => {
                let mut text = Vec::new();
                if body.read_to_end(&mut text).is_err() || (text.len() as u64) < length {
                    return;
                }
                let text = String::from_utf8_lossy(&text).trim().to_string();
                if !text.is_empty() {
                    (self.hooks.text)(&text);
                    self.received(text, length, None);
                }
                json(&mut stream, serde_json::json!({}));
            }
            ("POST", "/file") => {
                let name = safe_name(&percent_decode(req.query.strip_prefix("name=").unwrap_or("")));
                match self.save(&mut body, length, &name) {
                    Ok(path) => {
                        (self.hooks.saved)(&path);
                        let name = path.file_name().map_or(name, |n| n.to_string_lossy().into_owned());
                        self.received(name, length, Some(path));
                        json(&mut stream, serde_json::json!({}));
                    }
                    Err(_) => refuse(&mut stream, "507 Insufficient Storage"),
                }
            }
            ("POST", "/do") => {
                let mut text = String::new();
                if body.take(64).read_to_string(&mut text).is_err() {
                    return;
                }
                let (what, value) = text.split_once(' ').unwrap_or((&text, "0"));
                match value.parse::<u32>() {
                    Ok(value) if (self.hooks.act)(what, value.min(100)) => json(&mut stream, serde_json::json!({})),
                    _ => refuse(&mut stream, "400 Bad Request"),
                }
            }
            _ => refuse(&mut stream, "404 Not Found"),
        }
    }

    /// The key from the QR code opens the door once: a second phone with the same picture stays outside.
    fn hello(&self, key: &str, ip: IpAddr, agent: &str) -> Option<(String, String)> {
        let (token, dice, next) = ((self.hooks.random)()?, (self.hooks.random)()?, (self.hooks.random)()?);
        let code = format!("{:04}", u32::from_str_radix(dice.get(..8)?, 16).ok()? % 10_000);
        {
            let mut s = self.state();
            if s.phone.is_some() || s.key.is_empty() || !same(&s.key, key) {
                return None;
            }
            s.key = next;
            let name = ["iPhone", "iPad", "Android"].into_iter().find(|n| agent.contains(n)).unwrap_or("").to_string();
            s.phone = Some(Phone { name, code: code.clone(), allowed: false, token: token.clone(), ip, asked: Instant::now() });
            s.seen = Instant::now();
        }
        (self.hooks.changed)();
        Some((token, code))
    }

    fn give(&self, stream: &mut TcpStream, id: &str) {
        let item = self.state().sent.iter().find(|i| i.id == id).cloned();
        let Some((mut file, item)) = item.and_then(|i| Some((File::open(i.path.as_ref()?).ok()?, i))) else { return refuse(stream, "404 Not Found") };
        let Ok(size) = file.metadata().map(|m| m.len()) else { return };
        let head = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: {size}\r\nContent-Disposition: attachment; filename*=UTF-8''{}\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
            percent_encode(&item.name)
        );
        if stream.write_all(head.as_bytes()).is_ok() {
            let _ = self.pour(&mut Read::by_ref(&mut file).take(size), stream);
        }
    }

    fn save(&self, body: &mut impl Read, length: u64, name: &str) -> io::Result<PathBuf> {
        let part = self.hooks.folder.join(format!("{}.part", (self.hooks.random)().ok_or(io::ErrorKind::Other)?));
        let done = OpenOptions::new().write(true).create_new(true).open(&part).and_then(|mut file| {
            if self.pour(body, &mut file)? < length {
                return Err(io::ErrorKind::UnexpectedEof.into());
            }
            drop(file);
            settle(&part, &self.hooks.folder, name)
        });
        if done.is_err() {
            let _ = std::fs::remove_file(&part);
        }
        done
    }

    /// Copies until the end, unless the page is closed meanwhile. A long file counts as the phone being here.
    fn pour(&self, from: &mut impl Read, to: &mut impl Write) -> io::Result<u64> {
        let (mut buf, mut total) = (vec![0u8; 128 * 1024], 0);
        loop {
            let n = from.read(&mut buf)?;
            if n == 0 {
                return Ok(total);
            }
            if self.is_closed() {
                return Err(io::ErrorKind::ConnectionAborted.into());
            }
            to.write_all(&buf[..n])?;
            total += n as u64;
            self.state().seen = Instant::now();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicU32;

    fn random() -> Option<String> {
        static N: AtomicU32 = AtomicU32::new(1);
        Some(format!("{:048x}", N.fetch_add(1, Ordering::SeqCst)))
    }

    fn server(name: &str) -> (Arc<Server>, PathBuf) {
        let folder = std::env::temp_dir().join(format!("portik-phone-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        let hooks = Hooks { random, folder: folder.clone(), changed: Box::new(|| {}), text: Box::new(|_| {}), saved: Box::new(|_| {}), playing: Box::new(|| serde_json::json!({ "volume": 40 })), act: Box::new(|what, value| what == "volume" && value <= 100) };
        (Server::open(Ipv4Addr::LOCALHOST, "<script nonce=\"{{nonce}}\"></script>".into(), hooks).unwrap(), folder)
    }

    fn ask(s: &Server, line: &str, headers: &str, body: &[u8]) -> (u16, Vec<u8>) {
        let mut c = TcpStream::connect(s.address).unwrap();
        let host = if headers.contains("Host:") { String::new() } else { format!("Host: {}\r\n", s.address) };
        c.write_all(format!("{line} HTTP/1.1\r\n{host}{headers}Content-Length: {}\r\n\r\n", body.len()).as_bytes()).unwrap();
        let _ = c.write_all(body);
        let mut all = Vec::new();
        let _ = c.read_to_end(&mut all);
        let status = String::from_utf8_lossy(&all[9..12]).parse().unwrap();
        let at = all.windows(4).position(|w| w == b"\r\n\r\n").unwrap();
        (status, all[at + 4..].to_vec())
    }

    fn enter(s: &Server) -> String {
        let key = s.view().url.split_once('#').unwrap().1.to_string();
        let (status, body) = ask(s, "POST /hello", &format!("X-Key: {key}\r\nUser-Agent: Mozilla (iPhone)\r\n"), b"");
        assert_eq!(status, 200);
        // The same picture does not let a second phone in.
        assert_eq!(ask(s, "POST /hello", &format!("X-Key: {key}\r\n"), b"").0, 403);
        let v: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(s.view().phone.unwrap().code, v["code"].as_str().unwrap());
        format!("X-Key: {}\r\n", v["token"].as_str().unwrap())
    }

    #[test]
    fn nothing_works_before_someone_here_agrees() {
        let (s, folder) = server("wait");
        assert_eq!(ask(&s, "GET /", "", b"").0, 200);
        assert_eq!(ask(&s, "POST /hello", "X-Key: wrong\r\n", b"").0, 403);
        s.send_files(vec![{
            let f = folder.join("a.txt");
            std::fs::write(&f, "a").unwrap();
            f
        }]);
        let key = enter(&s);
        let file = format!("GET /file/{}", s.view().sent[0].id);
        assert_eq!(ask(&s, "POST /text", &key, b"x").0, 403);
        assert_eq!(ask(&s, "POST /file?name=x.txt", &key, b"x").0, 403);
        assert_eq!(ask(&s, &file, "", b"").0, 403);
        assert_eq!(ask(&s, "POST /do", &key, b"volume 10").0, 403);
        let waiting: serde_json::Value = serde_json::from_slice(&ask(&s, "GET /state", &key, b"").1).unwrap();
        assert!(waiting["sent"].is_null());
        s.answer(true);
        assert_eq!(ask(&s, &file, "", b""), (200, b"a".to_vec()));
        assert_eq!(ask(&s, "GET /state", "X-Key: wrong\r\n", b"").0, 403);
        s.answer(false);
        assert_eq!(ask(&s, "GET /state", &key, b"").0, 403);
        assert_eq!(ask(&s, &file, "", b"").0, 403);
        s.close();
        let _ = std::fs::remove_dir_all(folder);
    }

    #[test]
    fn other_sites_stay_out() {
        let (s, folder) = server("origin");
        assert_eq!(ask(&s, "GET /", "Host: evil.example\r\n", b"").0, 403);
        assert_eq!(ask(&s, "POST /hello", "Origin: http://evil.example\r\n", b"").0, 403);
        s.close();
        let _ = std::fs::remove_dir_all(folder);
    }

    #[test]
    fn files_arrive_whole_and_never_replace_one() {
        let (s, folder) = server("files");
        let key = enter(&s);
        s.answer(true);
        let big = vec![7u8; 700_000];
        for _ in 0..2 {
            assert_eq!(ask(&s, "POST /file?name=foto%C4%9Fraf.jpg", &key, &big).0, 200);
        }
        assert_eq!(std::fs::read(folder.join("fotoğraf.jpg")).unwrap(), big);
        assert_eq!(std::fs::read(folder.join("fotoğraf (2).jpg")).unwrap(), big);
        assert_eq!(ask(&s, "POST /file?name=..%2F..%5Cout.txt", &key, b"1").0, 200);
        assert!(folder.join("out.txt").is_file());
        // A phone that leaves half way leaves nothing behind.
        let mut c = TcpStream::connect(s.address).unwrap();
        c.write_all(format!("POST /file?name=half.bin HTTP/1.1\r\nHost: {}\r\n{key}Content-Length: 100\r\n\r\nabc", s.address).as_bytes()).unwrap();
        drop(c);
        std::thread::sleep(Duration::from_millis(300));
        assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 3);
        assert_eq!(ask(&s, "POST /text", &key, "selam ğ".as_bytes()).0, 200);
        assert_eq!(s.view().got[0].name, "selam ğ");
        assert_eq!(ask(&s, "POST /text", &key, &vec![b'x'; TEXT_MAX as usize + 1]).0, 413);
        s.close();
        let _ = std::fs::remove_dir_all(folder);
    }

    #[test]
    fn the_remote_does_only_what_it_knows() {
        let (s, folder) = server("remote");
        let key = enter(&s);
        s.answer(true);
        let state: serde_json::Value = serde_json::from_slice(&ask(&s, "GET /state", &key, b"").1).unwrap();
        assert_eq!(state["now"]["volume"], 40);
        for (body, status) in [("volume 10", 200), ("volume 900", 200), ("volume -1", 400), ("volume", 200), ("shutdown", 400), ("", 400)] {
            assert_eq!(ask(&s, "POST /do", &key, body.as_bytes()).0, status, "{body}");
        }
        s.close();
        let _ = std::fs::remove_dir_all(folder);
    }

    #[test]
    fn names_are_made_safe() {
        for (from, to) in [
            ("C:\\Windows\\a.txt", "a.txt"),
            ("..", "telefon"),
            ("", "telefon"),
            ("con.txt", "_con.txt"),
            ("LPT1", "_LPT1"),
            ("a:b?.png", "a_b_.png"),
            ("foto\u{202e}gpj.exe", "fotogpj.exe"),
            ("not. ", "not"),
            ("tatil.2026.jpg", "tatil.2026.jpg"),
        ] {
            assert_eq!(safe_name(from), to);
        }
        assert!(safe_name(&"x".repeat(400)).len() <= 100);
    }
}
