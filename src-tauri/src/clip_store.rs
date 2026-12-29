//! The clipboard history on disk: a SQLite file whose contents are encrypted for this Windows account (DPAPI).
//! A decrypted copy of the searchable text is kept in memory; images are only decrypted when shown or pasted.
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;

pub const KEEP_DAYS: i64 = 30;
const KEEP_ITEMS: usize = 1000;
const KEEP_IMAGES: usize = 200;
/// All unpinned pictures together, as PNG.
const KEEP_IMAGE_BYTES: i64 = 1 << 30;

#[derive(Clone)]
pub struct Clip {
    pub id: i64,
    pub kind: String,
    pub time: i64,
    pub app: String,
    pub pinned: bool,
    /// Name of the folder it was filed in, or empty.
    pub folder: String,
    /// The copied text, or one path per line for files; empty for images.
    pub text: String,
    /// Text recognised inside an image.
    pub ocr: String,
    pub width: u32,
    pub height: u32,
    /// Size of what is stored.
    bytes: i64,
    /// For recognising a repeat. Kept in memory only, except for pictures: on disk it would let someone test guesses.
    hash: i64,
}

impl Clip {
    /// Pinned and filed entries are never removed automatically.
    pub fn kept(&self) -> bool {
        self.pinned || !self.folder.is_empty()
    }
}

pub struct New<'a> {
    pub kind: &'a str,
    pub data: &'a [u8],
    pub html: Option<&'a [u8]>,
    pub thumb: Option<&'a [u8]>,
    pub app: &'a str,
    pub time: i64,
    pub size: (u32, u32),
}

pub struct Store {
    db: Connection,
    /// Newest first.
    pub clips: Vec<Clip>,
}

/// Encrypts for this Windows account only, or opens what was.
pub fn crypt(data: &[u8], protect: bool) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{CryptProtectData, CryptUnprotectData, CRYPT_INTEGER_BLOB};
    let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut out = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if protect {
            CryptProtectData(&input, None, None, None, None, 0, &mut out).ok()?;
        } else {
            CryptUnprotectData(&input, None, None, None, None, 0, &mut out).ok()?;
        }
        let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(out.pbData as _)));
        Some(bytes)
    }
}

/// What a copied piece of text is, so the list can show it that way.
pub fn kind_of(text: &str) -> &'static str {
    let t = text.trim();
    if t.len() <= 40 {
        if let Some(hex) = t.strip_prefix('#') {
            if matches!(hex.len(), 3 | 6 | 8) && hex.chars().all(|c| c.is_ascii_hexdigit()) {
                return "color";
            }
        }
        let low = t.to_ascii_lowercase();
        if ["rgb(", "rgba(", "hsl(", "hsla("].iter().any(|p| low.starts_with(p)) && low.ends_with(')') {
            return "color";
        }
    }
    if (t.starts_with("http://") || t.starts_with("https://")) && !t.contains(char::is_whitespace) {
        return "link";
    }
    "text"
}

/// Case-insensitive the way a Turkish keyboard needs it: I, ı, İ and i all match each other.
pub fn fold(s: &str) -> String {
    s.chars().map(|c| if matches!(c, 'I' | 'İ' | 'ı') { 'i' } else { c.to_lowercase().next().unwrap_or(c) }).collect()
}

fn hash_of(kind: &str, data: &[u8]) -> i64 {
    let mut h = crc32fast::Hasher::new();
    h.update(kind.as_bytes());
    h.update(data);
    ((data.len() as i64) << 32) | h.finalize() as i64
}

