use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::http::HeaderMap;
use rand::RngCore;
use sha2::{Digest, Sha256};
use sqlx::PgPool;

use crate::{now, AppState};

pub const SESSION_DAYS: i64 = 30;
/// The admin sees every student's number: a forgotten browser is signed out the next day.
const ADMIN_SESSION_DAYS: i64 = 1;

#[derive(Clone, Debug)]
pub struct User {
    pub id: i64,
    pub name: String,
    pub phone: Option<String>,
    pub role: String,
}

impl User {
    pub fn is_admin(&self) -> bool {
        self.role == "admin"
    }
}

pub fn hash_password(password: &str) -> String {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .expect("hash password")
        .to_string()
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    PasswordHash::new(hash)
        .map(|h| Argon2::default().verify_password(password.as_bytes(), &h).is_ok())
        .unwrap_or(false)
}

/// Creates the admin account, or brings it in line with the environment
/// (phone, password, role), so changing ADMIN_PHONE / ADMIN_PASSWORD and
/// restarting takes effect. The admin signs in with ADMIN_PHONE like everyone else.
pub async fn ensure_admin(db: &PgPool, username: &str, phone: &str, password: &str) -> sqlx::Result<()> {
    let mut tx = db.begin().await?;
    // Free the number if a different account holds it, so the admin can sign in with it.
    sqlx::query("UPDATE users SET phone = NULL WHERE phone = $1 AND (username IS NULL OR username <> $2)")
        .bind(phone)
        .bind(username)
        .execute(&mut *tx)
        .await?;
    let existing: Option<(i64, String)> = sqlx::query_as("SELECT id, password_hash FROM users WHERE username = $1")
        .bind(username)
        .fetch_optional(&mut *tx)
        .await?;
    match existing {
        Some((id, hash)) => {
            let hash = if verify_password(password, &hash) { hash } else { hash_password(password) };
            sqlx::query("UPDATE users SET phone = $1, password_hash = $2, role = 'admin' WHERE id = $3")
                .bind(phone)
                .bind(hash)
                .bind(id)
                .execute(&mut *tx)
                .await?;
        }
        None => {
            sqlx::query(
                "INSERT INTO users (name, username, phone, password_hash, role, created_at) VALUES ($1, $1, $2, $3, 'admin', $4)",
            )
            .bind(username)
            .bind(phone)
            .bind(hash_password(password))
            .bind(now())
            .execute(&mut *tx)
            .await?;
        }
    }
    tx.commit().await
}

/// Only a hash of the token is stored: a database leak doesn't give away live sessions.
pub fn token_key(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

pub async fn new_session(db: &PgPool, user_id: i64) -> sqlx::Result<String> {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    let token = hex::encode(bytes);
    let t = now();
    sqlx::query("INSERT INTO sessions (token, user_id, created_at, expires_at)
         SELECT $1, id, $3, $3 + 86400 * CASE WHEN role = 'admin' THEN $5::bigint ELSE $4::bigint END FROM users WHERE id = $2")
        .bind(token_key(&token))
        .bind(user_id)
        .bind(t)
        .bind(SESSION_DAYS)
        .bind(ADMIN_SESSION_DAYS)
        .execute(db)
        .await?;
    Ok(token)
}

pub fn token_from_headers(headers: &HeaderMap) -> Option<String> {
    if let Some(v) = headers.get("authorization").and_then(|v| v.to_str().ok()) {
        if let Some(t) = v.strip_prefix("Bearer ") {
            return Some(t.trim().to_string());
        }
    }
    let cookies = headers.get("cookie").and_then(|v| v.to_str().ok())?;
    cookies.split(';').find_map(|c| {
        let c = c.trim();
        c.strip_prefix("pr_session=").map(|t| t.to_string())
    })
}

pub async fn current_user(state: &AppState, headers: &HeaderMap) -> Option<User> {
    let token = token_from_headers(headers)?;
    let row: Option<(i64, String, Option<String>, String)> = sqlx::query_as(
        "SELECT u.id, u.name, u.phone, u.role FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = $1 AND s.expires_at > $2",
    )
    .bind(token_key(&token))
    .bind(now())
    .fetch_optional(&state.db)
    .await
    .map_err(|e| tracing::error!("session lookup failed: {e}"))
    .ok()
    .flatten();
    row.map(|(id, name, phone, role)| User { id, name, phone, role })
}

pub fn session_cookie(token: &str, secure: bool) -> String {
    format!(
        "pr_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={}{}",
        SESSION_DAYS * 86400,
        if secure { "; Secure" } else { "" }
    )
}

pub fn clear_cookie() -> String {
    "pr_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0".to_string()
}

/// The 10 digits a person typed to sign in (optional +91 / 91 / 0 prefix).
/// Looser than `normalize_phone`: any 10 digits, so the admin number works.
pub fn login_phone(raw: &str) -> Option<String> {
    let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
    let d = if digits.len() == 12 && digits.starts_with("91") {
        &digits[2..]
    } else if digits.len() == 11 && digits.starts_with('0') {
        &digits[1..]
    } else {
        &digits[..]
    };
    (d.len() == 10).then(|| d.to_string())
}

/// A sign-in email: trimmed and lower-cased, one '@', a dotted domain, no spaces.
pub fn normalize_email(raw: &str) -> Option<String> {
    let e = raw.trim().to_lowercase();
    let (local, domain) = e.split_once('@')?;
    let ok = !local.is_empty()
        && local.len() <= 64
        && (3..=190).contains(&domain.len())
        && !domain.contains('@')
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
        && !domain.contains("..")
        && e.chars().all(|c| c.is_ascii_graphic());
    ok.then_some(e)
}

/// Indian mobile number: 10 digits starting 6-9, optional +91 / 91 / 0 prefix.
pub fn normalize_phone(raw: &str) -> Option<String> {
    let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
    let d = if digits.len() == 12 && digits.starts_with("91") {
        &digits[2..]
    } else if digits.len() == 11 && digits.starts_with('0') {
        &digits[1..]
    } else {
        &digits[..]
    };
    if d.len() == 10 && matches!(d.as_bytes()[0], b'6'..=b'9') {
        Some(d.to_string())
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn emails() {
        assert_eq!(normalize_email("  Asha.K@Gmail.com ").as_deref(), Some("asha.k@gmail.com"));
        for bad in ["", "a", "a@b", "@gmail.com", "a@.com", "a@gmail.", "a@gm..com", "a b@gmail.com", "a@b@c.com", "9876543210"] {
            assert_eq!(normalize_email(bad), None, "{bad}");
        }
    }
}
