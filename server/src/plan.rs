//! Study plan: 8 weeks (2-month pack) or 12 weeks (3-month pack, Complete bundle,
//! two-exam bundles). MPPSC has its own: from the day the student starts to the day
//! before Prelims (`crash`). Built from what the buyer's pack really opens: topic rounds
//! of ten questions, mocks, sample papers, past papers and the most-probable set.

use axum::{
    extract::{Path, Query, State},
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
    if admin {
        return Some(12);
    }
    tiers.iter().map(|t| checkout::plan_weeks(t)).max().filter(|w| *w > 0)
}

/// Exams with a plan that ends on the exam day: the day, the longest plan in days, the length once the exam is over.
/// MPPSC: advertisement 15/2026 of 24 December 2026. UPTET: advertisement 10/2026 of 24 November 2026 (26 and 27 February).
fn dated(exam: &str) -> Option<(&'static str, i64, i64)> {
    match exam {
        "mppsc" => Some(("2027-02-07", 49, 42)),
        "uptet" => Some(("2027-02-26", 66, 63)),
        _ => None,
    }
}

/// UPTET only: the paper, stream and second language the student takes, so the plan leaves out the rest.
#[derive(Deserialize, Default)]
pub struct Take {
    /// "1", "2m" (Paper II, maths and science), "2s" (Paper II, social studies); anything else = both papers.
    paper: Option<String>,
    /// "sa", "ur", or English.
    lang: Option<String>,
}

impl Take {
    fn subject(&self, en: &str) -> bool {
        let paper = self.paper.as_deref().unwrap_or("");
        let lang = match self.lang.as_deref() {
            Some("sa") => "Sanskrit",
            Some("ur") => "Urdu",
            _ => "English",
        };
        if let Some(l) = en.strip_prefix("Language II: ") {
            return l == lang;
        }
        match paper {
            "1" => !en.starts_with("Paper II:"),
            "2m" => !en.starts_with("Paper I:") && en != "Paper II: Social Studies",
            "2s" => !en.starts_with("Paper I:") && !matches!(en, "Paper II: Mathematics" | "Paper II: Science"),
            _ => true,
        }
    }

    /// Paper ids start with p1- or p2-; sectional tests carry the subject after that.
    fn takes(&self, id: &str) -> bool {
        let paper = self.paper.as_deref().unwrap_or("");
        if ["-sanskrit-", "-urdu-", "-english-"].iter().any(|l| id.contains(l)) {
            let want = match self.lang.as_deref() {
                Some("sa") => "-sanskrit-",
                Some("ur") => "-urdu-",
                _ => "-english-",
            };
            if !id.contains(want) {
                return false;
            }
        }
        match paper {
            "1" => !id.starts_with("p2-"),
            "2m" => !id.starts_with("p1-") && !id.contains("-sst-"),
            "2s" => !id.starts_with("p1-") && !id.contains("-maths-") && !id.contains("-sci-"),
            _ => true,
        }
    }
}

/// Days since 1970-01-01 for "YYYY-MM-DD" (proleptic Gregorian).
fn day_number(s: &str) -> Option<i64> {
    let mut it = s.split('-').map(|x| x.parse::<i64>().ok());
    let (y, m, d) = (it.next()??, it.next()??, it.next()??);
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) || !(1970..=2200).contains(&y) {
        return None;
    }
    let y = if m <= 2 { y - 1 } else { y };
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    Some(y * 365 + y / 4 - y / 100 + y / 400 + doy - 719_468)
}

/// One paper of the MPPSC plan: what to drop first when days are short, and how far into the plan it belongs.
struct Slot {
    priority: u8,
    at: f64,
    task: Value,
}

