//! "Continue with Google": authorization-code flow with PKCE, done by the server.
//! The state, verifier and return path live in a short HttpOnly cookie, so a
//! callback that this browser didn't start is refused. New Google accounts have
//! no phone number yet; /account/ asks for one (packs are linked to it).

use axum::{
    extract::{Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Redirect, Response},
    Json,
};
use rand::RngCore;
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::{
    api::{ApiError, ApiResult},
    auth, now, AppState,
};

fn rand_hex() -> String {
    let mut b = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut b);
    hex::encode(b)
}

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
fn b64url(data: &[u8]) -> String {
    let mut out = String::new();
    for c in data.chunks(3) {
        let n = (u32::from(c[0]) << 16) | (u32::from(*c.get(1).unwrap_or(&0)) << 8) | u32::from(*c.get(2).unwrap_or(&0));
        for i in 0..=c.len() {
            out.push(B64[(n >> (18 - 6 * i)) as usize & 63] as char);
        }
    }
    out
}
fn unb64url(s: &str) -> Option<Vec<u8>> {
    let (mut out, mut acc, mut bits) = (Vec::new(), 0u32, 0);
    for c in s.trim_end_matches('=').bytes() {
        acc = (acc << 6) | B64.iter().position(|b| *b == c)? as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    Some(out)
}
fn enc(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// A path on this site: no scheme, host, backslash or control characters.
pub fn safe_next(n: Option<&str>) -> String {
    n.filter(|n| n.starts_with('/') && !n.starts_with("//") && n.len() <= 300 && !n.contains('\\') && n.bytes().all(|b| (0x21..0x7f).contains(&b) && b != b';' && b != b'"'))
        .unwrap_or("/account/")
        .to_string()
}

#[derive(Deserialize)]
pub struct StartQ {
    next: Option<String>,
}

fn cookie(state: &AppState, v: &str, age: i64) -> String {
    format!("pr_oauth={v}; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age={age}{}", if state.cfg.secure_cookies { "; Secure" } else { "" })
}

fn redirect_uri(state: &AppState) -> String {
    format!("{}/api/auth/google/callback", state.cfg.site_url)
}

pub async fn start(State(state): State<AppState>, Query(q): Query<StartQ>) -> Response {
    if state.cfg.google_id.is_empty() || state.cfg.google_secret.is_empty() {
        return Redirect::to("/account/?google=unavailable").into_response();
    }
    let (st, verifier) = (rand_hex(), rand_hex());
    let url = format!(
        "{}?response_type=code&client_id={}&redirect_uri={}&scope={}&state={st}&code_challenge={}&code_challenge_method=S256&prompt=select_account",
        state.cfg.google_auth_url,
        enc(&state.cfg.google_id),
        enc(&redirect_uri(&state)),
        enc("openid email profile"),
        b64url(&Sha256::digest(verifier.as_bytes())),
    );
    let c = cookie(&state, &format!("{st}.{verifier}.{}", b64url(safe_next(q.next.as_deref()).as_bytes())), 600);
    ([(header::SET_COOKIE, c), (header::CACHE_CONTROL, "no-store".into())], Redirect::to(&url)).into_response()
}

#[derive(Deserialize)]
pub struct CallbackQ {
    code: Option<String>,
    state: Option<String>,
}

pub async fn callback(State(state): State<AppState>, headers: HeaderMap, Query(q): Query<CallbackQ>) -> Response {
    match finish(&state, &headers, q).await {
        Ok((token, next)) => {
            let mut res = Redirect::to(&next).into_response();
            for c in [auth::session_cookie(&token, state.cfg.secure_cookies), cookie(&state, "", 0)] {
                if let Ok(v) = c.parse() {
                    res.headers_mut().append(header::SET_COOKIE, v);
                }
            }
            res
        }
        Err(e) => {
            tracing::warn!("google sign-in failed: {e}");
            ([(header::SET_COOKIE, cookie(&state, "", 0))], Redirect::to("/account/?google=failed")).into_response()
        }
    }
}

async fn finish(state: &AppState, headers: &HeaderMap, q: CallbackQ) -> Result<(String, String), String> {
    let raw = headers.get("cookie").and_then(|v| v.to_str().ok()).unwrap_or("");
    let c = raw.split(';').find_map(|c| c.trim().strip_prefix("pr_oauth=")).ok_or("no state cookie")?;
    let parts: Vec<&str> = c.split('.').collect();
    let [st, verifier, next] = parts[..] else { return Err("bad state cookie".into()) };
    if st.len() != 64 || q.state.as_deref() != Some(st) {
        return Err("state mismatch".into());
    }
    let next = safe_next(unb64url(next).and_then(|b| String::from_utf8(b).ok()).as_deref());
    let code = q.code.filter(|c| !c.is_empty()).ok_or("cancelled")?;
    let form = format!(
        "grant_type=authorization_code&code={}&client_id={}&client_secret={}&redirect_uri={}&code_verifier={verifier}",
        enc(&code),
        enc(&state.cfg.google_id),
        enc(&state.cfg.google_secret),
        enc(&redirect_uri(state)),
    );
    let res = state
        .http
        .post(&state.cfg.google_token_url)
        .header("content-type", "application/x-www-form-urlencoded")
        .timeout(std::time::Duration::from_secs(20))
        .body(form)
        .send()
        .await
        .map_err(|e| e.without_url().to_string())?;
    if !res.status().is_success() {
        return Err(format!("token endpoint: HTTP {}", res.status().as_u16()));
    }
    let v: Value = res.json().await.map_err(|_| "token endpoint: bad JSON")?;
    // The id_token comes straight from Google over TLS, so its claims can be used
    // after checking who it was issued by and for (OpenID Connect Core 3.1.3.7).
    let claims: Value = v["id_token"]
        .as_str()
        .and_then(|t| t.split('.').nth(1))
        .and_then(unb64url)
        .and_then(|b| serde_json::from_slice(&b).ok())
        .ok_or("no id_token")?;
    let iss = claims["iss"].as_str().unwrap_or("");
    if claims["aud"] != state.cfg.google_id.as_str() || !matches!(iss, "https://accounts.google.com" | "accounts.google.com") || claims["exp"].as_i64().unwrap_or(0) < now() {
        return Err("id_token is not for this site".into());
    }
    if claims["email_verified"] != true {
        return Err("email not verified".into());
    }
    let sub = claims["sub"].as_str().filter(|s| !s.is_empty() && s.len() <= 255).ok_or("no subject")?;
    let email = claims["email"].as_str().unwrap_or("").chars().take(200).collect::<String>();
    let name: String = claims["name"].as_str().filter(|n| !n.trim().is_empty()).unwrap_or("Student").trim().chars().take(80).collect();
    // '!' is not a password hash, so these accounts can't sign in with a password.
    // Accounts are matched by Google's subject id only, never by email.
    // The owner's address becomes an admin here, and only here: Google has just proved it is theirs.
    let admin = state.cfg.admin_google_emails.contains(&email.to_lowercase());
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO users (name, password_hash, role, created_at, google_sub, email) VALUES ($1, '!', CASE WHEN $5 THEN 'admin' ELSE 'student' END, $2, $3, $4)
         ON CONFLICT (google_sub) DO UPDATE SET email = EXCLUDED.email, role = CASE WHEN $5 THEN 'admin' ELSE users.role END RETURNING id",
    )
    .bind(&name)
    .bind(now())
    .bind(sub)
    .bind(&email)
    .bind(admin)
    .fetch_one(&state.db)
    .await
    .map_err(|e| e.to_string())?;
    // No phone step here: a number is asked for only when buying, because packs follow it.
    let token = auth::new_session(&state.db, id).await.map_err(|e| e.to_string())?;
    Ok((token, next))
}

#[derive(Deserialize)]
pub struct PhoneReq {
    phone: String,
}

/// First mobile number for an account that has none (Google or email sign-up).
/// It can't be changed here, and a number another account uses is refused.
pub async fn set_phone(State(state): State<AppState>, headers: HeaderMap, Json(req): Json<PhoneReq>) -> ApiResult<Json<Value>> {
    let user = auth::current_user(&state, &headers).await.ok_or_else(ApiError::unauthorized)?;
    let phone = auth::normalize_phone(&req.phone).ok_or_else(|| ApiError::bad("enter a valid 10-digit mobile number"))?;
    if user.phone.is_some() {
        return Err(ApiError::bad("this account already has a number"));
    }
    if !state.limits.allow(&format!("phone:{}", user.id), 10, 3600) {
        return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, "too many tries, wait a while".into()));
    }
    // Packs follow the number, so a number that already holds packs or an account is never handed over.
    let taken: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users WHERE phone = $1) OR EXISTS (SELECT 1 FROM passes WHERE phone = $1)")
        .bind(&phone)
        .fetch_one(&state.db)
        .await
        .map_err(ApiError::internal)?;
    let conflict = || ApiError(StatusCode::CONFLICT, "this number already has an account; sign in with it instead".into());
    if taken {
        return Err(conflict());
    }
    let done = sqlx::query("UPDATE users SET phone = $1 WHERE id = $2 AND phone IS NULL").bind(&phone).bind(user.id).execute(&state.db).await;
    match done {
        Ok(r) if r.rows_affected() == 1 => Ok(Json(json!({ "ok": true }))),
        Err(sqlx::Error::Database(e)) if e.is_unique_violation() => Err(conflict()),
        Ok(_) => Err(ApiError::bad("this account already has a number")),
        Err(e) => Err(ApiError::internal(e)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn base64() {
        for s in ["", "f", "fo", "foo", "foob", "/buy/?exam=ras&tier=pass"] {
            assert_eq!(unb64url(&b64url(s.as_bytes())).unwrap(), s.as_bytes());
        }
        assert_eq!(b64url(b"\xff\xfe\xfd"), "__79");
    }
    #[test]
    fn next_stays_on_site() {
        assert_eq!(safe_next(Some("/buy/?exam=ras&tier=pass")), "/buy/?exam=ras&tier=pass");
        for bad in ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "/a\r\nSet-Cookie:x", "/a b", "", "/x;y"] {
            assert_eq!(safe_next(Some(bad)), "/account/", "{bad}");
        }
    }
}
