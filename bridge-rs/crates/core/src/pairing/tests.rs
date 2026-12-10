// Ported from the Go bridge's pairing and install token tests, against a stand-in backend.

use std::sync::{
    Arc, Mutex,
    atomic::{AtomicUsize, Ordering},
};

use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::{get, post},
};
use serde_json::Value;
use tokio::net::TcpListener;

use super::*;

/// The stand-in backend: codes are code1, code2, ...; `claim(n, polls)` claims code n after that
/// many polls of it.
#[derive(Clone, Default)]
struct Backend {
    requests: Arc<AtomicUsize>,
    polls: Arc<Mutex<Vec<usize>>>,
    expires_in_ms: i64,
    claim_code: usize,
    claim_after: usize,
    token: Option<&'static str>,
}

async fn serve(b: Backend) -> String {
    let app = Router::new()
        .route(
            "/api/pairing/request",
            post(|State(b): State<Backend>| async move {
                let n = b.requests.fetch_add(1, Ordering::SeqCst) + 1;
                b.polls.lock().unwrap().push(0);
                let expires = Utc::now() + chrono::Duration::milliseconds(b.expires_in_ms);
                (
                    StatusCode::CREATED,
                    Json(json!({ "code": format!("code{n}"), "expiresAt": expires })),
                )
            }),
        )
        .route(
            "/api/pairing/{code}/token",
            get(
                |State(b): State<Backend>, Path(code): Path<String>| async move {
                    let n: usize = code.trim_start_matches("code").parse().unwrap();
                    let polls = {
                        let mut p = b.polls.lock().unwrap();
                        p[n - 1] += 1;
                        p[n - 1]
                    };
                    if n == b.claim_code && polls > b.claim_after {
                        Json(json!({ "status": "claimed", "token": b.token }))
                    } else {
                        Json(json!({ "status": "pending" }))
                    }
                },
            ),
        )
        .route(
            "/api/bridge-install-tokens/exchange",
            post(|Json(body): Json<Value>| async move {
                match body["token"].as_str() {
                    Some("good") => (StatusCode::CREATED, Json(json!({ "token": "board-token" }))),
                    Some("broken") => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({}))),
                    _ => (StatusCode::NOT_FOUND, Json(json!({ "error": "unknown" }))),
                }
            }),
        )
        .with_state(b);
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    url
}

#[derive(Default)]
struct Ui(Mutex<Vec<String>>);

impl PairingUi for Ui {
    fn code(&self, code: &str) {
        self.0.lock().unwrap().push(format!("code {code}"));
    }
    fn waiting(&self, _: Duration) {}
    fn done_waiting(&self) {}
    fn expired(&self, code: &str) {
        self.0.lock().unwrap().push(format!("expired {code}"));
    }
}

#[tokio::test]
async fn a_claimed_code_gives_its_token() {
    let base = serve(Backend {
        expires_in_ms: 60_000,
        claim_code: 1,
        claim_after: 1,
        token: Some("tok"),
        ..Backend::default()
    })
    .await;
    let ui = Ui::default();
    assert_eq!(pair(&reqwest::Client::new(), &base, &ui).await, "tok");
    assert_eq!(*ui.0.lock().unwrap(), ["code code1"]);
}

#[tokio::test]
async fn a_code_claimed_at_its_deadline_still_counts() {
    // Expires in 1 s, before the first 2 s poll: only the check at the deadline sees the claim
    let base = serve(Backend {
        expires_in_ms: 1000,
        claim_code: 1,
        claim_after: 0,
        token: Some("late"),
        ..Backend::default()
    })
    .await;
    assert_eq!(
        pair(&reqwest::Client::new(), &base, &Ui::default()).await,
        "late"
    );
}

#[tokio::test]
async fn an_expired_code_is_replaced() {
    let b = Backend {
        expires_in_ms: 1000,
        claim_code: 2,
        claim_after: 0,
        token: Some("second"),
        ..Backend::default()
    };
    let base = serve(b.clone()).await;
    let ui = Ui::default();
    assert_eq!(pair(&reqwest::Client::new(), &base, &ui).await, "second");
    assert_eq!(
        *ui.0.lock().unwrap(),
        ["code code1", "expired code1", "code code2"]
    );
}

#[tokio::test]
async fn a_claim_without_a_token_is_an_error() {
    let base = serve(Backend {
        expires_in_ms: 60_000,
        claim_code: 1,
        claim_after: 0,
        token: None,
        ..Backend::default()
    })
    .await;
    let err = pair_once(&reqwest::Client::new(), &base, &Ui::default())
        .await
        .unwrap_err();
    assert_eq!(
        err,
        Failure::Code {
            code: "code1".into(),
            err: "pairing claimed without a token".into()
        }
    );
}

#[tokio::test]
async fn a_failed_code_request_is_an_error_without_a_code() {
    let failure = pair_once(
        &reqwest::Client::new(),
        "http://127.0.0.1:9",
        &Ui::default(),
    )
    .await
    .unwrap_err();
    assert!(
        matches!(&failure, Failure::Request(err) if err.starts_with("pairing request")),
        "{failure:?}"
    );
}

#[tokio::test]
async fn the_install_token_is_swapped_or_refused() {
    let base = serve(Backend::default()).await;
    let http = reqwest::Client::new();
    assert_eq!(
        exchange_install_token(&http, &base, "good").await,
        Ok("board-token".into())
    );
    assert_eq!(
        exchange_install_token(&http, &base, "used").await,
        Err(ExchangeError::Refused)
    );
    assert!(
        matches!(exchange_install_token(&http, &base, "broken").await, Err(ExchangeError::Failed(e)) if e.contains("500"))
    );
}
