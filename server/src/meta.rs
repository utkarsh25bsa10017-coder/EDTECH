//! Server-side Purchase events (Meta Conversions API). Off unless both
//! META_DATASET_ID and META_CAPI_TOKEN are set. A purchase is sent only for a
//! visitor who allowed ad measurement, once per order, with the order id as the
//! event id so Meta can drop the Pixel's copy. The phone number is sent hashed.

use axum::http::HeaderMap;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use crate::{now, AppState};

const API: &str = "https://graph.facebook.com/v23.0";

fn cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    headers.get("cookie")?.to_str().ok()?.split(';').find_map(|c| {
        let (k, v) = c.trim().split_once('=')?;
        (k == name && v.len() <= 200 && v.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))).then(|| v.to_string())
    })
}

/// utm_* tags only, short and plain, from a query string the browser sent.
fn utm(raw: Option<&str>) -> Map<String, Value> {
    let mut out = Map::new();
    for pair in raw.unwrap_or("").trim_start_matches('?').split('&').take(20) {
        let Some((k, v)) = pair.split_once('=') else { continue };
        let ok = v.len() <= 80 && !v.is_empty() && v.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-%+".contains(&b));
        if ok && ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].contains(&k) {
            out.insert(k.to_string(), Value::String(v.to_string()));
        }
    }
    out
}

/// What the order remembers about where the buyer came from. Without consent
/// only the campaign tags are kept, and nothing that identifies the browser.
pub fn attribution(headers: &HeaderMap, query: Option<&str>, ads_ok: bool) -> Value {
    let mut m = utm(query);
    m.insert("ads_ok".into(), Value::Bool(ads_ok));
    if ads_ok {
        for (k, name) in [("fbp", "_fbp"), ("fbc", "_fbc")] {
            if let Some(v) = cookie(headers, name) {
                m.insert(k.into(), Value::String(v));
            }
        }
        if let Some(ua) = headers.get("user-agent").and_then(|v| v.to_str().ok()) {
            m.insert("ua".into(), Value::String(ua.chars().take(300).collect()));
        }
    }
    Value::Object(m)
}

fn hash_phone(phone: &str) -> String {
    let digits: String = phone.chars().filter(|c| c.is_ascii_digit()).collect();
    let full = if digits.len() == 10 { format!("91{digits}") } else { digits };
    hex::encode(Sha256::digest(full.as_bytes()))
}

fn event(order_id: &str, phone: &str, exam: &str, tier: &str, paise: i64, a: &Value, at: i64, site: &str) -> Value {
    let mut user = json!({ "ph": [hash_phone(phone)] });
    for (from, to) in [("fbp", "fbp"), ("fbc", "fbc"), ("ua", "client_user_agent")] {
        if let Some(v) = a[from].as_str() {
            user[to] = json!(v);
        }
    }
    json!({
        "event_name": "Purchase",
        "event_time": at,
        "event_id": order_id,
        "action_source": "website",
        "event_source_url": format!("{site}/buy/"),
        "user_data": user,
        "custom_data": { "currency": "INR", "value": paise as f64 / 100.0, "content_name": tier, "content_category": exam, "order_id": order_id }
    })
}

/// Fire and forget: a slow or failing Meta never delays or undoes a purchase.
pub fn purchase(state: &AppState, order_id: &str, phone: &str, exam: &str, tier: &str, paise: i64, attribution: Option<Value>) {
    let (id, token) = (state.cfg.meta_dataset_id.clone(), state.cfg.meta_capi_token.clone());
    let Some(a) = attribution.filter(|a| a["ads_ok"] == true) else { return };
    if id.is_empty() || token.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return;
    }
    let mut body = json!({ "data": [event(order_id, phone, exam, tier, paise, &a, now(), &state.cfg.site_url)], "access_token": token });
    if !state.cfg.meta_test_code.is_empty() {
        body["test_event_code"] = json!(state.cfg.meta_test_code);
    }
    let (http, order) = (state.http.clone(), order_id.to_string());
    tokio::spawn(async move {
        for attempt in 1..=4 {
            let res = http.post(format!("{API}/{id}/events")).json(&body).timeout(std::time::Duration::from_secs(20)).send().await;
            // without_url / status only: the token must never reach the log.
            match res {
                Ok(r) if r.status().is_success() => return,
                Ok(r) if r.status().is_client_error() && r.status().as_u16() != 429 => {
                    tracing::warn!("meta purchase for {order} refused: {}", r.status());
                    return;
                }
                Ok(r) => tracing::warn!("meta purchase for {order}, try {attempt}: {}", r.status()),
                Err(e) => tracing::warn!("meta purchase for {order}, try {attempt}: {}", e.without_url()),
            }
            tokio::time::sleep(std::time::Duration::from_secs(10)).await;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_identifying_is_kept_without_consent() {
        let mut h = HeaderMap::new();
        h.insert("cookie", "_fbp=fb.1.123.456; pq=1".parse().unwrap());
        h.insert("user-agent", "Phone".parse().unwrap());
        let a = attribution(&h, Some("?utm_source=ig&utm_campaign=mppsc_1&fbclid=abc&utm_term=<x>"), false);
        assert_eq!(a, json!({ "utm_source": "ig", "utm_campaign": "mppsc_1", "ads_ok": false }));
        let b = attribution(&h, None, true);
        assert_eq!((b["fbp"].as_str(), b["ua"].as_str()), (Some("fb.1.123.456"), Some("Phone")));
    }

    #[test]
    fn event_hides_the_phone_and_carries_the_order_id() {
        let e = event("order_1", "9876543210", "mppsc", "mains", 99900, &json!({ "ads_ok": true }), 5, "https://x.in");
        let text = e.to_string();
        assert!(!text.contains("9876543210"));
        assert_eq!(e["event_id"], "order_1");
        assert_eq!(e["custom_data"]["value"], 999.0);
        assert_eq!(hash_phone("9876543210"), hash_phone("919876543210"));
    }
}
