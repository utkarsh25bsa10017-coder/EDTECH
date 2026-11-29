//! Study plan: 8 weeks (2-month pack) or 12 weeks (3-month pack, Complete bundle,
//! two-exam bundles). Built from what the buyer's pack really opens: topic rounds
//! of ten questions, mocks, sample papers, past papers and the most-probable set.

use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{
    api::{topic_rows, ApiError, ApiResult, FREE_PER_TOPIC},
    auth, checkout, content, now, pyq, AppState,
};

const ROUND: i64 = 10;

/// Plan length for these packs: the longest one wins. None = no pack with a plan.
fn weeks_for(tiers: &[String], admin: bool) -> Option<usize> {
    if admin || tiers.iter().any(|t| checkout::plan_weeks(t) == 12) {
        Some(12)
    } else if tiers.iter().any(|t| checkout::plan_weeks(t) == 8) {
        Some(8)
    } else {
        None
    }
}

fn task(kind: &str, key: String, extra: Value) -> Value {
    let mut v = json!({ "kind": kind, "key": key });
    if let (Some(o), Some(e)) = (v.as_object_mut(), extra.as_object()) {
        for (k, x) in e {
            o.insert(k.clone(), x.clone());
        }
    }
    v
}

/// Weeks × 7 days of tasks. Day 7 of each week is a paper day. The last week (two
/// for the 12-week plan) is revision and full papers only.
fn build(weeks: usize, topics: &[(Value, Value, i64)], full_practice: bool, papers: &[Value]) -> Vec<Vec<Vec<Value>>> {
    let revision = if weeks >= 12 { 2 } else { 1 };
    let study_days = (weeks - revision) * 6;

    // Rounds of ten within each subject, in the order topic practice lists its
    // questions (by topic), so small topics share a round. A tail of one to three
    // questions joins the round before it.
    let mut by_subject: Vec<(String, Vec<Value>)> = Vec::new();
    let mut i = 0;
    while i < topics.len() {
        let subject = &topics[i].0;
        let s = subject["en"].as_str().unwrap_or("").to_string();
        let mut owner: Vec<&Value> = Vec::new(); // topic of each question
        while i < topics.len() && topics[i].0["en"] == subject["en"] {
            let n = if full_practice { topics[i].2 } else { topics[i].2.min(FREE_PER_TOPIC) };
            owner.extend(std::iter::repeat_n(&topics[i].1, n as usize));
            i += 1;
        }
        let n = owner.len() as i64;
        let mut list = Vec::new();
        let mut from = 0;
        while from < n {
            let to = if n - from <= ROUND + 3 { n } else { from + ROUND };
            let mut names: Vec<&Value> = Vec::new();
            for t in &owner[from as usize..to as usize] {
                if names.last() != Some(t) {
                    names.push(t);
                }
            }
            list.push(task("topic", format!("t:{s}|{from}"), json!({ "subject": subject, "topics": names, "offset": from, "questions": to - from })));
            from = to;
        }
        by_subject.push((s, list));
    }
    let total: usize = by_subject.iter().map(|(_, l)| l.len()).sum();
    let mut rounds: Vec<Value> = Vec::with_capacity(total);
    let mut taken: Vec<usize> = vec![0; by_subject.len()];
    for _ in 0..total {
        // The subject that is furthest behind its share goes next.
        let next = (0..by_subject.len())
            .filter(|&i| taken[i] < by_subject[i].1.len())
            .min_by(|&a, &b| {
                let f = |i: usize| (taken[i] as f64 + 0.5) / by_subject[i].1.len() as f64;
                f(a).total_cmp(&f(b))
            });
        if let Some(i) = next {
            rounds.push(by_subject[i].1[taken[i]].clone());
            taken[i] += 1;
        }
    }

    let mut out: Vec<Vec<Vec<Value>>> = vec![vec![Vec::new(); 7]; weeks];
    for (i, r) in rounds.into_iter().enumerate() {
        let day = i * study_days / total.max(1);
        out[day / 6][day % 6].push(r);
    }
    // Fewer rounds than days: the empty days are for revising what the week covered.
    for w in 0..weeks - revision {
        for d in 0..6 {
            if out[w][d].is_empty() {
                out[w][d].push(task("revise", format!("r:{w}:{d}"), json!({})));
            }
        }
    }
    // Papers: one on day 7 of every study week, the rest on alternate revision days.
    let mut slots: Vec<(usize, usize)> = (0..weeks - revision).map(|w| (w, 6)).collect();
    for w in weeks - revision..weeks {
        slots.extend([0, 2, 4, 6].map(|d| (w, d)));
    }
    let n = papers.len();
    for (i, p) in papers.iter().enumerate() {
        let (w, d) = if n <= slots.len() { slots[(i + 1) * slots.len() / n - 1] } else { slots[i % slots.len()] };
        out[w][d].push(p.clone());
    }
    for w in 0..weeks {
        for d in 0..7 {
            if out[w][d].is_empty() {
                out[w][d].push(task(if d == 6 { "review" } else { "revise" }, format!("r:{w}:{d}"), json!({})));
            }
        }
    }
    out
}