/// Where a paper goes in the MPPSC plan. None = extra practice, not part of the plan.
fn crash_slot(p: &Value) -> Option<(u8, f64)> {
    let i = (p["order"].as_f64().unwrap_or(1.0) - 1.0).clamp(0.0, 9.0) / 10.0;
    if p["free"] == true {
        return Some((0, 0.0));
    }
    match (p["group"].as_str().unwrap_or(""), p["kind"].as_str().unwrap_or("")) {
        ("topic", _) => Some((1, 0.01 + i * 0.5)),
        // UPTET has July 2026 as papers of its own, and five most-probable sets per paper.
        (_, "pyq") => Some((1, 0.3)),
        ("sets", _) => Some((0, 0.6 + i * 0.95)),
        // UPTET: full mocks in both papers from the first week, the most-probable sets last.
        ("p1" | "p2", _) => Some((0, 0.08 + (p["order"].as_f64().unwrap_or(1.0) - 1.0).clamp(0.0, 19.0) / 20.0 * 0.95)),
        ("mock", _) => Some((0, 0.1 + i * 0.9)),
        ("csat", _) => Some((if i < 0.35 { 1 } else { 3 }, 0.14 + i * 0.85)),
        ("special", _) => Some((2, 0.55 + i * 0.2)),
        (_, "probable") => Some((2, 0.93)),
        _ => None,
    }
}

/// The MPPSC plan: at most one paper and two topic rounds a day, unit tests early, full
/// tests throughout, only papers and revision in the last week, nothing timed on the last day.
fn crash(days: usize, rounds: Vec<Vec<Value>>, mut papers: Vec<Slot>) -> Vec<Vec<Vec<Value>>> {
    let mut out: Vec<Vec<Value>> = vec![Vec::new(); days.max(1)];
    let days = out.len();
    let paper_days = (days - 1).max(1);
    papers.sort_by(|a, b| a.priority.cmp(&b.priority).then(a.at.total_cmp(&b.at)));
    papers.truncate(paper_days);
    papers.sort_by(|a, b| a.at.total_cmp(&b.at));
    let n = papers.len();
    for (i, p) in papers.into_iter().enumerate() {
        out[i * paper_days / n].push(p.task);
    }
    // Two rounds a day, shared between subjects by size and spread over each subject's topics.
    let study = days - (days / 3).min(7);
    let total: usize = rounds.iter().map(Vec::len).sum();
    let budget = (study * 2).min(total);
    let mut picked: Vec<(f64, Value)> = Vec::new();
    for list in &rounds {
        let k = (list.len() * budget).div_ceil(total.max(1)).min(list.len());
        for j in 0..k {
            picked.push(((j as f64 + 0.5) / k as f64, list[j * list.len() / k].clone()));
        }
    }
    picked.sort_by(|a, b| a.0.total_cmp(&b.0));
    picked.truncate(budget); // rounding up gave each subject at least one
    let n = picked.len();
    for (i, (_, r)) in picked.into_iter().enumerate() {
        out[i * study / n].push(r);
    }
    for (d, tasks) in out.iter_mut().enumerate() {
        if d % 7 == 6 {
            tasks.push(task("review", format!("r:{}:6", d / 7), json!({})));
        } else if tasks.is_empty() || d >= study {
            tasks.push(task("revise", format!("r:{}:{}", d / 7, d % 7), json!({})));
        }
    }
    out.chunks(7).map(<[_]>::to_vec).collect()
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

/// Topic rounds per subject, in order.
fn subject_rounds(topics: &[(Value, Value, i64)], full_practice: bool) -> Vec<Vec<Value>> {
    // Rounds of ten within each subject, in the order topic practice lists its
    // questions (by topic), so small topics share a round. A tail of one to three
    // questions joins the round before it.
    let mut by_subject: Vec<Vec<Value>> = Vec::new();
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
        by_subject.push(list);
    }
    by_subject
}

