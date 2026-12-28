//! DeepL: translates only. Its key is kept and sent like the others' (ai.rs).
use crate::ai::{post, send, Access};
use serde_json::json;

/// The panel's language names as DeepL's codes. As a target, some languages need a country.
fn code(language: &str, target: bool) -> Option<&'static str> {
    Some(match language {
        "Turkish" => "TR",
        "English" if target => "EN-US",
        "English" => "EN",
        "German" => "DE",
        "French" => "FR",
        "Spanish" => "ES",
        "Italian" => "IT",
        "Russian" => "RU",
        "Arabic" => "AR",
        "Japanese" => "JA",
        "Korean" => "KO",
        "Chinese" => "ZH",
        "Portuguese" if target => "PT-BR",
        "Portuguese" => "PT",
        "Dutch" => "NL",
        "Polish" => "PL",
        "Swedish" => "SV",
        "Greek" => "EL",
        "Ukrainian" => "UK",
        "Persian" => "FA",
        "Hindi" => "HI",
        "Indonesian" => "ID",
        "Azerbaijani" => "AZ",
        "Kurdish" => "KMR",
        _ => return None,
    })
}

/// The translations in order, each with the language DeepL took the text for.
async fn request(access: &Access, texts: &[&str], from: Option<&str>, to: &str) -> Result<Vec<(String, String)>, String> {
    let mut body = json!({ "text": texts, "target_lang": to, "preserve_formatting": true });
    if let Some(from) = from {
        body["source_lang"] = json!(from);
    }
    let answer = send(access, post(access, "translate", &body), 60).await?;
    let list: Vec<(String, String)> = answer["translations"].as_array().into_iter().flatten()
        .map(|t| (t["text"].as_str().unwrap_or("").to_string(), t["detected_source_language"].as_str().unwrap_or("").to_uppercase()))
        .collect();
    if list.len() == texts.len() { Ok(list) } else { Err("DeepL'den eksik cevap geldi".into()) }
}

/// Any language pair of the panel. "auto" as the target: Turkish goes to English, anything else to Turkish.
pub async fn translate(access: &Access, text: &str, from: &str, to: &str) -> Result<String, String> {
    let unknown = "DeepL bu dili bilmiyor";
    let source = if from == "auto" { None } else { Some(code(from, false).ok_or(unknown)?) };
    let target = if to == "auto" { "TR" } else { code(to, true).ok_or(unknown)? };
    let one = |list: Vec<(String, String)>| list.into_iter().next().unwrap_or_default();
    let (mut done, found) = one(request(access, &[text], source, target).await?);
    if to == "auto" && found == "TR" {
        (done, _) = one(request(access, &[text], Some("TR"), "EN-US").await?);
    }
    Ok(done)
}

/// Song lyrics to Turkish; empty lines stay empty.
pub async fn translate_lines(access: &Access, lines: &[String]) -> Result<Vec<String>, String> {
    let filled: Vec<usize> = (0..lines.len()).filter(|&i| !lines[i].trim().is_empty()).take(150).collect();
    let mut result = vec![String::new(); lines.len()];
    for group in filled.chunks(50) {
        let texts: Vec<&str> = group.iter().map(|&i| lines[i].as_str()).collect();
        for (&i, (text, _)) in group.iter().zip(request(access, &texts, None, "TR").await?) {
            result[i] = text;
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::tests::{service, wait};

    #[test]
    fn turkish_goes_to_english_and_the_rest_to_turkish() {
        let (url, got) = service(vec![
            (200, r#"{"translations":[{"detected_source_language":"TR","text":"merhaba"}]}"#),
            (200, r#"{"translations":[{"detected_source_language":"TR","text":"hello"}]}"#),
            (200, r#"{"translations":[{"detected_source_language":"DE","text":"selam"}]}"#),
        ]);
        let access = Access { id: "deepl", url, key: "k:fx".into() };
        assert_eq!(wait(translate(&access, "merhaba", "auto", "auto")).unwrap(), "hello");
        assert_eq!(wait(translate(&access, "hallo", "German", "auto")).unwrap(), "selam");
        let requests = got.join().unwrap();
        assert!(requests[0].contains("DeepL-Auth-Key k:fx") && requests[0].contains(r#""target_lang":"TR""#) && !requests[0].contains("source_lang"));
        assert!(requests[1].contains(r#""target_lang":"EN-US""#) && requests[2].contains(r#""source_lang":"DE""#));
    }

    #[test]
    fn lines_keep_their_places_and_failures_are_explained() {
        let (url, got) = service(vec![(200, r#"{"translations":[{"text":"bir"},{"text":"iki"}]}"#), (456, r#"{"message":"Quota exceeded"}"#), (403, "")]);
        let access = Access { id: "deepl", url, key: "k".into() };
        let lines = ["one".to_string(), String::new(), "two".into()];
        assert_eq!(wait(translate_lines(&access, &lines)).unwrap(), ["bir", "", "iki"]);
        assert!(wait(translate_lines(&access, &lines)).unwrap_err().contains("Quota exceeded"));
        assert!(wait(translate_lines(&access, &lines)).unwrap_err().starts_with("Anahtar kabul edilmedi"));
        got.join().unwrap();
    }
}
