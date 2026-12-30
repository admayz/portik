//! Discord's desktop app on this computer, through the local line it keeps open for other programs: which voice
//! channel you are in, who is there and speaks, and the microphone, sound, leaving and joining.
//! `phone_chat.rs` opens the line; nothing here needs Windows.
use serde_json::{json, Value};
use std::collections::{HashSet, VecDeque};
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::time::{timeout, Instant};

/// Voice only: Discord's notifications already come through Windows.
const SCOPES: [&str; 3] = ["rpc", "rpc.voice.read", "rpc.voice.write"];
const FRAME_MAX: usize = 16 * 1024 * 1024;
const ANSWER: Duration = Duration::from_secs(8);

#[derive(Debug)]
pub enum Failed {
    /// The line is gone, or nobody answers on it.
    Gone,
    /// Discord said no, in its words.
    Refused(String),
}

pub struct Line<S> {
    io: S,
    held: Vec<u8>,
    asked: u64,
    speaking: HashSet<String>,
}

/// One whole message out of what has arrived: its kind and its content.
fn frame(held: &mut Vec<u8>) -> Result<Option<(u32, Value)>, Failed> {
    if held.len() < 8 {
        return Ok(None);
    }
    let number = |at: usize| u32::from_le_bytes([held[at], held[at + 1], held[at + 2], held[at + 3]]);
    let (kind, size) = (number(0), number(4) as usize);
    if size > FRAME_MAX {
        return Err(Failed::Gone);
    }
    if held.len() < 8 + size {
        return Ok(None);
    }
    let content = serde_json::from_slice(&held[8..8 + size]).unwrap_or(Value::Null);
    held.drain(..8 + size);
    Ok(Some((kind, content)))
}

impl<S: AsyncRead + AsyncWrite + Unpin> Line<S> {
    /// Says who asks. Discord answers with a greeting, or closes the line on an unknown client.
    pub async fn open(io: S, client: &str) -> Result<Self, Failed> {
        let mut line = Self { io, held: Vec::new(), asked: 0, speaking: HashSet::new() };
        line.send(0, &json!({ "v": 1, "client_id": client })).await?;
        let until = Instant::now() + ANSWER;
        while let Some(said) = line.next(until).await? {
            if said["evt"] == "READY" {
                return Ok(line);
            }
        }
        Err(Failed::Gone)
    }

    async fn send(&mut self, kind: u32, what: &Value) -> Result<(), Failed> {
        let what = what.to_string();
        let mut bytes = Vec::with_capacity(8 + what.len());
        bytes.extend(kind.to_le_bytes());
        bytes.extend((what.len() as u32).to_le_bytes());
        bytes.extend(what.as_bytes());
        match timeout(ANSWER, self.io.write_all(&bytes)).await {
            Ok(Ok(())) => Ok(()),
            _ => Err(Failed::Gone),
        }
    }

    /// The next message, or nothing when none comes in time.
    async fn next(&mut self, until: Instant) -> Result<Option<Value>, Failed> {
        loop {
            while let Some((kind, content)) = frame(&mut self.held)? {
                match kind {
                    1 => return Ok(Some(content)),
                    2 => return Err(content["message"].as_str().map_or(Failed::Gone, |m| Failed::Refused(m.to_string()))),
                    3 => self.send(4, &content).await?,
                    _ => {}
                }
            }
            let mut some = [0u8; 8192];
            let Ok(read) = tokio::time::timeout_at(until, self.io.read(&mut some)).await else { return Ok(None) };
            match read {
                Ok(n) if n > 0 => self.held.extend_from_slice(&some[..n]),
                _ => return Err(Failed::Gone),
            }
        }
    }

    fn heard(&mut self, said: &Value) {
        let Some(who) = said["data"]["user_id"].as_str() else { return };
        match said["evt"].as_str() {
            Some("SPEAKING_START") => self.speaking.insert(who.to_string()),
            Some("SPEAKING_STOP") => self.speaking.remove(who),
            _ => false,
        };
    }

    /// Listens to who speaks for a while.
    pub async fn listen(&mut self, wait: Duration) -> Result<(), Failed> {
        let until = Instant::now() + wait;
        while let Some(said) = self.next(until).await? {
            self.heard(&said);
        }
        Ok(())
    }