/// Weeks × 7 days of tasks. Day 7 of each week is a paper day. The last week (two
/// for the 12-week plan) is revision and full papers only.
fn build(weeks: usize, topics: &[(Value, Value, i64)], full_practice: bool, papers: &[Value]) -> Vec<Vec<Vec<Value>>> {
    let revision = if weeks >= 12 { 2 } else { 1 };
    let study_days = (weeks - revision) * 6;

    let by_subject = subject_rounds(topics, full_practice);
    let total: usize = by_subject.iter().map(Vec::len).sum();
    let mut rounds: Vec<Value> = Vec::with_capacity(total);
    let mut taken: Vec<usize> = vec![0; by_subject.len()];
    for _ in 0..total {
        // The subject that is furthest behind its share goes next.
        let next = (0..by_subject.len())
            .filter(|&i| taken[i] < by_subject[i].len())
            .min_by(|&a, &b| {
                let f = |i: usize| (taken[i] as f64 + 0.5) / by_subject[i].len() as f64;
                f(a).total_cmp(&f(b))
            });
        if let Some(i) = next {
            rounds.push(by_subject[i][taken[i]].clone());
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
pub async fn get(State(state): State<AppState>, headers: HeaderMap, Path(exam): Path<String>, Query(take): Query<Take>) -> ApiResult<Response> {
    if !content::valid_exam(&exam) {
        return Err(ApiError::not_found());
    }
    let user = auth::current_user(&state, &headers).await.ok_or_else(ApiError::unauthorized)?;
    let tiers = tiers_for(&state, user.phone.as_deref(), &exam).await?;
    let admin = user.is_admin();
    let weeks = weeks_for(&tiers, admin).ok_or_else(|| ApiError(StatusCode::PAYMENT_REQUIRED, "this pack has no study plan".into()))?;
    let opens = |what: &str| admin || tiers.iter().any(|t| checkout::unlocks(t, what));

    let saved: Option<(Option<String>, Value)> = sqlx::query_as("SELECT start_date, done FROM plans WHERE user_id = $1 AND exam = $2")
        .bind(user.id)
        .bind(&exam)
        .fetch_optional(&state.db)
        .await
        .map_err(ApiError::internal)?;
    let (start, done) = saved.unwrap_or((None, json!([])));

    let mut topics: Vec<(Value, Value, i64)> = topic_rows(&state, &exam).await?;
    let uptet = exam == "uptet";
    if uptet {
        topics.retain(|t| take.subject(t.0["en"].as_str().unwrap_or("")));
    }
    let mut tests: Vec<Value> = Vec::new();
    let mut past: Vec<Value> = Vec::new();
    let mut last: Vec<Value> = Vec::new();
    let mut slots: Vec<Slot> = Vec::new(); // exams with a dated plan only
    for p in content::list_papers(&state, &exam) {
        let kind = p["kind"].as_str().unwrap_or("");
        let free = p["free"] == true;
        if (!free && !opens(kind)) || (uptet && !take.takes(p["id"].as_str().unwrap_or(""))) {
            continue;
        }
        let t = task("paper", format!("p:{}", p["id"].as_str().unwrap_or("")), json!({ "id": p["id"], "title": p["title"], "free": free, "questions": p["questions"], "minutes": p["duration_minutes"] }));
        if let Some((priority, at)) = crash_slot(&p) {
            slots.push(Slot { priority, at, task: t.clone() });
        }
        if kind == "probable" {
            last.push(t);
        } else if free {
            tests.insert(0, t);
        } else {
            tests.push(t);
        }
    }
    if opens("pyq") {
        for (i, p) in pyq::list(&state, &exam).into_iter().filter(|p| p.get("play").is_none()).enumerate() {
            past.push(task("pyq", format!("y:{}", p["id"].as_str().unwrap_or("")), json!({ "id": p["id"], "title": p["title"], "solved": p["solved"] })));
            slots.push(Slot { priority: 4, at: (0.3 + i as f64 * 0.06).min(0.9), task: past[i].clone() });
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

    let (plan, exam_day) = if let Some((exam_day, longest, after)) = dated(&exam) {
        let from = start.as_deref().and_then(day_number).unwrap_or((now() + 19_800) / 86_400); // today in India
        let left = day_number(exam_day).unwrap_or(0) - from;
        let ahead = left > 0;
        let days = if ahead { left.min(longest) } else { after };
        (crash(days as usize, subject_rounds(&topics, opens("practice")), slots), ahead.then_some(exam_day))
    } else {
        (build(weeks, &topics, opens("practice"), &papers), None)
    };
    let body = json!({ "exam": exam, "weeks": plan.len(), "exam_day": exam_day, "start": start, "done": done, "plan": plan });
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_pack_with_a_plan_opens_it() {
        let w = |t: &[&str]| weeks_for(&t.iter().map(|x| x.to_string()).collect::<Vec<_>>(), false);
        assert_eq!(w(&["crash"]), Some(checkout::CRASH_WEEKS));
        assert_eq!((w(&["fast2"]), w(&["fast2", "pass"]), w(&["mains", "crash"])), (Some(8), Some(12), Some(checkout::CRASH_WEEKS)));
        assert_eq!((w(&[]), w(&["mains"]), w(&["probable"])), (None, None, None));
    }

    #[test]
    fn counts_days() {
        assert_eq!(day_number("1970-01-01"), Some(0));
        assert_eq!(day_number("2000-03-01"), Some(11_017));
        assert_eq!(day_number("2027-02-07").unwrap() - day_number("2026-12-29").unwrap(), 40);
        assert_eq!(day_number("2027-13-01"), None);
        assert_eq!(day_number("abc"), None);
    }

    #[test]
    fn uptet_plan_leaves_out_what_the_student_does_not_take() {
        let t = |p: &str, l: &str| Take { paper: Some(p.into()), lang: Some(l.into()) };
        let one = t("1", "sa");
        assert!(one.takes("p1-mock-01") && !one.takes("p2-mock-01") && one.takes("free-01"));
        assert!(one.subject("Language II: Sanskrit") && !one.subject("Language II: English") && one.subject("Hindi"));
        assert!(one.subject("Paper I: Environmental Studies") && !one.subject("Paper II: Science"));
        let sst = t("2s", "");
        assert!(sst.takes("p2-sst-01") && !sst.takes("p2-sci-01") && !sst.takes("p2-urdu-01") && sst.takes("p2-english-01"));
        assert!(sst.subject("Paper II: Social Studies") && !sst.subject("Paper II: Science") && sst.subject("Language II: English"));
        let all = Take::default();
        assert!(all.takes("p1-mock-01") && all.takes("p2-sst-01") && all.subject("Paper II: Mathematics"));
    }

    fn inputs() -> (Vec<Vec<Value>>, Vec<Slot>) {
        let rounds = (0..8).map(|s| (0..30 + s).map(|i| task("topic", format!("t:{s}|{i}"), json!({}))).collect()).collect();
        let mut slots = Vec::new();
        for (group, n) in [("mock", 10), ("csat", 10), ("topic", 10), ("special", 2), ("extra", 13)] {
            for i in 1..=n {
                let p = json!({ "group": group, "kind": "mock", "order": i, "free": false });
                if let Some((priority, at)) = crash_slot(&p) {
                    slots.push(Slot { priority, at, task: task("paper", format!("p:{group}-{i}"), json!({})) });
                }
            }
        }
        (rounds, slots)
    }

    #[test]
    fn crash_plan_fits_any_number_of_days() {
        for days in 1..=49 {
            let (r, s) = inputs();
            let plan: Vec<Vec<Value>> = crash(days, r, s).into_iter().flatten().collect();
            assert_eq!(plan.len(), days);
            let count = |d: &[Value], k: &str| d.iter().filter(|t| t["kind"] == k).count();
            for (i, d) in plan.iter().enumerate() {
                assert!(!d.is_empty() && count(d, "paper") <= 1 && count(d, "topic") <= 4, "day {i} of {days}: {d:?}");
            }
            let mut keys: Vec<&str> = plan.iter().flatten().map(|t| t["key"].as_str().unwrap()).collect();
            let n = keys.len();
            keys.sort();
            keys.dedup();
            assert_eq!(keys.len(), n, "a task twice in {days} days");
            if days > 1 {
                assert_eq!(count(&plan[days - 1], "paper"), 0, "no timed paper the day before the exam");
            }
            if days >= 40 {
                let has = |g: &str| plan.iter().flatten().filter(|t| t["key"].as_str().unwrap().starts_with(g)).count();
                assert_eq!((has("p:mock"), has("p:topic"), has("p:special"), has("p:extra")), (10, 10, 2, 0));
            }
        }
    }
}
