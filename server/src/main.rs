//! Prashnottar API server: auth, leads, attempts, paid papers, chatbot,
//! WhatsApp bot replies for n8n, admin. Contract: docs/ARCHITECTURE.md.

mod alerts;
mod api;
mod auth;
mod chatbot;
mod google;
mod limits;
mod meta;
mod checkout;
mod openrouter;
mod plan;
mod subs;
mod pyq;
mod trend;
mod claude;
mod content;
mod db;

use std::{
    collections::HashMap,
    net::SocketAddr,
    path::PathBuf,
    sync::{Arc, Mutex},
};

use axum::{
    http::{header, HeaderValue, Method},
    routing::{get, patch, post},
    Router,
};
use tower_http::{
    cors::{AllowOrigin, CorsLayer},
    services::{ServeDir, ServeFile},
};

pub struct Config {
    pub port: u16,
    pub database_url: String,
    pub web_dist: PathBuf,
    pub free_papers_dir: PathBuf,
    pub paid_papers_dir: PathBuf,
    pub bank_dir: PathBuf,
    pub pyq_dir: PathBuf,
    /// Chapter-wise trend PDFs, one per exam (TREND_DIR, default content/trends).
    pub trend_dir: PathBuf,
    pub site_url: String,
    pub admin_username: String,
    pub admin_phone: String,
    pub admin_password: String,
    pub automation_key: String,
    pub anthropic_key: String,
    pub chat_model: String,
    pub google_id: String,
    pub google_secret: String,
    /// Google accounts that are admins (ADMIN_GOOGLE_EMAILS, comma list). Google must have verified the address.
    pub admin_google_emails: Vec<String>,
    pub owner_whatsapp: String,
    pub wa_token: String,
    pub wa_phone_id: String,
    pub wa_api: String,
    pub google_auth_url: String,
    pub google_token_url: String,
    pub openrouter_key: String,
    pub openrouter_api: String,
    /// Free models in the order they are tried; "!" = only where prompts are not used for training.
    pub chat_free_models: Vec<String>,
    /// Requests a day to OpenRouter (its free tier stops at 1000).
    pub chat_daily_limit: u32,
    pub razorpay_key_id: String,
    pub razorpay_key_secret: String,
    /// Webhook secret.
    pub razorpay_secret: String,
    pub razorpay_api: String,
    pub pass_days: i64,
    pub cors_origins: Vec<String>,
    pub secure_cookies: bool,
    pub meta_app_secret: String,
    /// Conversions API. Both must be set, or nothing is sent to Meta from the server.
    pub meta_dataset_id: String,
    pub meta_capi_token: String,
    pub meta_test_code: String,
    pub wa_verify_token: String,
    pub n8n_inbound_url: String,
    /// Question statuses topic practice serves (PRACTICE_STATUSES, default "reviewed").
    /// "rejected" is never served, whatever the setting says.
    pub practice_statuses: Vec<String>,
}

fn env_or(key: &str, default: &str) -> String {
    std::env::var(key).ok().filter(|v| !v.trim().is_empty()).unwrap_or_else(|| default.to_string())
}

