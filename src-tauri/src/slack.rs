//! What is unread in Slack: mentions and direct messages, read with a token of the user's own Slack app that can only read.
//! `phone_chat.rs` keeps the token and says when to look.
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::Duration;

const ITEMS_MAX: usize = 40;
const PEOPLE_EACH: usize = 10;
const MARKS_EACH: usize = 12;

#[derive(Debug)]
pub enum Failed {
    /// Slack doesn't take the token any more, or never did.
    Token,
    /// Too many questions; wait this many seconds.
    Later(u64),
    Other(String),
}

pub struct Slack {
    token: String,
    me: String,
    pub name: String,
    people: HashMap<String, Option<String>>,
    /// Up to where a conversation, or a thread in it, has been read.
    marks: HashMap<String, f64>,
    /// When each mark was last asked for, counted in questions.
    checked: HashMap<String, u64>,
    turn: u64,
    /// What opens each message in Slack's own app.
    pub links: HashMap<String, String>,
}

struct Item {
    id: String,
    channel: String,
    thread: Option<String>,
    at: f64,
    from: Value,
}

impl Slack {
    /// Asks Slack whose token this is.
    pub async fn open(token: &str) -> Result<Self, Failed> {
        let mut slack = Self { token: token.into(), me: String::new(), name: String::new(), people: HashMap::new(), marks: HashMap::new(), checked: HashMap::new(), turn: 0, links: HashMap::new() };
        let said = slack.ask("auth.test", &[]).await?;
        slack.me = said["user_id"].as_str().ok_or(Failed::Token)?.to_string();
        slack.name = [said["user"].as_str(), said["team"].as_str()].into_iter().flatten().collect::<Vec<_>>().join(" · ");
        Ok(slack)
    }

    async fn ask(&self, method: &str, values: &[(&str, &str)]) -> Result<Value, Failed> {
        let offline = |e: reqwest::Error| Failed::Other(e.without_url().to_string());
        // Never follows a redirect: the token goes to Slack and nowhere else.
        let client = reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(15)).build().map_err(offline)?;
        let answer = client.get(format!("https://slack.com/api/{method}")).query(values).bearer_auth(&self.token).send().await.map_err(offline)?;
        if answer.status().as_u16() == 429 {
            return Err(Failed::Later(answer.headers().get("retry-after").and_then(|v| v.to_str().ok()?.parse().ok()).unwrap_or(60)));
        }
        let said: Value = serde_json::from_str(&answer.text().await.map_err(offline)?).unwrap_or_default();
        said_yes(said)
    }

    /// The unread ones, newest first; nothing when they are no longer `wanted` half way.
    pub async fn look(&mut self, wanted: impl Fn() -> bool) -> Result<Option<Vec<Value>>, Failed> {
        let mention = format!("<@{}>", self.me);
        let mut items: Vec<Item> = Vec::new();
        for query in [mention.as_str(), "to:me"] {
            if !wanted() {
                return Ok(None);
            }
            let found = self.ask("search.messages", &[("query", query), ("sort", "timestamp"), ("sort_dir", "desc"), ("count", "20")]).await?;
            for item in found["messages"]["matches"].as_array().into_iter().flatten().filter_map(item) {
                if item.from["user"] != self.me.as_str() && !items.iter().any(|i| i.id == item.id) {
                    items.push(item);
                }
            }
        }
        items.sort_by(|a, b| b.at.total_cmp(&a.at));
        items.truncate(ITEMS_MAX);

        for (key, channel, thread) in to_ask(&items, &self.marks, &self.checked) {
            if !wanted() {
                return Ok(None);
            }
            let read = match &thread {
                None => self.ask("conversations.info", &[("channel", &channel)]).await.map(|a| a["channel"]["last_read"].clone()),
                Some(ts) => self.ask("conversations.replies", &[("channel", &channel), ("ts", ts), ("limit", "1")]).await.map(|a| a["messages"][0]["last_read"].clone()),
            };
            match read {
                Ok(at) => {
                    if let Some(at) = time(&at) {
                        self.marks.insert(key.clone(), at);
                    }
                }
                // This one can't be seen; the others can.
                Err(Failed::Other(_)) => {}
                Err(e) => return Err(e),
            }
            self.turn += 1;
            self.checked.insert(key, self.turn);
        }
        items.retain(|i| unread(i, &self.marks));

        let mut names: Vec<String> = Vec::new();
        for i in &items {
            let direct = direct(i);
            for who in [i.from["user"].as_str(), i.from["channel"]["name"].as_str().filter(|_| direct)].into_iter().flatten().map(String::from).chain(mentioned(i.from["text"].as_str().unwrap_or(""))) {
                if !self.people.contains_key(&who) && !names.contains(&who) {
                    names.push(who);
                }
            }
        }
        for who in names.into_iter().take(PEOPLE_EACH) {
            if !wanted() {
                return Ok(None);
            }
            let name = match self.ask("users.info", &[("user", &who)]).await {
                Ok(said) => {
                    let user = &said["user"];
                    [&user["profile"]["display_name"], &user["real_name"], &user["name"]].into_iter().filter_map(|n| n.as_str()).find(|n| !n.is_empty()).map(String::from)
                }
                Err(Failed::Other(_)) => None,
                Err(e) => return Err(e),
            };
            self.people.insert(who, name);
        }

        self.links = items.iter().filter_map(|i| Some((i.id.clone(), link(i)?))).collect();
        Ok(Some(items.iter().map(|i| self.show(i)).collect()))
    }

    fn show(&self, i: &Item) -> Value {
        let named = |id: &str| self.people.get(id).cloned().flatten();
        let channel = &i.from["channel"];
        let who = i.from["user"].as_str().and_then(named).or(i.from["username"].as_str().filter(|n| !n.is_empty()).map(String::from));
        let place = if direct(i) || channel["is_mpim"] == true { None } else { channel["name"].as_str().map(|n| format!("#{n}")) };
        json!({ "id": i.id, "who": who.unwrap_or_else(|| "Slack".into()), "place": place, "text": plain(i.from["text"].as_str().unwrap_or(""), &named), "at": (i.at * 1000.0) as u64 })
    }
}

