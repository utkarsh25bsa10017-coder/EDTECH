//! Monthly packs (MPPSC): Razorpay Subscriptions with a UPI Autopay (or card) mandate.
//!
//! The student approves a mandate once and Razorpay charges the same amount every
//! month. Each successful charge moves the pack's end date to the end of the month
//! just paid for, so a failed or cancelled mandate simply runs out. Nothing here
//! trusts the browser: the amount comes from the stored row, and access opens only
//! after Razorpay's signed webhook or a signed callback confirmed with its API.

use axum::{extract::State, http::{HeaderMap, StatusCode}, Json};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{
    api::{ApiError, ApiResult},
    auth,
    checkout::{covers, razorpay},
    now, AppState,
};

/// A mandate runs for at most a year; the student signs up again after that.
const MONTHS: i64 = 12;
/// Days a pack stays open after the paid month, while the bank retries a charge.
const GRACE_DAYS: i64 = 3;

/// Razorpay's plan for this pack and price, created the first time it is needed.
async fn plan_id(state: &AppState, tier: &str, paise: i64) -> ApiResult<String> {
    let key = &state.cfg.razorpay_key_id; // test and live keys have separate plans
    let known: Option<String> = sqlx::query_scalar("SELECT plan_id FROM rzp_plans WHERE key_id = $1 AND tier = $2 AND amount = $3")
        .bind(key)
        .bind(tier)
        .bind(paise)
        .fetch_optional(&state.db)
        .await
        .map_err(ApiError::internal)?;
    if let Some(id) = known {
        return Ok(id);
    }
    let body = json!({ "period": "monthly", "interval": 1, "item": { "name": format!("MPPSC {tier}, monthly"), "amount": paise, "currency": "INR" } });
    let plan = razorpay(state, state.http.post(format!("{}/plans", state.cfg.razorpay_api)).json(&body)).await.map_err(|e| {
        tracing::error!("razorpay plan failed: {e}");
        ApiError(StatusCode::BAD_GATEWAY, "the payment service did not respond".into())
    })?;
    let id = plan["id"].as_str().ok_or_else(|| ApiError::internal("plan without id"))?.to_string();
    sqlx::query("INSERT INTO rzp_plans (key_id, tier, amount, plan_id) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING")
        .bind(key)
        .bind(tier)
        .bind(paise)
        .bind(&id)
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?;
    Ok(id)
}

/// Creates the subscription the checkout opens. Nothing is charged until the student approves it.
pub async fn start(state: &AppState, phone: &str, name: &str, exam: &str, tier: &str, paise: i64, attribution: Value) -> ApiResult<Json<Value>> {
    let t = now();
    let body = json!({
        "plan_id": plan_id(state, tier, paise).await?,
        "total_count": MONTHS,
        "quantity": 1,
        "customer_notify": true, // Razorpay sends the notice before each charge
        "expire_by": t + 86400,
        "notes": { "exam": exam, "tier": tier },
    });
    let sub = razorpay(state, state.http.post(format!("{}/subscriptions", state.cfg.razorpay_api)).json(&body)).await.map_err(|e| {
        tracing::error!("razorpay subscription failed: {e}");
        ApiError(StatusCode::BAD_GATEWAY, "the payment service did not respond".into())
    })?;
    let id = sub["id"].as_str().ok_or_else(|| ApiError::internal("subscription without id"))?;
    sqlx::query("INSERT INTO subscriptions (id, phone, exam, tier, amount, status, created_at, attribution) VALUES ($1, $2, $3, $4, $5, 'created', $6, $7)")
        .bind(id)
        .bind(phone)
        .bind(exam)
        .bind(tier)
        .bind(paise)
        .bind(t)
        .bind(attribution)
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?;
    Ok(Json(json!({ "subscription_id": id, "key": state.cfg.razorpay_key_id, "amount": paise, "currency": "INR", "name": name, "phone": phone })))
}