    async fn ask_for(&mut self, what: &str, args: Value, event: Option<&str>, wait: Duration) -> Result<Value, Failed> {
        self.asked += 1;
        let mark = self.asked.to_string();
        let mut question = json!({ "cmd": what, "nonce": mark, "args": args });
        if let Some(event) = event {
            question["evt"] = event.into();
        }
        self.send(1, &question).await?;
        let until = Instant::now() + wait;
        while let Some(mut said) = self.next(until).await? {
            if said["nonce"] != mark.as_str() {
                self.heard(&said);
            } else if said["evt"] == "ERROR" {
                return Err(Failed::Refused(said["data"]["message"].as_str().unwrap_or("").to_string()));
            } else {
                return Ok(said["data"].take());
            }
        }
        Err(Failed::Gone)
    }

    pub async fn ask(&mut self, what: &str, args: Value) -> Result<Value, Failed> {
        self.ask_for(what, args, None, ANSWER).await
    }

    /// Discord shows a window that asks the user. Gives the code the login is made from.
    pub async fn authorize(&mut self, client: &str) -> Result<String, Failed> {
        let args = json!({ "client_id": client, "response_type": "code", "scopes": SCOPES });
        let said = self.ask_for("AUTHORIZE", args, None, Duration::from_secs(120)).await?;
        said["code"].as_str().map(String::from).ok_or(Failed::Gone)
    }

    /// Signs in with the login. Gives the user's name.
    pub async fn sign_in(&mut self, access: &str) -> Result<String, Failed> {
        let said = self.ask("AUTHENTICATE", json!({ "access_token": access })).await?;
        let user = &said["user"];
        Ok(user["global_name"].as_str().or(user["username"].as_str()).unwrap_or("Discord").to_string())
    }

    /// Follows who speaks in one channel. It is only a ring around a name, so a refusal costs nothing else.
    async fn follow(&mut self, old: Option<&str>, new: Option<&str>) -> Result<(), Failed> {
        self.speaking.clear();
        for (what, channel) in [("UNSUBSCRIBE", old), ("SUBSCRIBE", new)] {
            let Some(channel) = channel else { continue };
            for event in ["SPEAKING_START", "SPEAKING_STOP"] {
                if let Err(Failed::Gone) = self.ask_for(what, json!({ "channel_id": channel }), Some(event), ANSWER).await {
                    return Err(Failed::Gone);
                }
            }
        }
        Ok(())
    }
}

/// What is known during one stay on the line.
#[derive(Default)]
pub struct Voice {
    followed: Option<String>,
    /// Servers in Discord's own order, with the voice channels of those already asked about.
    servers: Vec<(String, String, Option<Vec<Value>>)>,
    read: Option<Instant>,
}

impl Voice {
    pub fn knows(&self, channel: &str) -> bool {
        self.servers.iter().filter_map(|(_, _, c)| c.as_ref()).flatten().any(|c| c["id"] == channel)
    }

    /// What the page shows. The channels of a few more servers are read on every turn, so the first picture comes at once.
    pub async fn look<S: AsyncRead + AsyncWrite + Unpin>(&mut self, line: &mut Line<S>) -> Result<Value, Failed> {
        let settings = line.ask("GET_VOICE_SETTINGS", json!({})).await?;
        let here = line.ask("GET_SELECTED_VOICE_CHANNEL", json!({})).await?;
        let id = here["id"].as_str().map(String::from);
        if id != self.followed {
            line.follow(self.followed.as_deref(), id.as_deref()).await?;
            self.followed = id.clone();
        }
        if self.read.is_none_or(|t| t.elapsed() > Duration::from_secs(600)) {
            self.read = Some(Instant::now());
            let all = line.ask("GET_GUILDS", json!({})).await?;
            let text = |v: &Value| v.as_str().unwrap_or("").to_string();
            self.servers = all["guilds"].as_array().into_iter().flatten().map(|g| (text(&g["id"]), text(&g["name"]), None)).collect();
        }
        for (server, _, channels) in self.servers.iter_mut().filter(|s| s.2.is_none()).take(4) {
            *channels = Some(match line.ask("GET_CHANNELS", json!({ "guild_id": server })).await {
                Ok(all) => voice_channels(&all["channels"]),
                Err(Failed::Refused(_)) => Vec::new(),
                Err(Failed::Gone) => return Err(Failed::Gone),
            });
        }
        let server = self.servers.iter().find(|(id, ..)| here["guild_id"] == id.as_str()).map(|(_, name, _)| name);
        let rooms: Vec<_> = self.servers.iter().filter_map(|(_, name, c)| Some(json!({ "server": name, "channels": c.as_ref().filter(|c| !c.is_empty())? }))).collect();
        Ok(json!({
            "mute": settings["mute"] == true,
            "deaf": settings["deaf"] == true,
            "channel": id.map(|id| json!({ "id": id, "name": here["name"], "server": server })),
            "people": people(&here["voice_states"], &line.speaking),
            "rooms": rooms,
        }))
    }
}