fn said_yes(said: Value) -> Result<Value, Failed> {
    if said["ok"] == true {
        return Ok(said);
    }
    let why = said["error"].as_str().unwrap_or("no answer");
    Err(match why {
        "invalid_auth" | "not_authed" | "token_revoked" | "token_expired" | "account_inactive" => Failed::Token,
        "ratelimited" | "rate_limited" => Failed::Later(60),
        _ => Failed::Other(why.to_string()),
    })
}

fn time(ts: &Value) -> Option<f64> {
    ts.as_str()?.parse().ok()
}

fn item(from: &Value) -> Option<Item> {
    let (channel, ts) = (from["channel"]["id"].as_str()?, from["ts"].as_str()?);
    // Only the link says which thread a reply belongs to.
    let thread = from["permalink"].as_str().and_then(|l| l.split(['?', '&']).find_map(|p| p.strip_prefix("thread_ts="))).filter(|t| *t != ts);
    Some(Item { id: format!("{channel}:{ts}"), channel: channel.into(), thread: thread.map(String::from), at: time(&from["ts"])?, from: from.clone() })
}

/// A conversation with one person; its name in the results is that person's id.
fn direct(i: &Item) -> bool {
    i.from["channel"]["is_im"] == true || i.channel.starts_with('D')
}

fn mark_of(i: &Item) -> String {
    i.thread.as_ref().map_or(i.channel.clone(), |t| format!("{}:{t}", i.channel))
}

/// The marks to ask for now, as key, channel and thread: only where something is newer than what is known to be read. The ones
/// never asked for come first, then those asked longest ago, so with many conversations each one has its turn.
fn to_ask(items: &[Item], marks: &HashMap<String, f64>, checked: &HashMap<String, u64>) -> Vec<(String, String, Option<String>)> {
    let mut all: Vec<(String, String, Option<String>)> = Vec::new();
    for i in items {
        for (key, thread) in [(i.channel.clone(), None), (mark_of(i), i.thread.clone())] {
            if !all.iter().any(|(k, ..)| *k == key) && marks.get(&key).is_none_or(|m| i.at > *m) {
                all.push((key, i.channel.clone(), thread));
            }
        }
    }
    all.sort_by_key(|(key, ..)| checked.get(key).copied().unwrap_or(0));
    all.truncate(MARKS_EACH);
    all
}

/// A thread keeps its own mark while you follow it; the channel's counts otherwise. With no mark at all, nothing is claimed.
fn unread(i: &Item, marks: &HashMap<String, f64>) -> bool {
    marks.get(&mark_of(i)).or(marks.get(&i.channel)).is_some_and(|m| i.at > *m)
}

fn link(i: &Item) -> Option<String> {
    let safe = |t: &str| !t.is_empty() && t.chars().all(|c| c.is_ascii_alphanumeric() || c == '.');
    let team = i.from["team"].as_str().filter(|t| safe(t))?;
    let ts = i.from["ts"].as_str().filter(|t| safe(t))?;
    safe(&i.channel).then(|| format!("slack://channel?team={team}&id={}&message={ts}", i.channel))
}