/// One successful monthly charge: records it once and opens the pack until the month ends.
pub async fn charged(state: &AppState, sub_id: &str, payment: &Value, current_end: Option<i64>) -> ApiResult<bool> {
    let payment_id = payment["id"].as_str().unwrap_or("");
    let paid = payment["amount"].as_i64().unwrap_or(0);
    if payment_id.is_empty() || payment["status"] != "captured" || payment["currency"] != "INR" {
        return Ok(false);
    }
    let mut tx = state.db.begin().await.map_err(ApiError::internal)?;
    let row: Option<(String, String, String, i64, String, Option<Value>)> =
        sqlx::query_as("SELECT phone, exam, tier, amount, status, attribution FROM subscriptions WHERE id = $1 FOR UPDATE")
            .bind(sub_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(ApiError::internal)?;
    let Some((phone, exam, tier, due, status, attribution)) = row else { return Ok(false) };
    if paid != due {
        tracing::error!("subscription {sub_id}: paid {paid}, expected {due}");
        return Ok(false);
    }
    let t = now();
    let order_id = payment["order_id"].as_str().filter(|s| !s.is_empty()).unwrap_or(payment_id);
    let new = sqlx::query(
        "INSERT INTO orders (id, phone, exam, tier, amount, status, payment_id, created_at, paid_at, subscription_id)
         VALUES ($1, $2, $3, $4, $5, 'paid', $6, $7, $7, $8) ON CONFLICT DO NOTHING",
    )
    .bind(order_id)
    .bind(&phone)
    .bind(&exam)
    .bind(&tier)
    .bind(paid)
    .bind(payment_id)
    .bind(t)
    .bind(sub_id)
    .execute(&mut *tx)
    .await
    .map_err(ApiError::internal)?
    .rows_affected()
        == 1;
    if !new {
        return Ok(true); // this charge was handled before (paid, or since refunded)
    }
    // Razorpay's own end of the paid month; a month from now if it has not said yet.
    let end = current_end.filter(|e| *e > t && *e < t + 45 * 86400).unwrap_or(t + 31 * 86400);
    sqlx::query(
        "INSERT INTO passes (phone, exam, tier, payment_id, created_at, expires_at) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (payment_id) DO UPDATE SET expires_at = GREATEST(passes.expires_at, EXCLUDED.expires_at)",
    )
    .bind(&phone)
    .bind(&exam)
    .bind(&tier)
    .bind(format!("{sub_id}:0"))
    .bind(t)
    .bind(end + GRACE_DAYS * 86400)
    .execute(&mut *tx)
    .await
    .map_err(ApiError::internal)?;
    sqlx::query("UPDATE subscriptions SET status = CASE WHEN status = 'cancelled' THEN status ELSE 'active' END, current_end = GREATEST(COALESCE(current_end, 0), $1) WHERE id = $2")
        .bind(end)
        .bind(sub_id)
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
    // A bigger pack replaces the smaller one: nobody pays for both.
    let others: Vec<(String, String)> =
        sqlx::query_as("SELECT id, tier FROM subscriptions WHERE phone = $1 AND exam = $2 AND id <> $3 AND status IN ('active', 'pending', 'halted')")
            .bind(&phone)
            .bind(&exam)
            .bind(sub_id)
            .fetch_all(&mut *tx)
            .await
            .map_err(ApiError::internal)?;
    tx.commit().await.map_err(ApiError::internal)?;
    tracing::info!("subscription {sub_id}: month paid, {tier} for {exam}");
    for (id, _) in others.iter().filter(|(_, o)| covers(&tier, o)) {
        if let Err(e) = stop(state, id).await {
            tracing::error!("subscription {id} replaced by {sub_id} but not cancelled: {}", e.1);
        }
    }
    if status == "created" {
        crate::meta::purchase(state, sub_id, &phone, &exam, &tier, paid, attribution);
    }
    crate::alerts::owner(state, format!("{} payment of ₹{} for {exam} {tier} from {phone}", if status == "created" { "First" } else { "Monthly" }, paid / 100));
    Ok(true)
}

/// The browser's callback after the student approved the mandate.
pub async fn confirm(state: &AppState, sub_id: &str, payment_id: &str) -> ApiResult<bool> {
    let api = &state.cfg.razorpay_api;
    let payment = match razorpay(state, state.http.get(format!("{api}/payments/{payment_id}"))).await {
        Ok(p) => p,
        Err(e) => {
            tracing::warn!("payment {payment_id} lookup failed: {e}");
            return Ok(false); // the webhook finishes the job
        }
    };
    let sub = razorpay(state, state.http.get(format!("{api}/subscriptions/{sub_id}"))).await.unwrap_or_default();
    charged(state, sub_id, &payment, sub["current_end"].as_i64()).await
}

/// `subscription.*` webhooks, signature already checked.
pub async fn event(state: &AppState, v: &Value) -> ApiResult<Json<Value>> {
    let sub = &v["payload"]["subscription"]["entity"];
    let payment = &v["payload"]["payment"]["entity"];
    let id = sub["id"].as_str().unwrap_or("");
    let name = v["event"].as_str().unwrap_or("");
    if matches!(name, "subscription.charged" | "subscription.activated") {
        let ok = charged(state, id, payment, sub["current_end"].as_i64()).await?;
        return Ok(Json(json!({ "ok": true, "granted": ok })));
    }
    let status = match name {
        "subscription.pending" => "pending",
        "subscription.halted" => "halted",
        "subscription.cancelled" => "cancelled",
        "subscription.completed" => "completed",
        "subscription.paused" => "paused",
        "subscription.resumed" => "active",
        _ => return Ok(Json(json!({ "ok": true, "ignored": true }))),
    };
    sqlx::query("UPDATE subscriptions SET status = $1 WHERE id = $2 AND status NOT IN ('created', 'cancelled', 'completed')")
        .bind(status)
        .bind(id)
        .execute(&state.db)
        .await
        .map_err(ApiError::internal)?;
    if status == "halted" {
        crate::alerts::owner(state, "Autopay stopped for a student: the bank refused the monthly payment".into());
    }
    Ok(Json(json!({ "ok": true })))
}

/// Ends the mandate at Razorpay now. The pack itself stays open for the month already paid.
pub async fn stop(state: &AppState, id: &str) -> ApiResult<()> {
    let url = format!("{}/subscriptions/{id}", state.cfg.razorpay_api);
    if let Err(e) = razorpay(state, state.http.post(format!("{url}/cancel")).json(&json!({ "cancel_at_cycle_end": false }))).await {
        // Already over at Razorpay's side is as good as cancelled.
        let sub = razorpay(state, state.http.get(&url)).await.unwrap_or_default();
        if !matches!(sub["status"].as_str(), Some("cancelled" | "completed" | "expired")) {
            tracing::error!("subscription {id} not cancelled: {e}");
            return Err(ApiError(StatusCode::BAD_GATEWAY, "the payment service did not respond".into()));
        }
    }
    sqlx::query("UPDATE subscriptions SET status = 'cancelled' WHERE id = $1").bind(id).execute(&state.db).await.map_err(ApiError::internal)?;
    Ok(())
}

#[derive(Deserialize)]
pub struct CancelReq {
    subscription_id: String,
}

/// POST /api/checkout/cancel: the student turns autopay off.
pub async fn cancel(State(state): State<AppState>, headers: HeaderMap, Json(req): Json<CancelReq>) -> ApiResult<Json<Value>> {
    let user = auth::current_user(&state, &headers).await.ok_or_else(ApiError::unauthorized)?;
    let status: Option<String> = sqlx::query_scalar("SELECT status FROM subscriptions WHERE id = $1 AND phone = $2")
        .bind(&req.subscription_id)
        .bind(user.phone.as_deref().unwrap_or(""))
        .fetch_optional(&state.db)
        .await
        .map_err(ApiError::internal)?;
    let status = status.ok_or_else(ApiError::not_found)?;
    if !matches!(status.as_str(), "cancelled" | "completed") {
        if !state.limits.allow(&format!("cancel:{}", user.id), 10, 600) {
            return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, "too many tries, wait a few minutes".into()));
        }
        stop(&state, &req.subscription_id).await?;
    }
    Ok(Json(json!({ "ok": true })))
}

/// For the account page: every mandate that has been charged and still matters.
pub async fn list(state: &AppState, phone: Option<&str>) -> Vec<Value> {
    let Some(phone) = phone else { return Vec::new() };
    let rows: Vec<(String, String, String, i64, String, Option<i64>)> = sqlx::query_as(
        "SELECT id, exam, tier, amount, status, current_end FROM subscriptions
         WHERE phone = $1 AND status <> 'created' AND (status NOT IN ('cancelled', 'completed') OR current_end > $2) ORDER BY created_at DESC",
    )
    .bind(phone)
    .bind(now())
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();
    rows.into_iter().map(|(id, exam, tier, amount, status, end)| json!({ "id": id, "exam": exam, "tier": tier, "price": amount / 100, "status": status, "current_end": end })).collect()
}