/// GET: the plan plus the student's start date and ticks.
pub async fn get(State(state): State<AppState>, headers: HeaderMap, Path(exam): Path<String>) -> ApiResult<Response> {
    if !content::valid_exam(&exam) {
        return Err(ApiError::not_found());
    }
    let user = auth::current_user(&state, &headers).await.ok_or_else(ApiError::unauthorized)?;
    let tiers = tiers_for(&state, user.phone.as_deref(), &exam).await?;
    let admin = user.is_admin();
    let weeks = weeks_for(&tiers, admin).ok_or_else(|| ApiError(StatusCode::PAYMENT_REQUIRED, "this pack has no study plan".into()))?;
    let opens = |what: &str| admin || tiers.iter().any(|t| checkout::unlocks(t, what));

    let topics: Vec<(Value, Value, i64)> = topic_rows(&state, &exam).await?;
    let mut tests: Vec<Value> = Vec::new();
    let mut past: Vec<Value> = Vec::new();
    let mut last: Vec<Value> = Vec::new();
    for p in content::list_papers(&state, &exam) {
        let kind = p["kind"].as_str().unwrap_or("");
        let free = p["free"] == true;
        if !free && !opens(kind) {
            continue;
        }
        let t = task("paper", format!("p:{}", p["id"].as_str().unwrap_or("")), json!({ "id": p["id"], "title": p["title"], "free": free, "questions": p["questions"], "minutes": p["duration_minutes"] }));
        if kind == "probable" {
            last.push(t);
        } else if free {
            tests.insert(0, t);
        } else {
            tests.push(t);
        }
    }
    if opens("pyq") {
        for p in pyq::list(&state, &exam) {
            past.push(task("pyq", format!("y:{}", p["id"].as_str().unwrap_or("")), json!({ "id": p["id"], "title": p["title"], "solved": p["solved"] })));
        }
    }
    // Free set first, then mocks and past papers in turn, most-probable set at the end.
    let mut papers: Vec<Value> = Vec::new();
    let (mut a, mut b) = (tests.into_iter(), past.into_iter());
    loop {
        match (a.next(), b.next()) {
            (None, None) => break,
            (x, y) => papers.extend(x.into_iter().chain(y)),
        }
    }
    papers.extend(last);

    let plan = build(weeks, &topics, opens("practice"), &papers);
    let saved: Option<(Option<String>, Value)> = sqlx::query_as("SELECT start_date, done FROM plans WHERE user_id = $1 AND exam = $2")
        .bind(user.id)
        .bind(&exam)
        .fetch_optional(&state.db)
        .await
        .map_err(ApiError::internal)?;
    let (start, done) = saved.unwrap_or((None, json!([])));
    let body = json!({ "exam": exam, "weeks": weeks, "start": start, "done": done, "plan": plan });
    Ok(([(header::CACHE_CONTROL, "private, no-store")], Json(body)).into_response())
}

async fn tiers_for(state: &AppState, phone: Option<&str>, exam: &str) -> ApiResult<Vec<String>> {
    sqlx::query_scalar("SELECT DISTINCT tier FROM passes WHERE phone = $1 AND exam = $2 AND expires_at > $3")
        .bind(phone.unwrap_or(""))
        .bind(exam)
        .bind(now())
        .fetch_all(&state.db)
        .await
        .map_err(ApiError::internal)
}

#[derive(Deserialize)]
pub struct SaveReq {
    start: Option<String>,
    done: Vec<String>,
}

fn valid_date(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10 && b.iter().enumerate().all(|(i, c)| if i == 4 || i == 7 { *c == b'-' } else { c.is_ascii_digit() })
}

pub async fn save(State(state): State<AppState>, headers: HeaderMap, Path(exam): Path<String>, Json(req): Json<SaveReq>) -> ApiResult<Json<Value>> {
    let user = auth::current_user(&state, &headers).await.ok_or_else(ApiError::unauthorized)?;
    if !content::valid_exam(&exam) || req.done.len() > 2000 || req.done.iter().any(|k| k.len() > 300) || req.start.as_deref().is_some_and(|s| !valid_date(s)) {
        return Err(ApiError::bad("invalid plan"));
    }
    let tiers = tiers_for(&state, user.phone.as_deref(), &exam).await?;
    if weeks_for(&tiers, user.is_admin()).is_none() {
        return Err(ApiError(StatusCode::PAYMENT_REQUIRED, "this pack has no study plan".into()));
    }
    sqlx::query(
        "INSERT INTO plans (user_id, exam, start_date, done, updated_at) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_id, exam) DO UPDATE SET start_date = EXCLUDED.start_date, done = EXCLUDED.done, updated_at = EXCLUDED.updated_at",
    )
    .bind(user.id)
    .bind(&exam)
    .bind(&req.start)
    .bind(json!(req.done))
    .bind(now())
    .execute(&state.db)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(json!({ "ok": true })))
}
