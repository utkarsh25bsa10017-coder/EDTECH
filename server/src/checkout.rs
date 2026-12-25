//! Paid packs: prices, what each pack unlocks, and Razorpay checkout.
//!
//! The browser never decides the amount. `create_order` looks the price up here,
//! stores the order, and a pass is granted only for a stored order, after either
//! Razorpay's signed webhook or a signed callback confirmed with Razorpay's API.

use axum::{
    body::Bytes,
    extract::State,
    http::{HeaderMap, StatusCode},
    Json,
};
use hmac::{Hmac, Mac};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::Sha256;

use crate::{
    api::{rate_ok, ApiError, ApiResult},
    auth, content, now, AppState,
};

/// Packs per exam, price in rupees. Keep in step with web/src/lib/pricing.ts
/// (create_order refuses a price the page didn't show).
const PACKS: [(&str, i64); 11] = [
    ("crash", 499),
    ("fast2", 499),
    ("pass", 999),
    ("probable", 699),
    ("complete", 1499),
    ("tre-ctet", 799),
    ("tre-stet", 799),
    ("mains", 999),
    ("prelims-mains", 1299),
    ("uptet-mock", 799),
    ("uptet-full", 1399),
];

/// Sold as a monthly mandate (subs.rs). Every other pack is one payment.
pub fn monthly(tier: &str) -> bool {
    matches!(tier, "crash" | "mains" | "prelims-mains")
}

/// The exams a pack covers: two for the teacher bundles, else the one chosen.
fn exams_of<'a>(tier: &str, exam: &'a str) -> Option<Vec<&'a str>> {
    match tier {
        "tre-ctet" => matches!(exam, "bpsc-tre" | "ctet").then(|| vec!["bpsc-tre", "ctet"]),
        "tre-stet" => matches!(exam, "bpsc-tre" | "bihar-stet").then(|| vec!["bpsc-tre", "bihar-stet"]),
        // Written papers exist for MPPSC only.
        "crash" | "mains" | "prelims-mains" => (exam == "mppsc").then(|| vec![exam]),
        // MPPSC sells one Prelims pack; the older packs stay valid for people who own them.
        "fast2" | "pass" | "probable" | "complete" if exam == "mppsc" => None,
        // UPTET has its own two packs, and nothing else.
        "uptet-mock" | "uptet-full" => (exam == "uptet").then(|| vec![exam]),
        _ if exam == "uptet" => None,
        _ => Some(vec![exam]),
    }
}

/// The crash pack's plan: about 40 days, ending the day before Prelims (plan.rs).
pub const CRASH_WEEKS: usize = 6;

/// Weeks of study plan in a pack (0 = none).
pub fn plan_weeks(tier: &str) -> usize {
    match tier {
        "crash" => CRASH_WEEKS,
        "fast2" => 8,
        "uptet-mock" | "uptet-full" => 9,
        "pass" | "complete" | "tre-ctet" | "tre-stet" | "prelims-mains" => 12,
        _ => 0,
    }
}

fn price_of(tier: &str) -> Option<i64> {
    PACKS.iter().find(|(t, _)| *t == tier).map(|(_, p)| *p)
}

/// What a pack opens. `what` is a paper kind, or "practice" for the full topic bank.
pub fn unlocks(tier: &str, what: &str) -> bool {
    match tier {
        "prelims-mains" => true,
        "mains" => what == "mains",
        // Prelims packs never open the Mains papers.
        _ if what == "mains" => false,
        "crash" | "complete" | "tre-ctet" | "tre-stet" | "uptet-full" => true,
        "uptet-mock" => matches!(what, "mock" | "topic" | "pyq"),
        "pass" => matches!(what, "mock" | "topic" | "sample" | "pyq" | "practice" | "trend"),
        "fast2" => matches!(what, "mock" | "topic" | "pyq"),
        "probable" => matches!(what, "probable" | "pyq"),
        _ => false,
    }
}

/// True if a buyer holding `owned` gains nothing from `wanted`.
pub(crate) fn covers(owned: &str, wanted: &str) -> bool {
    owned == wanted
        || owned == "prelims-mains"
        || (matches!(owned, "crash" | "complete" | "tre-ctet" | "tre-stet") && !matches!(wanted, "mains" | "prelims-mains"))
        || (owned == "pass" && wanted == "fast2")
        || (owned == "uptet-full" && wanted == "uptet-mock")
}