impl Config {
    fn from_env() -> Self {
        let root = PathBuf::from(env_or("PROJECT_ROOT", ".."));
        Config {
            port: env_or("PORT", "8787").parse().unwrap_or(8787),
            database_url: env_or("DATABASE_URL", ""),
            web_dist: PathBuf::from(env_or("WEB_DIST", &root.join("web/dist").to_string_lossy())),
            free_papers_dir: PathBuf::from(env_or("FREE_PAPERS_DIR", &root.join("web/src/data/papers").to_string_lossy())),
            paid_papers_dir: PathBuf::from(env_or("PAID_PAPERS_DIR", &root.join("content/papers").to_string_lossy())),
            pyq_dir: PathBuf::from(env_or("PYQ_DIR", &root.join("content/pyq_papers").to_string_lossy())),
            trend_dir: PathBuf::from(env_or("TREND_DIR", &root.join("content/trends").to_string_lossy())),
            bank_dir: PathBuf::from(env_or("BANK_DIR", &root.join("content/bank").to_string_lossy())),
            site_url: env_or("PUBLIC_SITE_URL", "http://localhost:8787").trim_end_matches('/').to_string(),
            admin_username: env_or("ADMIN_USERNAME", "admin"),
            admin_phone: env_or("ADMIN_PHONE", ""),
            admin_password: env_or("ADMIN_PASSWORD", ""),
            automation_key: env_or("AUTOMATION_KEY", ""),
            anthropic_key: env_or("ANTHROPIC_API_KEY", ""),
            google_id: env_or("GOOGLE_CLIENT_ID", ""),
            google_secret: env_or("GOOGLE_CLIENT_SECRET", ""),
            admin_google_emails: env_or("ADMIN_GOOGLE_EMAILS", "").split(',').map(|s| s.trim().to_lowercase()).filter(|s| s.contains('@')).collect(),
            owner_whatsapp: env_or("OWNER_WHATSAPP", ""),
            wa_token: env_or("WHATSAPP_TOKEN", ""),
            wa_phone_id: env_or("WHATSAPP_PHONE_NUMBER_ID", ""),
            wa_api: env_or("WHATSAPP_API_BASE", "https://graph.facebook.com/v23.0").trim_end_matches('/').to_string(),
            google_auth_url: env_or("GOOGLE_AUTH_URL", "https://accounts.google.com/o/oauth2/v2/auth"),
            google_token_url: env_or("GOOGLE_TOKEN_URL", "https://oauth2.googleapis.com/token"),
            openrouter_key: env_or("OPENROUTER_API_KEY", ""),
            openrouter_api: env_or("OPENROUTER_API_BASE", "https://openrouter.ai/api/v1").trim_end_matches('/').to_string(),
            chat_free_models: env_or(
                "CHAT_FREE_MODELS",
                "google/gemma-4-31b-it:free!,google/gemma-4-26b-a4b-it:free!,nvidia/nemotron-3.5-super-vl:free,nvidia/nemotron-3-ultra-550b-a55b:free",
            )
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect(),
            chat_daily_limit: env_or("CHAT_DAILY_LIMIT", "900").parse().unwrap_or(900),
            chat_model: env_or("CHAT_MODEL", "claude-opus-5-5"),
            razorpay_key_id: env_or("RAZORPAY_KEY_ID", ""),
            razorpay_key_secret: env_or("RAZORPAY_KEY_SECRET", ""),
            razorpay_secret: env_or("RAZORPAY_WEBHOOK_SECRET", ""),
            razorpay_api: env_or("RAZORPAY_API_BASE", "https://api.razorpay.com/v1").trim_end_matches('/').to_string(),
            pass_days: env_or("PASS_DAYS", "365").parse().unwrap_or(365),
            cors_origins: env_or("CORS_ORIGINS", "")
                .split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect(),
            secure_cookies: env_or("SECURE_COOKIES", "false") == "true",
            meta_app_secret: env_or("META_APP_SECRET", ""),
            meta_dataset_id: env_or("META_DATASET_ID", ""),
            meta_capi_token: env_or("META_CAPI_TOKEN", ""),
            meta_test_code: env_or("META_TEST_EVENT_CODE", ""),
            wa_verify_token: env_or("WHATSAPP_VERIFY_TOKEN", ""),
            n8n_inbound_url: env_or("N8N_INBOUND_URL", "http://n8n:5678/webhook/wa-inbound"),
            practice_statuses: practice_statuses(&env_or("PRACTICE_STATUSES", "reviewed")),
        }
    }
}

fn practice_statuses(raw: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for s in raw.split(',').map(|s| s.trim().to_lowercase()) {
        if matches!(s.as_str(), "reviewed" | "draft") && !out.contains(&s) {
            out.push(s);
        }
    }
    if out.is_empty() {
        out.push("reviewed".into());
    }
    out
}