/// The people named in a message as `<@U123>`, without a name beside it.
fn mentioned(text: &str) -> Vec<String> {
    text.split("<@").skip(1).filter_map(|p| p.split_once('>')).filter(|(id, _)| !id.contains('|') && !id.is_empty()).map(|(id, _)| id.to_string()).collect()
}

/// Slack's markup as a person reads it.
fn plain(text: &str, named: &dyn Fn(&str) -> Option<String>) -> String {
    let mut out = String::new();
    let mut rest = text;
    while let Some((before, after)) = rest.split_once('<') {
        out.push_str(before);
        let Some((inside, next)) = after.split_once('>') else {
            rest = after;
            break;
        };
        let (what, label) = inside.split_once('|').map_or((inside, None), |(a, b)| (a, Some(b)));
        match (what.chars().next(), label) {
            (Some('@'), None) => out.push_str(&format!("@{}", named(&what[1..]).unwrap_or_else(|| "?".into()))),
            (Some('@' | '#'), Some(name)) => out.push_str(&format!("{}{}", &what[..1], name.trim_start_matches(['@', '#']))),
            (Some('!'), None) => out.push_str(&format!("@{}", &what[1..])),
            (_, label) => out.push_str(label.unwrap_or(what)),
        }
        rest = next;
    }
    out.push_str(rest);
    out.replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&").split_whitespace().collect::<Vec<_>>().join(" ").chars().take(300).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn markup_reads_like_text() {
        let named = |id: &str| (id == "U1").then(|| "Deniz".to_string());
        assert_eq!(plain("<@U1> <#C1|genel>\n<https://a.b/c|rapor> <https://a.b> a &lt; b &amp; c <!here>", &named), "@Deniz #genel rapor https://a.b a < b & c @here");
        assert_eq!(plain("<@U9> <yarım", &named), "@? yarım");
        assert_eq!(mentioned("<@U1> ve <@U2|ada> <@U3>"), ["U1", "U3"]);
    }

    #[test]
    fn only_newer_than_the_mark_is_unread() {
        let one = |link: &str| item(&json!({ "channel": { "id": "C1" }, "ts": "200.5", "team": "T1", "permalink": link })).unwrap();
        let (top, reply) = (one("https://x.slack.com/archives/C1/p2005"), one("https://x.slack.com/archives/C1/p2005?thread_ts=100.1&cid=C1"));
        assert_eq!((mark_of(&top), mark_of(&reply)), ("C1".into(), "C1:100.1".into()));
        let mut marks = HashMap::new();
        assert!(!unread(&top, &marks));
        marks.insert("C1".to_string(), 150.0);
        assert!(unread(&top, &marks) && unread(&reply, &marks));
        marks.insert("C1:100.1".to_string(), 200.5);
        assert!(unread(&top, &marks) && !unread(&reply, &marks));
        assert_eq!(link(&top).unwrap(), "slack://channel?team=T1&id=C1&message=200.5");
        assert!(item(&json!({ "channel": {}, "ts": "1" })).is_none());
    }

    #[test]
    fn every_conversation_has_its_turn() {
        let items: Vec<Item> = (0..20).map(|n| item(&json!({ "channel": { "id": format!("C{n}") }, "ts": "200.5" })).unwrap()).collect();
        let (mut marks, mut checked) = (HashMap::from([("C0".to_string(), 300.0)]), HashMap::new());
        let first = to_ask(&items, &marks, &checked);
        assert_eq!((first.len(), first[0].0.as_str()), (MARKS_EACH, "C1"));
        for (n, (key, ..)) in first.into_iter().enumerate() {
            marks.insert(key.clone(), 100.0);
            checked.insert(key, n as u64 + 1);
        }
        let next: Vec<String> = to_ask(&items, &marks, &checked).into_iter().map(|(key, ..)| key).collect();
        assert_eq!(next[..8], ["C13", "C14", "C15", "C16", "C17", "C18", "C19", "C1"]);
    }

    #[test]
    fn a_dead_token_is_told_apart() {
        assert!(matches!(said_yes(json!({ "ok": false, "error": "token_revoked" })), Err(Failed::Token)));
        assert!(matches!(said_yes(json!({ "ok": false, "error": "missing_scope" })), Err(Failed::Other(_))));
        assert!(said_yes(json!({ "ok": true })).is_ok());
    }
}