fn hmac_ok(secret: &str, data: &[u8], signature_hex: &str) -> bool {
    let Ok(sig) = hex::decode(signature_hex) else { return false };
    let Ok(mut mac) = Hmac::<Sha256>::new_from_slice(secret.as_bytes()) else { return false };
    mac.update(data);
    mac.verify_slice(&sig).is_ok() // constant time
}

pub(crate) async fn razorpay(state: &AppState, req: reqwest::RequestBuilder) -> Result<Value, String> {
    let res = req
        .basic_auth(&state.cfg.razorpay_key_id, Some(&state.cfg.razorpay_key_secret))
        .timeout(std::time::Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = res.status();
    let v: Value = res.json().await.map_err(|e| e.to_string())?;
    if status.is_success() {
        Ok(v)
    } else {
        Err(format!("{status}: {}", v["error"]["description"].as_str().unwrap_or("")))
    }
}

#[derive(Deserialize)]
pub struct OrderReq {
    exam: String,
    tier: String,
    /// Rupees shown to the buyer.
    price: i64,
    /// Campaign tags the visitor arrived with (utm_*), kept on the order. Optional.
    #[serde(default)]
    utm: Option<String>,
    /// True only if the visitor allowed ad measurement.
    #[serde(default)]
    ads_ok: bool,
}

pub async fn create_order(State(state): State<AppState>, headers: HeaderMap, Json(req): Json<OrderReq>) -> ApiResult<Json<Value>> {
    let user = auth::current_user(&state, &headers).await.ok_or_else(ApiError::unauthorized)?;
    let phone = user.phone.clone().ok_or_else(|| ApiError::bad("this account has no phone number"))?;
    if !content::valid_exam(&req.exam) {
        return Err(ApiError::bad("unknown exam"));
    }
    let price = price_of(&req.tier).ok_or_else(|| ApiError::bad("unknown pack"))?;
    if price != req.price {
        return Err(ApiError(StatusCode::PRECONDITION_FAILED, "the price has changed, reload the page".into()));
    }
    if state.cfg.razorpay_key_id.is_empty() || state.cfg.razorpay_key_secret.is_empty() || state.cfg.razorpay_secret.is_empty() {
        return Err(ApiError(StatusCode::SERVICE_UNAVAILABLE, "payments not configured yet".into()));
    }
    // CTET and Bihar STET have no most-probable set.
    if req.tier == "probable" && matches!(req.exam.as_str(), "ctet" | "bihar-stet") {
        return Err(ApiError::bad("this pack is not sold for this exam"));
    }
    let exams = exams_of(&req.tier, &req.exam).ok_or_else(|| ApiError::bad("this pack does not cover that exam"))?;
    let owned: Vec<(String, String)> = sqlx::query_as("SELECT exam, tier FROM passes WHERE phone = $1 AND exam = ANY($2) AND expires_at > $3")
        .bind(&phone)
        .bind(&exams)
        .bind(now())
        .fetch_all(&state.db)
        .await
        .map_err(ApiError::internal)?;
    if exams.iter().all(|e| owned.iter().any(|(x, o)| x == e && covers(o, &req.tier))) {
        return Err(ApiError(StatusCode::CONFLICT, "you already have this pack".into()));
    }
    if !rate_ok(&state, &format!("order:{}", user.id)) {
        return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, "too many tries, wait a few minutes".into()));
    }

    if monthly(&req.tier) {
        return crate::subs::start(&state, &phone, &user.name, &req.exam, &req.tier, price * 100, crate::meta::attribution(&headers, req.utm.as_deref(), req.ads_ok)).await;
    }
    let t = now();
    let body = json!({
        "amount": price * 100,
        "currency": "INR",
        "receipt": format!("pq-{}-{t}", user.id),
        "notes": { "exam": req.exam, "tier": req.tier },
        "payment": {
            "capture": "automatic",
            "capture_options": { "automatic_expiry_period": 12, "manual_expiry_period": 7200, "refund_speed": "normal" }
        }
    });
    let order = razorpay(&state, state.http.post(format!("{}/orders", state.cfg.razorpay_api)).json(&body)).await.map_err(|e| {
        tracing::error!("razorpay order failed: {e}");
        ApiError(StatusCode::BAD_GATEWAY, "the payment service did not respond".into())
    })?;
    let order_id = order["id"].as_str().ok_or_else(|| ApiError::internal("order without id"))?;
    sqlx::query("INSERT INTO orders (id, phone, exam, tier, amount, status, created_at, attribution) VALUES ($1, $2, $3, $4, $5, 'created', $6, $7)")
        .bind(order_id)
        .bind(&phone)
        .bind(&req.exam)
        .bind(&req.tier)
        .bind(price * 100)
        .bind(t)
        .bind(crate::meta::attribution(&headers, req.utm.as_deref(), req.ads_ok))
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?;
    Ok(Json(json!({
        "order_id": order_id,
        "key": state.cfg.razorpay_key_id,
        "amount": price * 100,
        "currency": "INR",
        "name": user.name,
        "phone": phone,
    })))
}

