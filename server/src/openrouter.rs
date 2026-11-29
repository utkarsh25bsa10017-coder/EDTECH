//! OpenRouter chat completions, free models only. The list is tried in order;
//! models that can run without training on the data come first (data_collection
//! "deny"). A model id that doesn't end in ":free" is refused, so a typo in the
//! settings can't start spending credits.

use serde_json::{json, Value};
use std::time::Duration;

use crate::AppState;

const TRY_TIMEOUT: Duration = Duration::from_secs(22);
/// The website gives up after 70 s.
const TOTAL: Duration = Duration::from_secs(60);

pub async fn ask(state: &AppState, system: &str, messages: &[Value]) -> Result<String, String> {
    let cfg = &state.cfg;
    let started = std::time::Instant::now();
    let mut last = String::from("no free model configured");
    // Models that failed a moment ago go last; they are still tried if nothing else answers.
    let (rested, fresh): (Vec<&String>, Vec<&String>) = cfg.chat_free_models.iter().partition(|e| state.chat.resting(e.trim_end_matches('!')));
    for entry in fresh.into_iter().chain(rested) {
        // "model!" = only on providers that don't train on prompts.
        let (model, private) = match entry.strip_suffix('!') {
            Some(m) => (m, true),
            None => (entry.as_str(), false),
        };
        if !model.ends_with(":free") {
            continue;
        }
        if started.elapsed() + Duration::from_secs(4) > TOTAL {
            break;
        }
        if !state.chat.take_request(cfg.chat_daily_limit) {
            return Err("daily limit reached".into());
        }
        let mut msgs = vec![json!({ "role": "system", "content": system })];
        msgs.extend_from_slice(messages);
        let mut body = json!({
            "model": model,
            "messages": msgs,
            "max_tokens": 1200,
            "temperature": 0.3,
            "reasoning": { "effort": "low", "exclude": true }
        });
        if private {
            body["provider"] = json!({ "data_collection": "deny" });
        }
        let res = state
            .http
            .post(format!("{}/chat/completions", cfg.openrouter_api))
            .bearer_auth(&cfg.openrouter_key)
            .timeout(TRY_TIMEOUT.min(TOTAL.saturating_sub(started.elapsed())))
            .json(&body)
            .send()
            .await;
        last = match res {
            Ok(r) => {
                let status = r.status();
                let v: Value = r.json().await.unwrap_or(Value::Null);
                let text = v["choices"][0]["message"]["content"].as_str().unwrap_or("").trim().to_string();
                if status.is_success() && !text.is_empty() && v["choices"][0]["finish_reason"] != "length" {
                    return Ok(text);
                }
                if matches!(status.as_u16(), 404 | 429 | 500..=599) {
                    state.chat.rest(model); // busy or gone: try it last for a while
                }
                format!("{model}: HTTP {} {}", status.as_u16(), v["error"]["message"].as_str().unwrap_or("empty or cut-off reply"))
            }
            Err(e) => format!("{model}: {}", e.without_url()),
        };
        tracing::warn!("chat: {last}");
    }
    Err(last)
}