/// Kinds 2 and 13 are voice and stage channels.
fn voice_channels(all: &Value) -> Vec<Value> {
    all.as_array().into_iter().flatten().filter(|c| matches!(c["type"].as_u64(), Some(2 | 13))).map(|c| json!({ "id": c["id"], "name": c["name"] })).collect()
}

fn people(states: &Value, speaking: &HashSet<String>) -> Vec<Value> {
    let one = |v: &Value| {
        // The `mute` beside `voice_state` only says whether you have silenced this person for yourself.
        let (user, state) = (&v["user"], &v["voice_state"]);
        let is = |a: &str, b: &str| state[a] == true || state[b] == true;
        json!({
            "name": v["nick"].as_str().or(user["global_name"].as_str()).or(user["username"].as_str()).unwrap_or("?"),
            "mute": is("mute", "self_mute"),
            "deaf": is("deaf", "self_deaf"),
            "speaks": user["id"].as_str().is_some_and(|id| speaking.contains(id)),
        })
    };
    states.as_array().into_iter().flatten().map(one).collect()
}

/// One press on the phone. Only channels Discord itself has listed can be joined.
pub async fn press<S: AsyncRead + AsyncWrite + Unpin>(line: &mut Line<S>, voice: &Voice, what: &Value) -> Result<(), Failed> {
    let (cmd, args) = match (what["do"].as_str(), what["on"].as_bool(), what["id"].as_str()) {
        (Some("discord-mute"), Some(on), _) => ("SET_VOICE_SETTINGS", json!({ "mute": on })),
        (Some("discord-deaf"), Some(on), _) => ("SET_VOICE_SETTINGS", json!({ "deaf": on })),
        (Some("discord-leave"), ..) => ("SELECT_VOICE_CHANNEL", json!({ "channel_id": null })),
        (Some("discord-join"), _, Some(id)) if voice.knows(id) => ("SELECT_VOICE_CHANNEL", json!({ "channel_id": id, "force": true })),
        _ => return Ok(()),
    };
    match line.ask(cmd, args).await {
        // A full or closed channel: the page keeps showing where you are.
        Ok(_) | Err(Failed::Refused(_)) => Ok(()),
        Err(gone) => Err(gone),
    }
}

