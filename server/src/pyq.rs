//! Previous-year papers: the original booklet (PDF) with the commission's own
//! answer key. Built by pipeline/build_pyq.py into content/pyq_papers.
//! The list is public; files and answers need a pack.

use axum::{
    body::Body,
    extract::{Path, Query, Request, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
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

fn index(state: &AppState, exam: &str) -> Vec<Value> {
    std::fs::read_to_string(state.cfg.pyq_dir.join("index.json"))
        .ok()
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .and_then(|v| v[exam].as_array().cloned())
        .unwrap_or_default()
}

/// Id, title and whether it is solved, for the study plan and the public list.
pub fn list(state: &AppState, exam: &str) -> Vec<Value> {
    index(state, exam)
        .into_iter()
        .map(|mut p| {
            if let Some(o) = p.as_object_mut() {
                o.remove("answers");
            }
            p
        })
        .collect()
}

pub async fn list_route(State(state): State<AppState>, headers: HeaderMap, Path(exam): Path<String>) -> ApiResult<Json<Value>> {
    if !content::valid_exam(&exam) {
        return Err(ApiError::not_found());
    }
    let open = can_open(&state, &headers, &exam, "pyq").await.is_ok();
    Ok(Json(json!({ "locked": !open, "papers": list(&state, &exam) })))
}

#[derive(serde::Deserialize)]
pub struct LinkQ {
    e: Option<i64>,
    s: Option<String>,
}

fn sign(state: &AppState, exam: &str, id: &str, which: &str, e: i64) -> Hmac<Sha256> {
    let mut mac = Hmac::<Sha256>::new_from_slice(&state.link_key[..]).expect("any key length works");
    mac.update(format!("{exam}|{id}|{which}|{e}").as_bytes());
    mac
}

/// A link to one file that works for five minutes without the session cookie.
pub async fn link(State(state): State<AppState>, headers: HeaderMap, Path((exam, id, which)): Path<(String, String, String)>) -> ApiResult<Json<Value>> {
    find(&state, &headers, &exam, &id).await?;
    let e = crate::now() + 300;
    let s = hex::encode(sign(&state, &exam, &id, &which, e).finalize().into_bytes());
    Ok(Json(json!({ "path": format!("/api/pyq/{exam}/{id}/{which}?e={e}&s={s}") })))
}

async fn find(state: &AppState, headers: &HeaderMap, exam: &str, id: &str) -> ApiResult<Value> {
    if !content::valid_exam(exam) {
        return Err(ApiError::not_found());
    }
    can_open(state, headers, exam, "pyq").await?;
    index(state, exam).into_iter().find(|p| p["id"] == id).ok_or_else(ApiError::not_found)
}

pub async fn get(State(state): State<AppState>, headers: HeaderMap, Path((exam, id)): Path<(String, String)>) -> ApiResult<Response> {
    let p = find(&state, &headers, &exam, &id).await?;
    Ok(([(header::CACHE_CONTROL, "private, no-store")], Json(p)).into_response())
}

/// `paper.pdf` or `key.pdf`. The id comes from index.json, so it can't name another file.
pub async fn file(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((exam, id, which)): Path<(String, String, String)>,
    Query(q): Query<LinkQ>,
    req: Request,
) -> ApiResult<Response> {
    let signed = match (q.e, q.s.as_deref().and_then(|s| hex::decode(s).ok())) {
        (Some(e), Some(s)) if e > crate::now() && content::valid_exam(&exam) => sign(&state, &exam, &id, &which, e).verify_slice(&s).is_ok(),
        _ => false,
    };
    let p = if signed {
        index(&state, &exam).into_iter().find(|p| p["id"] == id.as_str()).ok_or_else(ApiError::not_found)?
    } else {
        find(&state, &headers, &exam, &id).await?
    };
    let name = match which.as_str() {
        "paper.pdf" => format!("{id}.pdf"),
        "key.pdf" if p["key_pdf"] == true => format!("{id}-key.pdf"),
        _ => return Err(ApiError::not_found()),
    };
    let path = state.cfg.pyq_dir.join(&exam).join(&name);
    let res = ServeFile::new(path).try_call(req).await.map_err(ApiError::internal)?;
    if res.status() == StatusCode::NOT_FOUND {
        return Err(ApiError::not_found());
    }
    let mut res = res.map(Body::new);
    res.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("private, no-store"));
    if let Ok(v) = HeaderValue::from_str(&format!("inline; filename=\"{exam}-{name}\"")) {
        res.headers_mut().insert(header::CONTENT_DISPOSITION, v);
    }
    Ok(res)
}
