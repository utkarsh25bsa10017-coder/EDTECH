//! WhatsApp messages to the owner: a new lead, a payment, a failed mandate.
//! Off unless WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID and OWNER_WHATSAPP are all
//! set. The sending number must be a different one, registered with Meta.
//!
//! Meta only delivers messages a business starts if they use an approved template:
//! name `pr_owner_alert`, category Utility, language English, body
//! "Prashnottar update: {{1}}. Open the admin panel for details."

use serde_json::json;

use crate::AppState;

/// Fire and forget: WhatsApp being slow or down never holds up a lead or a payment.
pub fn owner(state: &AppState, text: String) {
    let c = &state.cfg;
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    if c.wa_token.is_empty() || !digits(&c.wa_phone_id) || !digits(&c.owner_whatsapp) {
        return;
    }
    // A flood of leads must not become a flood of paid messages.
    if !state.limits.allow("owner-alert", 60, 3600) {
        return;
    }
    let text: String = text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(300).collect(); // templates refuse line breaks
    let body = json!({
        "messaging_product": "whatsapp",
        "to": c.owner_whatsapp,
        "type": "template",
        "template": { "name": "pr_owner_alert", "language": { "code": "en" }, "components": [{ "type": "body", "parameters": [{ "type": "text", "text": text }] }] }
    });
    let (http, url, token) = (state.http.clone(), format!("{}/{}/messages", c.wa_api, c.wa_phone_id), c.wa_token.clone());
    tokio::spawn(async move {
        for attempt in 1..=3u64 {
            match http.post(&url).bearer_auth(&token).json(&body).timeout(std::time::Duration::from_secs(20)).send().await {
                Ok(r) if r.status().is_success() => return,
                // A bad token, number or template does not get better by asking again.
                Ok(r) if r.status().is_client_error() && r.status().as_u16() != 429 => {
                    tracing::error!("owner alert refused: HTTP {}", r.status().as_u16());
                    return;
                }
                Ok(r) => tracing::warn!("owner alert, try {attempt}: HTTP {}", r.status().as_u16()),
                Err(e) => tracing::warn!("owner alert, try {attempt}: {}", e.without_url()),
            }
            tokio::time::sleep(std::time::Duration::from_secs(10 * attempt)).await;
        }
    });
}