/// Stays on the line while `wanted`, shows each picture and does what was pressed.
pub async fn stay<S: AsyncRead + AsyncWrite + Unpin>(line: &mut Line<S>, wanted: impl Fn() -> bool, pressed: impl Fn() -> VecDeque<Value>, show: impl Fn(Value)) -> Result<(), Failed> {
    let mut voice = Voice::default();
    while wanted() {
        show(voice.look(line).await?);
        for _ in 0..12 {
            line.listen(Duration::from_millis(100)).await?;
            let todo = pressed();
            for what in &todo {
                press(line, &voice, what).await?;
            }
            if !todo.is_empty() {
                break;
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    fn wait<T>(what: impl std::future::Future<Output = T>) -> T {
        tokio::runtime::Builder::new_current_thread().enable_time().build().unwrap().block_on(what)
    }

    async fn read(io: &mut tokio::io::DuplexStream) -> Option<(u32, Value)> {
        let mut head = [0u8; 8];
        io.read_exact(&mut head).await.ok()?;
        let mut body = vec![0; u32::from_le_bytes(head[4..].try_into().unwrap()) as usize];
        io.read_exact(&mut body).await.ok()?;
        Some((u32::from_le_bytes(head[..4].try_into().unwrap()), serde_json::from_slice(&body).unwrap()))
    }

    fn bytes(kind: u32, what: &Value) -> Vec<u8> {
        let what = what.to_string();
        [&kind.to_le_bytes()[..], &(what.len() as u32).to_le_bytes(), what.as_bytes()].concat()
    }

    /// A made-up Discord: one server with one voice channel, and Deniz speaking in it.
    async fn discord(mut io: tokio::io::DuplexStream, log: std::sync::Arc<Mutex<Vec<String>>>) {
        let (_, hello) = read(&mut io).await.unwrap();
        assert_eq!(hello["client_id"], "42");
        // The greeting arrives in two pieces, with a sign of life that wants an answer in front.
        let greeting = [bytes(3, &json!({ "a": 1 })), bytes(1, &json!({ "cmd": "DISPATCH", "evt": "READY" }))].concat();
        io.write_all(&greeting[..21]).await.unwrap();
        tokio::time::sleep(Duration::from_millis(5)).await;
        io.write_all(&greeting[21..]).await.unwrap();
        assert_eq!(read(&mut io).await.unwrap(), (4, json!({ "a": 1 })));
        let mut inside = false;
        while let Some((_, q)) = read(&mut io).await {
            let what = q["cmd"].as_str().unwrap();
            log.lock().unwrap().push(format!("{what} {}", q["args"]));
            let data = match what {
                "GET_VOICE_SETTINGS" => json!({ "mute": true, "deaf": false }),
                "GET_SELECTED_VOICE_CHANNEL" if inside => json!({ "id": "c1", "guild_id": "g1", "name": "Oda", "voice_states": [{ "nick": "Deniz", "user": { "id": "u1" }, "voice_state": { "self_mute": true } }] }),
                "GET_GUILDS" => json!({ "guilds": [{ "id": "g1", "name": "Ekip" }, { "id": "g2", "name": "Boş" }] }),
                "GET_CHANNELS" if q["args"]["guild_id"] == "g1" => json!({ "channels": [{ "id": "t1", "name": "yazı", "type": 0 }, { "id": "c1", "name": "Oda", "type": 2 }] }),
                "GET_CHANNELS" => json!({ "channels": [] }),
                "SELECT_VOICE_CHANNEL" => {
                    inside = q["args"]["channel_id"] == "c1";
                    Value::Null
                }
                _ => Value::Null,
            };
            if what == "SUBSCRIBE" {
                io.write_all(&bytes(1, &json!({ "cmd": "DISPATCH", "evt": "SPEAKING_START", "data": { "user_id": "u1" } }))).await.unwrap();
            }
            io.write_all(&bytes(1, &json!({ "cmd": what, "nonce": q["nonce"], "data": data }))).await.unwrap();
        }
    }

    #[test]
    fn a_channel_is_joined_and_shows_who_speaks() {
        let (here, there) = tokio::io::duplex(64);
        let log = std::sync::Arc::new(Mutex::new(Vec::new()));
        let shown = Mutex::new(Vec::<Value>::new());
        wait(async {
            tokio::spawn(discord(there, log.clone()));
            let mut line = Line::open(here, "42").await.unwrap();
            let press = Mutex::new(VecDeque::from([json!({ "do": "discord-join", "id": "t1" }), json!({ "do": "discord-join", "id": "c1" })]));
            stay(&mut line, || shown.lock().unwrap().len() < 2, || std::mem::take(&mut *press.lock().unwrap()), |v| shown.lock().unwrap().push(v)).await.unwrap();
        });
        let shown = shown.into_inner().unwrap();
        assert!(shown[0]["channel"].is_null() && shown[0]["mute"] == true);
        assert_eq!(shown[0]["rooms"], json!([{ "server": "Ekip", "channels": [{ "id": "c1", "name": "Oda" }] }]));
        assert_eq!(shown[1]["channel"], json!({ "id": "c1", "name": "Oda", "server": "Ekip" }));
        assert_eq!(shown[1]["people"], json!([{ "name": "Deniz", "mute": true, "deaf": false, "speaks": true }]));
        // A text channel is not a place to join.
        assert_eq!(log.lock().unwrap().iter().filter(|l| l.starts_with("SELECT_VOICE_CHANNEL")).count(), 1);
    }

    #[test]
    fn a_closed_line_says_why() {
        let (here, mut there) = tokio::io::duplex(1024);
        wait(async {
            there.write_all(&bytes(2, &json!({ "code": 4000, "message": "Invalid Client ID" }))).await.unwrap();
            assert!(matches!(Line::open(here, "1").await, Err(Failed::Refused(m)) if m == "Invalid Client ID"));
            assert!(matches!(frame(&mut vec![1, 0, 0, 0, 255, 255, 255, 255]), Err(Failed::Gone)));
        });
    }
}