impl Store {
    pub fn open(file: Option<&Path>) -> rusqlite::Result<Self> {
        let db = match file {
            Some(f) => Connection::open(f)?,
            None => Connection::open_in_memory()?,
        };
        db.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;
             CREATE TABLE IF NOT EXISTS clips(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, hash INTEGER NOT NULL, time INTEGER NOT NULL,
               app BLOB, pinned INTEGER NOT NULL DEFAULT 0, data BLOB NOT NULL, html BLOB, thumb BLOB, ocr BLOB, w INTEGER, h INTEGER);
             CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);",
        )?;
        // Added after the first version; fails harmlessly when the column is there.
        let _ = db.execute("ALTER TABLE clips ADD COLUMN folder TEXT", []);
        // Earlier versions stored the hash of the readable text; take those out, also from the write-ahead log.
        if db.execute("UPDATE clips SET hash=0 WHERE kind<>'image' AND hash<>0", [])? > 0 {
            let _ = db.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
        }
        let text = |b: Option<Vec<u8>>| b.and_then(|b| crypt(&b, false)).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default();
        let clips = db
            .prepare("SELECT id, kind, time, app, pinned, CASE WHEN kind='image' THEN NULL ELSE data END, ocr, w, h, hash, folder, length(data) FROM clips ORDER BY time DESC, id DESC")?
            .query_map([], |r| {
                let (kind, body): (String, String) = (r.get(1)?, text(r.get(5)?));
                Ok(Clip {
                    hash: if kind == "image" { r.get(9)? } else { hash_of(&kind, body.as_bytes()) },
                    bytes: r.get(11)?,
                    id: r.get(0)?,
                    kind,
                    time: r.get(2)?,
                    app: text(r.get(3)?),
                    pinned: r.get(4)?,
                    text: body,
                    ocr: text(r.get(6)?),
                    width: r.get::<_, Option<u32>>(7)?.unwrap_or(0),
                    height: r.get::<_, Option<u32>>(8)?.unwrap_or(0),
                    folder: r.get::<_, Option<String>>(10)?.unwrap_or_default(),
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(Store { db, clips })
    }

    /// Adds a copy; the same content again just moves to the top (keeping its pin). Returns the id if it is new.
    pub fn add(&mut self, new: New) -> rusqlite::Result<Option<i64>> {
        let hash = hash_of(new.kind, new.data);
        if let Some(i) = self.clips.iter().position(|c| c.hash == hash) {
            self.db.execute("UPDATE clips SET time=?1 WHERE id=?2", params![new.time, self.clips[i].id])?;
            let mut clip = self.clips.remove(i);
            clip.time = new.time;
            self.clips.insert(0, clip);
            return Ok(None);
        }
        let seal = |b: &[u8]| crypt(b, true).ok_or(rusqlite::Error::InvalidQuery);
        self.db.execute(
            "INSERT INTO clips(kind, hash, time, app, data, html, thumb, w, h) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            params![new.kind, if new.kind == "image" { hash } else { 0 }, new.time, seal(new.app.as_bytes())?, seal(new.data)?, new.html.map(seal).transpose()?, new.thumb.map(seal).transpose()?, new.size.0, new.size.1],
        )?;
        let id = self.db.last_insert_rowid();
        let text = if new.kind == "image" { String::new() } else { String::from_utf8_lossy(new.data).into_owned() };
        self.clips.insert(0, Clip { id, kind: new.kind.into(), time: new.time, app: new.app.into(), pinned: false, folder: String::new(), text, ocr: String::new(), width: new.size.0, height: new.size.1, bytes: new.data.len() as i64, hash });
        self.prune(new.time)?;
        Ok(Some(id))
    }

    /// Entries that are neither pinned nor filed go after KEEP_DAYS, or when there are too many.
    pub fn prune(&mut self, now: i64) -> rusqlite::Result<()> {
        let oldest = now - KEEP_DAYS * 86_400_000;
        let (mut items, mut images, mut bytes) = (0, 0, 0);
        let drop: Vec<i64> = self
            .clips
            .iter()
            .filter(|c| !c.kept())
            .filter(|c| {
                items += 1;
                if c.kind == "image" {
                    images += 1;
                    bytes += c.bytes;
                }
                c.time < oldest || items > KEEP_ITEMS || (c.kind == "image" && (images > KEEP_IMAGES || bytes > KEEP_IMAGE_BYTES))
            })
            .map(|c| c.id)
            .collect();
        for id in drop {
            self.delete(id)?;
        }
        Ok(())
    }

    fn blob(&self, id: i64, column: &'static str) -> Option<Vec<u8>> {
        let sql = format!("SELECT {column} FROM clips WHERE id=?1");
        let sealed: Option<Vec<u8>> = self.db.query_row(&sql, [id], |r| r.get(0)).optional().ok()??;
        crypt(&sealed?, false)
    }

    pub fn data(&self, id: i64) -> Option<Vec<u8>> {
        self.blob(id, "data")
    }

    pub fn html(&self, id: i64) -> Option<Vec<u8>> {
        self.blob(id, "html")
    }

    pub fn thumb(&self, id: i64) -> Option<Vec<u8>> {
        self.blob(id, "thumb")
    }

    pub fn set_ocr(&mut self, id: i64, text: &str) -> rusqlite::Result<()> {
        let sealed = crypt(text.as_bytes(), true).ok_or(rusqlite::Error::InvalidQuery)?;
        self.db.execute("UPDATE clips SET ocr=?1 WHERE id=?2", params![sealed, id])?;
        if let Some(c) = self.clips.iter_mut().find(|c| c.id == id) {
            c.ocr = text.into();
        }
        Ok(())
    }

    pub fn pin(&mut self, id: i64) -> rusqlite::Result<()> {
        if let Some(c) = self.clips.iter_mut().find(|c| c.id == id) {
            c.pinned = !c.pinned;
            self.db.execute("UPDATE clips SET pinned=?1 WHERE id=?2", params![c.pinned, id])?;
        }
        Ok(())
    }

    /// Files an entry under `name`; an empty name takes it out. A folder exists as long as something is in it.
    pub fn file(&mut self, id: i64, name: &str) -> rusqlite::Result<()> {
        if let Some(c) = self.clips.iter_mut().find(|c| c.id == id) {
            c.folder = name.trim().chars().take(30).collect();
            self.db.execute("UPDATE clips SET folder=?1 WHERE id=?2", params![c.folder, id])?;
        }
        Ok(())
    }

    pub fn folders(&self) -> Vec<String> {
        let mut names: Vec<String> = self.clips.iter().filter(|c| !c.folder.is_empty()).map(|c| c.folder.clone()).collect();
        names.sort_by_key(|n| fold(n));
        names.dedup();
        names
    }

    pub fn delete(&mut self, id: i64) -> rusqlite::Result<()> {
        self.db.execute("DELETE FROM clips WHERE id=?1", [id])?;
        self.clips.retain(|c| c.id != id);
        Ok(())
    }

    /// Everything except the pinned and filed entries.
    pub fn clear(&mut self) -> rusqlite::Result<()> {
        self.db.execute("DELETE FROM clips WHERE pinned=0 AND ifnull(folder, '')=''", [])?;
        self.clips.retain(Clip::kept);
        Ok(())
    }

    pub fn paused(&self) -> bool {
        self.db.query_row("SELECT value FROM meta WHERE key='paused'", [], |r| r.get::<_, String>(0)).is_ok_and(|v| v == "1")
    }

    pub fn set_paused(&self, on: bool) -> rusqlite::Result<()> {
        self.db.execute("INSERT OR REPLACE INTO meta(key, value) VALUES ('paused', ?1)", [if on { "1" } else { "0" }])?;
        Ok(())
    }

    /// Newest first, pinned on top. `filter` is a kind, "pinned", "folder:Name" or empty; every word of `query` must appear.
    pub fn search(&self, query: &str, filter: &str, limit: usize) -> Vec<Clip> {
        let words: Vec<String> = query.split_whitespace().map(fold).collect();
        let fits = |c: &&Clip| {
            let kind = match filter {
                "" => true,
                "pinned" => c.pinned,
                k => match k.strip_prefix("folder:") {
                    Some(name) => c.folder == name,
                    None => c.kind == k,
                },
            };
            kind && (words.is_empty() || {
                let hay = fold(&format!("{} {} {} {}", c.text, c.ocr, c.app, c.folder));
                words.iter().all(|w| hay.contains(w.as_str()))
            })
        };
        let pinned = self.clips.iter().filter(|c| c.pinned);
        let rest = self.clips.iter().filter(|c| !c.pinned);
        pinned.chain(rest).filter(fits).take(limit).cloned().collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn add(s: &mut Store, text: &str, time: i64) -> Option<i64> {
        s.add(New { kind: kind_of(text), data: text.as_bytes(), html: None, thumb: None, app: "test", time, size: (0, 0) }).unwrap()
    }

    #[test]
    fn recognises_colours_and_links() {
        assert_eq!(kind_of(" #38BDF8 "), "color");
        assert_eq!(kind_of("rgb(1, 2, 3)"), "color");
        assert_eq!(kind_of("#hashtag"), "text");
        assert_eq!(kind_of("https://github.com/a"), "link");
        assert_eq!(kind_of("https://a.com ve yazı"), "text");
    }

    #[test]
    fn repeats_move_up_pins_survive_and_search_is_turkish_friendly() {
        let day = 86_400_000;
        let mut s = Store::open(None).unwrap();
        let first = add(&mut s, "IŞIK açık", 0).unwrap();
        add(&mut s, "eski", 1);
        assert!(add(&mut s, "IŞIK açık", 2).is_none());
        assert_eq!(s.clips.len(), 2);
        assert_eq!(s.search("ışık", "", 10)[0].id, first);
        s.pin(first).unwrap();
        add(&mut s, "yeni", 40 * day); // prunes what is older than KEEP_DAYS, except the pin
        let left: Vec<String> = s.search("", "", 10).into_iter().map(|c| c.text).collect();
        assert_eq!(left, ["IŞIK açık", "yeni"]);
        s.clear().unwrap();
        assert_eq!(s.clips.len(), 1);
    }

    #[test]
    fn filed_entries_are_kept_and_folders_disappear_when_empty() {
        let mut s = Store::open(None).unwrap();
        let id = add(&mut s, "imza", 0).unwrap();
        s.file(id, " E-posta ").unwrap();
        add(&mut s, "yeni", 40 * 86_400_000);
        s.clear().unwrap();
        assert_eq!((s.folders(), s.search("", "folder:E-posta", 10).len(), s.clips.len()), (vec!["E-posta".to_string()], 1, 1));
        s.file(id, "").unwrap();
        assert!(s.folders().is_empty());
    }

    #[test]
    fn a_failed_write_keeps_the_entry_in_the_list() {
        let mut s = Store::open(None).unwrap();
        add(&mut s, "a", 0);
        s.db.execute_batch("DROP TABLE clips").unwrap();
        assert!(s.add(New { kind: "text", data: b"a", html: None, thumb: None, app: "", time: 1, size: (0, 0) }).is_err());
        assert_eq!(s.clips.len(), 1);
    }

    #[test]
    fn too_many_bytes_of_pictures_drops_the_oldest() {
        let mut s = Store::open(None).unwrap();
        for n in 0..3u8 {
            s.add(New { kind: "image", data: &[n], html: None, thumb: None, app: "", time: n as i64, size: (1, 1) }).unwrap();
            s.clips[0].bytes = KEEP_IMAGE_BYTES / 2;
        }
        s.prune(3).unwrap();
        assert_eq!(s.clips.iter().map(|c| c.time).collect::<Vec<_>>(), [2, 1]);
    }

    #[test]
    fn nothing_readable_on_disk_and_it_loads_again() {
        let file = std::env::temp_dir().join(format!("portik-clip-test-{}.db", std::process::id()));
        {
            let mut s = Store::open(Some(&file)).unwrap();
            add(&mut s, "cok-gizli-metin", 5);
        }
        let raw = std::fs::read(&file).unwrap();
        assert!(!raw.windows(15).any(|w| w == b"cok-gizli-metin"));
        // As an earlier version left it: with the hash of the text beside it.
        Connection::open(&file).unwrap().execute("UPDATE clips SET hash=?1", [hash_of("text", b"cok-gizli-metin")]).unwrap();
        let mut s = Store::open(Some(&file)).unwrap();
        assert_eq!(s.clips[0].text, "cok-gizli-metin");
        assert_eq!(s.db.query_row("SELECT hash FROM clips", [], |r| r.get::<_, i64>(0)).unwrap(), 0);
        assert!(add(&mut s, "cok-gizli-metin", 6).is_none()); // still recognised as a repeat
        drop(s);
        let _ = std::fs::remove_file(&file);
    }
}