/// Marks a stored order paid and adds its pass, once, whichever of the callback
/// and the webhook gets here first.
async fn grant(state: &AppState, order_id: &str, payment_id: &str, amount: i64) -> ApiResult<bool> {
    let mut tx = state.db.begin().await.map_err(ApiError::internal)?;
    let row: Option<(String, String, String, i64, String, Option<Value>)> =
        sqlx::query_as("SELECT phone, exam, tier, amount, status, attribution FROM orders WHERE id = $1 FOR UPDATE")
            .bind(order_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(ApiError::internal)?;
    let Some((phone, exam, tier, due, status, attribution)) = row else { return Ok(false) };
    if amount != due || payment_id.is_empty() {
        tracing::error!("order {order_id}: paid {amount}, expected {due}");
        return Ok(false);
    }
    if status != "created" {
        return Ok(true); // already handled (paid, or since refunded)
    }
    let t = now();
    sqlx::query("UPDATE orders SET status = 'paid', payment_id = $1, paid_at = $2 WHERE id = $3")
        .bind(payment_id)
        .bind(t)
        .bind(order_id)
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
    // An order made before a pack was withdrawn is still honoured for its own exam.
    for (i, e) in exams_of(&tier, &exam).unwrap_or_else(|| vec![exam.as_str()]).into_iter().enumerate() {
        sqlx::query(
            "INSERT INTO passes (phone, exam, tier, payment_id, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (payment_id) DO NOTHING",
        )
        .bind(&phone)
        .bind(e)
        .bind(&tier)
        .bind(format!("{payment_id}:{i}"))
        .bind(t)
        .bind(t + state.cfg.pass_days * 86400)
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
    }
    tx.commit().await.map_err(ApiError::internal)?;
    tracing::info!("order {order_id} paid: {tier} for {exam}");
    crate::meta::purchase(state, order_id, &phone, &exam, &tier, amount, attribution);
    crate::alerts::owner(state, format!("Payment of ₹{} for {exam} {tier} from {phone}", amount / 100));
    Ok(true)
}

#[derive(Deserialize)]
pub struct VerifyReq {
    #[serde(default)]
    order_id: String,
    /// Set instead of order_id for a monthly pack.
    #[serde(default)]
    subscription_id: String,
    payment_id: String,
    signature: String,
}

/// Called by the page when Razorpay reports success. `paid: false` means the
/// payment is real but not captured yet; the webhook finishes the job.
pub async fn verify(State(state): State<AppState>, headers: HeaderMap, Json(req): Json<VerifyReq>) -> ApiResult<Json<Value>> {
    let user = auth::current_user(&state, &headers).await.ok_or_else(ApiError::unauthorized)?;
    if state.cfg.razorpay_key_secret.is_empty() {
        return Err(ApiError(StatusCode::SERVICE_UNAVAILABLE, "payments not configured yet".into()));
    }
    let safe = |s: &str| !s.is_empty() && s.len() <= 64 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_');
    if safe(&req.payment_id) && safe(&req.subscription_id) {
        let mine: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM subscriptions WHERE id = $1 AND phone = $2)")
            .bind(&req.subscription_id)
            .bind(user.phone.as_deref().unwrap_or(""))
            .fetch_one(&state.db)
            .await
            .map_err(ApiError::internal)?;
        if !mine {
            return Err(ApiError::not_found());
        }
        // Subscriptions sign the payment id first, orders the order id first.
        if !hmac_ok(&state.cfg.razorpay_key_secret, format!("{}|{}", req.payment_id, req.subscription_id).as_bytes(), &req.signature) {
            tracing::warn!("subscription {}: bad payment signature", req.subscription_id);
            return Err(ApiError::forbidden("bad signature"));
        }
        let paid = crate::subs::confirm(&state, &req.subscription_id, &req.payment_id).await?;
        return Ok(Json(json!({ "paid": paid, "phone": user.phone })));
    }
    if !safe(&req.payment_id) || !safe(&req.order_id) {
        return Err(ApiError::bad("invalid payment"));
    }
    let order: Option<(String, i64, String)> = sqlx::query_as("SELECT phone, amount, status FROM orders WHERE id = $1")
        .bind(&req.order_id)
        .fetch_optional(&state.db)
        .await
        .map_err(ApiError::internal)?;
    let Some((phone, amount, status)) = order.filter(|o| Some(&o.0) == user.phone.as_ref()) else {
        return Err(ApiError::not_found());
    };
    if !hmac_ok(&state.cfg.razorpay_key_secret, format!("{}|{}", req.order_id, req.payment_id).as_bytes(), &req.signature) {
        tracing::warn!("order {}: bad payment signature", req.order_id);
        return Err(ApiError::forbidden("bad signature"));
    }
    if status == "paid" {
        return Ok(Json(json!({ "paid": true, "phone": phone })));
    }
    let url = format!("{}/payments/{}", state.cfg.razorpay_api, req.payment_id);
    let mut p = match razorpay(&state, state.http.get(&url)).await {
        Ok(p) => p,
        Err(e) => {
            tracing::warn!("payment {} lookup failed: {e}", req.payment_id);
            return Ok(Json(json!({ "paid": false })));
        }
    };
    if p["status"] == "authorized" && p["order_id"] == req.order_id.as_str() {
        let body = json!({ "amount": amount, "currency": "INR" });
        match razorpay(&state, state.http.post(format!("{url}/capture")).json(&body)).await {
            Ok(v) => p = v,
            Err(e) => tracing::warn!("payment {} capture failed: {e}", req.payment_id),
        }
    }
    let captured = p["status"] == "captured" && p["order_id"] == req.order_id.as_str() && p["currency"] == "INR";
    let paid = captured && grant(&state, &req.order_id, &req.payment_id, p["amount"].as_i64().unwrap_or(0)).await?;
    Ok(Json(json!({ "paid": paid, "phone": phone })))
}