#[derive(Clone)]
pub struct AppState {
    pub db: sqlx::PgPool,
    pub cfg: Arc<Config>,
    pub http: reqwest::Client,
    /// ip -> (window start, count) for the public chatbot
    pub rate: Arc<Mutex<HashMap<String, (i64, u32)>>>,
    pub chat: Arc<chatbot::ChatState>,
    pub limits: Arc<limits::Limits>,
    /// Compared against when a sign-in names an unknown number.
    pub dummy_hash: Arc<str>,
    /// Signs five-minute file links; new on every start.
    pub link_key: Arc<[u8; 32]>,
    /// question id -> bank file it lives in
    pub qfiles: Arc<Mutex<HashMap<String, PathBuf>>>,
    /// Held while a bank file is read, edited and written back, so two status
    /// changes to questions in the same file can't overwrite each other.
    pub bank_write: Arc<Mutex<()>>,
}

pub fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .init();

    let cfg = Config::from_env();
    if cfg.database_url.is_empty() {
        tracing::error!("DATABASE_URL is not set (Supabase session pooler connection string)");
        std::process::exit(1);
    }
    let pool = match db::connect(&cfg.database_url).await {
        Ok(p) => p,
        Err(e) => {
            tracing::error!("can't use the database: {e}");
            std::process::exit(1);
        }
    };
    tracing::info!("database ready");
    tracing::info!("topic practice serves statuses: {}", cfg.practice_statuses.join(", "));

    match auth::login_phone(&cfg.admin_phone) {
        Some(phone) if !cfg.admin_password.is_empty() => {
            if let Err(e) = auth::ensure_admin(&pool, &cfg.admin_username, &phone, &cfg.admin_password).await {
                tracing::error!("can't create the admin account: {e}");
                std::process::exit(1);
            }
        }
        _ => tracing::warn!("ADMIN_PHONE (10 digits) / ADMIN_PASSWORD not set: no admin account will be created"),
    }
    if cfg.anthropic_key.is_empty() && cfg.openrouter_key.is_empty() {
        tracing::warn!("OPENROUTER_API_KEY / ANTHROPIC_API_KEY not set: the chatbot will answer with a fallback message");
    }

    let state = AppState {
        db: pool,
        cfg: Arc::new(cfg),
        http: reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(120))
            .build()
            .expect("http client"),
        rate: Arc::new(Mutex::new(HashMap::new())),
        chat: Arc::default(),
        limits: Arc::default(),
        dummy_hash: auth::hash_password("not a real password").into(),
        link_key: Arc::new(rand::random()),
        qfiles: Arc::new(Mutex::new(HashMap::new())),
        bank_write: Arc::new(Mutex::new(())),
    };

    match content::import_bank(&state).await {
        Ok(n) => tracing::info!("question bank: {n} questions loaded"),
        Err(e) => tracing::warn!("question bank not loaded: {e}"),
    }

    let api = Router::new()
        .route("/auth/login", post(api::login))
        .route("/auth/register", post(api::register))
        .route("/auth/google/start", get(google::start))
        .route("/auth/google/callback", get(google::callback))
        .route("/auth/phone", post(google::set_phone))
        .route("/auth/email", post(api::set_email))
        .route("/auth/logout", post(api::logout))
        .route("/auth/me", get(api::me))
        .route("/leads", post(api::create_lead))
        .route("/attempts", post(api::create_attempt))
        .route("/chat", post(chatbot::chat))
        .route("/papers/{exam}", get(api::list_papers))
        .route("/papers/{exam}/{id}", get(api::get_paper))
        .route("/practice/{exam}/topics", get(api::practice_topics))
        .route("/practice/{exam}/questions", get(api::practice_questions))
        .route("/pyq/{exam}", get(pyq::list_route))
        .route("/pyq/{exam}/{id}", get(pyq::get))
        .route("/pyq/{exam}/{id}/{file}", get(pyq::file))
        .route("/pyq/{exam}/{id}/{file}/link", get(pyq::link))
        .route("/trend/{exam}", get(trend::status))
        .route("/trend/{exam}/link", get(trend::link))
        .route("/trend/{exam}/file", get(trend::file))
        .route("/plan/{exam}", get(plan::get).post(plan::save))
        .route("/me/attempts", get(api::my_attempts))
        .route("/whatsapp/webhook", get(api::wa_verify).post(api::wa_webhook))
        .route("/bot/whatsapp", post(api::bot_whatsapp))
        .route("/automation/followups", get(api::due_followups))
        .route("/automation/followups/{lead_id}", post(api::mark_followup))
        .route("/exams/status", get(chatbot::status))
        .route("/automation/exam-updates", post(chatbot::ingest))
        .route("/admin/exam-info", get(chatbot::admin_list).post(chatbot::admin_note))
        .route("/admin/exam-info/facts/{exam}", post(chatbot::admin_fact))
        .route("/admin/exam-info/updates/{id}", post(chatbot::admin_hide))
        .route("/admin/stats", get(api::admin_stats))
        .route("/admin/leads", get(api::admin_leads))
        .route("/admin/questions", get(api::admin_questions))
        .route("/admin/questions/{id}", patch(api::admin_update_question))
        .route("/admin/attempts", get(api::admin_attempts))
        .route("/admin/reload", post(api::admin_reload))
        .route("/payments/razorpay", post(checkout::webhook))
        // The address the owner registered in Razorpay; same handler, same signature check.
        .route("/webhooks/razorpay", post(checkout::webhook))
        .route("/checkout/order", post(checkout::create_order))
        .route("/checkout/verify", post(checkout::verify))
        .route("/checkout/cancel", post(subs::cancel))
        .route("/health", get(|| async { "ok" }))
        // Unknown API addresses answer in JSON, not with the website's 404 page.
        .fallback(|| async { api::ApiError::not_found() })
        .layer(axum::extract::DefaultBodyLimit::max(256 * 1024))
        .layer(axum::middleware::from_fn_with_state(state.clone(), limits::guard));

    let mut origins: Vec<HeaderValue> = ["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"]
        .iter()
        .map(|o| HeaderValue::from_static(o))
        .collect();
    for o in &state.cfg.cors_origins {
        if let Ok(v) = HeaderValue::from_str(o) {
            origins.push(v);
        }
    }
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_methods([Method::GET, Method::POST, Method::PATCH, Method::OPTIONS])
        .allow_headers([header::CONTENT_TYPE, header::AUTHORIZATION])
        .allow_credentials(true);

    let dist = state.cfg.web_dist.clone();
    let static_files = ServeDir::new(&dist)
        .append_index_html_on_directories(true)
        .not_found_service(ServeFile::new(dist.join("404.html")));

    let port = state.cfg.port;
    // Old sessions are of no use to anyone but a thief.
    let db = state.db.clone();
    tokio::spawn(async move {
        loop {
            if let Err(e) = sqlx::query("DELETE FROM sessions WHERE expires_at < $1").bind(now()).execute(&db).await {
                tracing::warn!("session clean-up failed: {e}");
            }
            tokio::time::sleep(std::time::Duration::from_secs(6 * 3600)).await;
        }
    });
    let app = Router::new()
        .nest("/api", api.with_state(state))
        .fallback_service(static_files)
        .layer(axum::middleware::map_response(security_headers))
        .layer(cors);

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!("listening on {addr}");
    let listener = tokio::net::TcpListener::bind(addr).await.expect("bind");
    axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>())
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .expect("server");
}

/// Same policy as web/vercel.json (the production site is served by Vercel).
const CSP: &str = "default-src 'self'; script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://cdn.razorpay.com https://connect.facebook.net; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.razorpay.com https://www.facebook.com; font-src 'self' data:; connect-src 'self' https://*.razorpay.com https://www.facebook.com https://connect.facebook.net; frame-src https://*.razorpay.com; object-src 'none'; base-uri 'self'; form-action 'self' https://*.razorpay.com; frame-ancestors 'none'";

async fn security_headers<B>(mut res: axum::http::Response<B>) -> axum::http::Response<B> {
    let h = res.headers_mut();
    for (k, v) in [
        ("x-content-type-options", "nosniff"),
        ("x-frame-options", "DENY"),
        ("referrer-policy", "strict-origin-when-cross-origin"),
        ("permissions-policy", "camera=(), microphone=(), geolocation=()"),
        ("cross-origin-opener-policy", "same-origin-allow-popups"),
        ("strict-transport-security", "max-age=31536000"),
        ("content-security-policy", CSP),
    ] {
        h.entry(k).or_insert(HeaderValue::from_static(v));
    }
    res
}
