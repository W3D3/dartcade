//! Getting the bridge's token from the backend: swap the install command's one-time token, or
//! show a pairing code until someone enters it in Dartcade.

use std::time::Duration;

use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::json;
use tokio::time::{Instant, interval, sleep, sleep_until};
use tracing::warn;

/// What the person at the bridge sees while it pairs (the binary's console).
pub trait PairingUi {
    /// A new code to enter in Dartcade.
    fn code(&self, code: &str);
    /// Every second while waiting: how long the code is still good.
    fn waiting(&self, remaining: Duration);
    /// Stopped waiting for `code` (claimed, expired, or failed).
    fn done_waiting(&self);
    /// `code` lapsed; a new one follows.
    fn expired(&self, code: &str);
}

#[derive(Debug, PartialEq)]
pub enum ExchangeError {
    /// The backend doesn't know the install token: used or expired.
    Refused,
    Failed(String),
}

/// Swaps the install command's one-time token for this bridge's own token.
pub async fn exchange_install_token(
    http: &reqwest::Client,
    base: &str,
    install_token: &str,
) -> Result<String, ExchangeError> {
    #[derive(Deserialize)]
    struct Token {
        token: String,
    }
    let res = http
        .post(format!("{base}/api/bridge-install-tokens/exchange"))
        .json(&json!({ "token": install_token }))
        .send()
        .await
        .map_err(|e| ExchangeError::Failed(format!("install token exchange: {e}")))?;
    match res.status().as_u16() {
        404 => Err(ExchangeError::Refused),
        201 => res
            .json::<Token>()
            .await
            .map(|t| t.token)
            .map_err(|e| ExchangeError::Failed(e.to_string())),
        s => Err(ExchangeError::Failed(format!(
            "install token exchange: unexpected status {s}"
        ))),
    }
}

/// Why one pairing code gave no token.
#[derive(Debug, PartialEq)]
enum Failure {
    /// No code was shown: the request for one failed.
    Request(String),
    /// The code shown lapsed or was refused.
    Code { code: String, err: String },
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Code {
    code: String,
    expires_at: DateTime<Utc>,
}

/// Shows pairing codes until one is claimed and returns its token. A code that lapses is
/// replaced; a failed request is retried after a pause.
pub async fn pair(http: &reqwest::Client, base: &str, ui: &impl PairingUi) -> String {
    loop {
        match pair_once(http, base, ui).await {
            Ok(token) => return token,
            Err(Failure::Request(err)) => {
                warn!(err, "pairing");
                sleep(Duration::from_secs(2)).await; // the backend didn't answer: don't hammer it
            }
            Err(Failure::Code { code, err }) => {
                warn!(err, "pairing");
                ui.expired(&code);
            }
        }
    }
}

/// One code: shown, then polled every 2 s until claimed or past its expiry (checked once more
/// then: a claimed code delivers its token even after it expires).
async fn pair_once(
    http: &reqwest::Client,
    base: &str,
    ui: &impl PairingUi,
) -> Result<String, Failure> {
    let res = http
        .post(format!("{base}/api/pairing/request"))
        .send()
        .await
        .map_err(|e| Failure::Request(format!("pairing request: {e}")))?;
    if res.status().as_u16() != 201 {
        return Err(Failure::Request(format!(
            "pairing request: unexpected status {}",
            res.status().as_u16()
        )));
    }
    let Code { code, expires_at } = res
        .json()
        .await
        .map_err(|e| Failure::Request(format!("pairing request: {e}")))?;
    let remaining = || (expires_at - Utc::now()).to_std().unwrap_or_default();
    let deadline = Instant::now() + remaining();
    ui.code(&code);
    ui.waiting(remaining());
    let mut tick = interval(Duration::from_secs(1));
    let mut poll = interval(Duration::from_secs(2));
    tick.tick().await;
    poll.tick().await;
    let result = loop {
        tokio::select! {
            _ = sleep_until(deadline) => break match poll_token(http, base, &code).await {
                Ok(Some(token)) => Ok(token),
                _ => Err(format!("pairing code {code} expired")),
            },
            _ = tick.tick() => ui.waiting(remaining()),
            _ = poll.tick() => match poll_token(http, base, &code).await {
                Ok(Some(token)) => break Ok(token),
                Ok(None) => {}
                Err(err) => break Err(err),
            },
        }
    };
    ui.done_waiting();
    result.map_err(|err| Failure::Code { code, err })
}

/// The code's token once claimed; None while pending or when the poll failed (retried).
async fn poll_token(
    http: &reqwest::Client,
    base: &str,
    code: &str,
) -> Result<Option<String>, String> {
    #[derive(Deserialize)]
    struct Status {
        status: String,
        token: Option<String>,
    }
    let res = match http
        .get(format!("{base}/api/pairing/{code}/token"))
        .send()
        .await
    {
        Ok(r) => r,
        Err(err) => {
            warn!(%err, "polling the pairing token failed, will retry");
            return Ok(None);
        }
    };
    match res.status().as_u16() {
        404 => Err(format!("pairing code {code} not found or expired")),
        200 => match res.json::<Status>().await {
            Ok(Status { status, token }) => match status.as_str() {
                "claimed" => token
                    .map(Some)
                    .ok_or_else(|| "pairing claimed without a token".to_owned()),
                "consumed" => {
                    Err("pairing token already consumed, a new code will be requested".into())
                }
                _ => Ok(None),
            },
            Err(err) => {
                warn!(%err, "unexpected pairing poll response, will retry");
                Ok(None)
            }
        },
        s => {
            warn!(status = s, "unexpected pairing poll response, will retry");
            Ok(None)
        }
    }
}

#[cfg(test)]
mod tests;