/// Razorpay webhook: payment.captured / order.paid grant the pass, a full
/// refund ends it. Only stored orders count; notes in the payload are ignored
/// because the buyer's browser can set them.
pub async fn webhook(State(state): State<AppState>, headers: HeaderMap, body: Bytes) -> ApiResult<Json<Value>> {
    if state.cfg.razorpay_secret.is_empty() {
        return Err(ApiError(StatusCode::SERVICE_UNAVAILABLE, "payments not configured yet".into()));
    }
    let sig = headers.get("x-razorpay-signature").and_then(|v| v.to_str().ok()).unwrap_or("");
    if !hmac_ok(&state.cfg.razorpay_secret, &body, sig) {
        return Err(ApiError::forbidden("bad signature"));
    }
    let v: Value = serde_json::from_slice(&body).map_err(|_| ApiError::bad("bad JSON"))?;
    let p = &v["payload"]["payment"]["entity"];
    let payment_id = p["id"].as_str().unwrap_or("");
    let order_id = p["order_id"].as_str().unwrap_or("");
    let amount = p["amount"].as_i64().unwrap_or(0);
    match v["event"].as_str().unwrap_or("") {
        e if e.starts_with("subscription.") => crate::subs::event(&state, &v).await,
        "payment.captured" | "order.paid" if p["status"] == "captured" && p["currency"] == "INR" => {
            let ok = grant(&state, order_id, payment_id, amount).await?;
            Ok(Json(json!({ "ok": true, "granted": ok })))
        }
        "refund.processed" if amount > 0 && p["amount_refunded"].as_i64() == Some(amount) => {
            let mut tx = state.db.begin().await.map_err(ApiError::internal)?;
            let sub: Option<Option<String>> = sqlx::query_scalar("UPDATE orders SET status = 'refunded' WHERE id = $1 OR payment_id = $2 RETURNING subscription_id")
                .bind(order_id)
                .bind(payment_id)
                .fetch_optional(&mut *tx)
                .await
                .map_err(ApiError::internal)?;
            let sub = sub.flatten();
            sqlx::query("UPDATE passes SET expires_at = LEAST(expires_at, $1) WHERE split_part(payment_id, ':', 1) = $2")
                .bind(now())
                .bind(sub.as_deref().unwrap_or(payment_id))
                .execute(&mut *tx)
                .await
                .map_err(ApiError::internal)?;
            tx.commit().await.map_err(ApiError::internal)?;
            // Money given back means no more monthly charges. On failure Razorpay sends the refund message again.
            if let Some(id) = sub {
                crate::subs::stop(&state, &id).await?;
            }
            Ok(Json(json!({ "ok": true, "refunded": true })))
        }
        _ => Ok(Json(json!({ "ok": true, "ignored": true }))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mains_is_its_own_product() {
        for t in ["crash", "fast2", "pass", "probable", "complete", "tre-ctet", "tre-stet"] {
            assert!(!unlocks(t, "mains"), "{t} must not open Mains");
        }
        for w in ["mock", "sample", "pyq", "practice", "probable"] {
            assert!(!unlocks("mains", w), "mains must not open {w}");
            assert!(unlocks("prelims-mains", w));
            assert!(unlocks("complete", w));
        }
        assert!(unlocks("mains", "mains") && unlocks("prelims-mains", "mains"));
    }

    #[test]
    fn mains_is_sold_for_mppsc_only() {
        assert_eq!(exams_of("mains", "mppsc"), Some(vec!["mppsc"]));
        for e in ["ras", "bpsc-cce", "ctet"] {
            assert_eq!(exams_of("mains", e), None);
            assert_eq!(exams_of("prelims-mains", e), None);
        }
        assert_eq!((price_of("mains"), price_of("prelims-mains")), (Some(999), Some(1299)));
    }

    #[test]
    fn mppsc_sells_the_crash_pack_only() {
        assert_eq!(exams_of("crash", "mppsc"), Some(vec!["mppsc"]));
        for e in ["bpsc-tre", "ras"] {
            assert_eq!(exams_of("crash", e), None);
        }
        for t in ["fast2", "pass", "probable", "complete"] {
            assert_eq!(exams_of(t, "mppsc"), None, "{t} is no longer sold for MPPSC");
            assert!(exams_of(t, "bpsc-cce").is_some());
        }
        for w in ["mock", "topic", "sample", "pyq", "practice", "probable", "trend"] {
            assert!(unlocks("crash", w));
        }
        // The bundle must cost less than its two halves.
        assert!(price_of("prelims-mains") < Some(price_of("crash").unwrap() + price_of("mains").unwrap()));
        assert!(covers("prelims-mains", "crash") && covers("complete", "crash") && !covers("crash", "mains"));
    }

    #[test]
    fn only_mppsc_packs_are_monthly() {
        for (t, _) in PACKS {
            assert_eq!(monthly(t), exams_of(t, "mppsc").is_some(), "{t}");
        }
    }

    #[test]
    fn uptet_sells_its_two_packs_only() {
        for (t, _) in PACKS {
            assert_eq!(exams_of(t, "uptet").is_some(), t.starts_with("uptet-"), "{t}");
            if t.starts_with("uptet-") {
                assert!(exams_of(t, "ctet").is_none() && !monthly(t) && plan_weeks(t) > 0);
            }
        }
        assert_eq!((price_of("uptet-mock"), price_of("uptet-full")), (Some(799), Some(1399)));
        for w in ["mock", "topic", "pyq"] {
            assert!(unlocks("uptet-mock", w) && unlocks("uptet-full", w), "{w}");
        }
        for w in ["probable", "practice", "sample", "trend"] {
            assert!(!unlocks("uptet-mock", w) && unlocks("uptet-full", w), "{w}");
        }
        assert!(covers("uptet-full", "uptet-mock") && !covers("uptet-mock", "uptet-full"));
    }

    #[test]
    fn webhook_signature() {
        let body = br#"{"event":"payment.captured"}"#;
        let mut mac = Hmac::<Sha256>::new_from_slice(b"whsec").unwrap();
        mac.update(body);
        let sig = hex::encode(mac.finalize().into_bytes());
        assert!(hmac_ok("whsec", body, &sig));
        assert!(!hmac_ok("other", body, &sig) && !hmac_ok("whsec", b"{}", &sig) && !hmac_ok("whsec", body, "") && !hmac_ok("whsec", body, "zz"));
    }

    #[test]
    fn trend_report_is_in_the_999_and_1499_packs() {
        for t in ["pass", "complete", "tre-ctet", "tre-stet", "prelims-mains"] {
            assert!(unlocks(t, "trend"), "{t} must open the trend report");
        }
        for t in ["fast2", "probable", "mains"] {
            assert!(!unlocks(t, "trend"), "{t} must not open the trend report");
        }
    }

    #[test]
    fn owning_prelims_does_not_block_buying_mains() {
        assert!(!covers("complete", "mains") && !covers("complete", "prelims-mains"));
        assert!(!covers("mains", "complete"));
        assert!(covers("prelims-mains", "mains") && covers("prelims-mains", "complete"));
        assert!(covers("complete", "fast2") && covers("pass", "fast2"));
    }
}
