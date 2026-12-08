//! Chapter-wise PYQ trend report: one PDF per exam, built by pipeline/trend_pdf.py
//! into content/trends/<exam>.pdf. Sold inside the 3-month and Complete packs
//! (checkout::unlocks(.., "trend")).

use axum::{
    body::Body,
    extract::{Path, Query, Request, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::Response,
    Json,
};
use hmac::{Hmac, Mac};
use serde_json::{json, Value};
use sha2::Sha256;
use tower_http::services::ServeFile;

use crate::{
    api::{can_open, ApiError, ApiResult},
    content, AppState,
};

fn path_of(state: &AppState, exam: &str) -> std::path::PathBuf {
    state.cfg.trend_dir.join(format!("{exam}.pdf"))
}

/// Whether the report exists and whether this visitor may open it. Public.
pub async fn status(State(state): State<AppState>, headers: HeaderMap, Path(exam): Path<String>) -> ApiResult<Json<Value>> {
    if !content::valid_exam(&exam) {
        return Err(ApiError::not_found());
    }
    let open = can_open(&state, &headers, &exam, "trend").await.is_ok();
    Ok(Json(json!({ "available": path_of(&state, &exam).is_file(), "locked": !open })))
}

fn sign(state: &AppState, exam: &str, e: i64) -> Hmac<Sha256> {
    let mut mac = Hmac::<Sha256>::new_from_slice(&state.link_key[..]).expect("any key length works");
    mac.update(format!("trend|{exam}|{e}").as_bytes());
    mac
}

/// A link that works for five minutes without the session cookie (the app's
/// system browser and download manager don't carry it).
pub async fn link(State(state): State<AppState>, headers: HeaderMap, Path(exam): Path<String>) -> ApiResult<Json<Value>> {
    if !content::valid_exam(&exam) {
        return Err(ApiError::not_found());
    }
    can_open(&state, &headers, &exam, "trend").await?;
    let e = crate::now() + 300;
    let s = hex::encode(sign(&state, &exam, e).finalize().into_bytes());
    Ok(Json(json!({ "path": format!("/api/trend/{exam}/file?e={e}&s={s}") })))
}

#[derive(serde::Deserialize)]
pub struct LinkQ {
    e: Option<i64>,
    s: Option<String>,
}

pub async fn file(State(state): State<AppState>, headers: HeaderMap, Path(exam): Path<String>, Query(q): Query<LinkQ>, req: Request) -> ApiResult<Response> {
    if !content::valid_exam(&exam) {
        return Err(ApiError::not_found());
    }
    let signed = match (q.e, q.s.as_deref().and_then(|s| hex::decode(s).ok())) {
        (Some(e), Some(s)) if e > crate::now() => sign(&state, &exam, e).verify_slice(&s).is_ok(),
        _ => false,
    };
    if !signed {
        can_open(&state, &headers, &exam, "trend").await?;
    }
    let res = ServeFile::new(path_of(&state, &exam)).try_call(req).await.map_err(ApiError::internal)?;
    if res.status() == StatusCode::NOT_FOUND {
        return Err(ApiError::not_found());
    }
    let mut res = res.map(Body::new);
    res.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("private, no-store"));
    if let Ok(v) = HeaderValue::from_str(&format!("inline; filename=\"{exam}-chapter-trends.pdf\"")) {
        res.headers_mut().insert(header::CONTENT_DISPOSITION, v);
    }
    Ok(res)
}
