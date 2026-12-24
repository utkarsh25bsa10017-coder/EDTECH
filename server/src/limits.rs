//! Request limits: a general one on every API call, and tighter ones for sign-in,
//! sign-up, leads, attempts and password hashing.
use crate::{api::client_ip, now, AppState};
use axum::{
    extract::{ConnectInfo, Request, State},
    http::{header, Method, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
    Json,
};
use std::{collections::HashMap, net::SocketAddr, sync::Mutex};

/// Per visitor and minute. A test page makes a handful of calls; an admin table a few dozen.
const READS: u32 = 240;
const WRITES: u32 = 60;
/// Per connecting machine and minute. Everyone on the website arrives through Vercel's
/// addresses, so this is high; it stops one machine that calls the API directly and makes
/// up a new visitor address each time.
const PER_PEER: u32 = 6000;

/// Runs before every handler, so an over-limit call never reaches the database.
/// Razorpay's and Meta's signed webhooks are exempt: a dropped payment message is worse.
pub async fn guard(State(state): State<AppState>, ConnectInfo(addr): ConnectInfo<SocketAddr>, req: Request, next: Next) -> Response {
    let path = req.uri().path();
    if path.contains("razorpay") || path.contains("/whatsapp/webhook") || path.ends_with("/health") {
        return next.run(req).await;
    }
    let read = matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS);
    let (kind, max) = if read { ("r", READS) } else { ("w", WRITES) };
    let ip = client_ip(req.headers(), &addr);
    let peer = req.headers().get("x-forwarded-for").and_then(|v| v.to_str().ok()).and_then(|v| v.rsplit(',').next()).map(|s| s.trim().chars().take(45).collect::<String>()).unwrap_or_else(|| addr.ip().to_string());
    let l = &state.limits;
    if !l.allow(&format!("peer:{peer}"), PER_PEER, 60) || !l.allow(&format!("all-{kind}:{ip}"), max, 60) {
        return (StatusCode::TOO_MANY_REQUESTS, [(header::RETRY_AFTER, "60")], Json(serde_json::json!({ "error": "too many requests, wait a minute" }))).into_response();
    }
    next.run(req).await
}

pub struct Limits {
    hits: Mutex<HashMap<String, (i64, u32)>>,
    /// Argon2 needs ~19 MB a time: never run many at once on a small server.
    pub hashing: tokio::sync::Semaphore,
}

impl Default for Limits {
    fn default() -> Self {
        Limits { hits: Mutex::default(), hashing: tokio::sync::Semaphore::new(3) }
    }
}

impl Limits {
    /// Counts one use of `key`; false once there are more than `max` within `secs`.
    pub fn allow(&self, key: &str, max: u32, secs: i64) -> bool {
        self.count(key, secs, 1) <= max
    }
    /// Uses so far, without adding one.
    pub fn used(&self, key: &str, secs: i64) -> u32 {
        self.count(key, secs, 0)
    }
    fn count(&self, key: &str, secs: i64, add: u32) -> u32 {
        let Ok(mut m) = self.hits.lock() else { return 0 };
        let t = now();
        if m.len() > 50_000 {
            m.retain(|_, (start, _)| t - *start < 3600);
            // Still full: someone is making up addresses. Drop the short-lived general counters.
            if m.len() > 50_000 {
                m.retain(|k, _| !k.starts_with("all-") && !k.starts_with("peer:"));
            }
        }
        let e = m.entry(key.to_string()).or_insert((t, 0));
        if t - e.0 >= secs {
            *e = (t, 0);
        }
        e.1 = e.1.saturating_add(add);
        e.1
    }
    pub fn clear(&self, key: &str) {
        if let Ok(mut m) = self.hits.lock() {
            m.remove(key);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stops_after_max_and_keeps_visitors_apart() {
        let l = Limits::default();
        assert!((0..5).all(|_| l.allow("a", 5, 60)));
        assert!(!l.allow("a", 5, 60));
        assert!(l.allow("b", 5, 60));
        l.clear("a");
        assert!(l.allow("a", 5, 60));
    }
}
