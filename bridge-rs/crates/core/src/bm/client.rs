//! Board Manager's client: its version and config, then its events socket and a state poll,
//! as frames for the differ.

use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

use chrono::Utc;
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use serde_json::Value;
use tokio::{
    sync::mpsc,
    time::{sleep, timeout},
};
use tokio_tungstenite::{connect_async, tungstenite::Message};
use tracing::{debug, info, warn};

use super::{Frame, FrameKind, Source};
use crate::backoff;

/// Bounds every HTTP call, so a board that stops answering can't hang a poll or a command.
const HTTP_TIMEOUT: Duration = Duration::from_secs(10);

/// What Board Manager said about itself at startup.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Info {
    pub bm_version: String,
    pub board_id: String,
    pub cameras: Cameras,
}

/// The camera setup from `/api/config`, for diagnostics.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Cameras {
    pub count: usize,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub fps: Option<f64>,
}

/// How often the client talks to Board Manager; only tests change it.
#[derive(Clone, Copy, Debug)]
pub struct Timing {
    pub poll_every: Duration,
    pub ping_every: Duration,
    pub ping_timeout: Duration,
    pub dial_timeout: Duration,
}

impl Default for Timing {
    fn default() -> Self {
        Timing {
            poll_every: Duration::from_secs(2),
            ping_every: Duration::from_secs(10),
            ping_timeout: Duration::from_secs(5),
            dial_timeout: HTTP_TIMEOUT,
        }
    }
}

pub struct Client {
    base: String,
    http: reqwest::Client,
    info: Info,
    linked: Arc<AtomicBool>,
    /// Frames read from the events socket so far; a poll that saw it change is stale.
    ws_frames: Mutex<u64>,
    started: Instant,
    pub timing: Timing,
}

impl Client {
    /// Reaches Board Manager: its version and config, so the board is known to be there and
    /// its id and version can go into every envelope.
    pub async fn connect(board_url: &str) -> Result<Client, String> {
        let http = reqwest::Client::builder()
            .timeout(HTTP_TIMEOUT)
            .build()
            .map_err(|e| e.to_string())?;
        let base = board_url.trim_end_matches('/').to_owned();
        let bm_version = parse_version(&get(&http, &format!("{base}/api/version")).await?)?;
        debug!(version = bm_version, "Board Manager version");
        let (board_id, cameras) = parse_config(&get(&http, &format!("{base}/api/config")).await?)?;
        Ok(Client {
            base,
            http,
            info: Info {
                bm_version,
                board_id,
                cameras,
            },
            linked: Arc::new(AtomicBool::new(false)),
            ws_frames: Mutex::new(0),
            started: Instant::now(),
            timing: Timing::default(),
        })
    }

    pub fn info(&self) -> &Info {
        &self.info
    }

    pub fn base_url(&self) -> &str {
        &self.base
    }

    pub fn http(&self) -> &reqwest::Client {
        &self.http
    }

    /// Whether the events socket is up, as a handle that stays valid while the client runs.
    pub fn linked(&self) -> Arc<AtomicBool> {
        self.linked.clone()
    }

    /// Runs the events socket and the state poll, sending frames on `out`, until dropped.
    pub async fn run(&self, out: &mpsc::Sender<Frame>) {
        tokio::join!(self.ws_loop(out), self.poll_loop(out));
    }

    async fn ws_loop(&self, out: &mpsc::Sender<Frame>) {
        let url = format!("{}/api/events", self.base.replacen("http", "ws", 1));
        let mut delay = backoff::RECONNECT.initial;
        let mut down_since: Option<Instant> = None;
        loop {
            let ws = match timeout(self.timing.dial_timeout, connect_async(&url)).await {
                Ok(Ok((ws, _))) => ws,
                failed => {
                    let err = match failed {
                        Ok(Err(err)) => err.to_string(),
                        _ => "timed out".to_owned(),
                    };
                    warn!(err, retry_in = ?delay, "Board Manager events socket: connect failed");
                    sleep(delay).await;
                    delay = backoff::RECONNECT.next(delay);
                    continue;
                }
            };
            self.linked.store(true, Ordering::Release);
            match down_since {
                None => {
                    info!("connected to Board Manager");
                    self.emit(out, FrameKind::Connect);
                }
                Some(t) => {
                    info!(after = ?t.elapsed(), "reconnected to Board Manager");
                    self.emit(
                        out,
                        FrameKind::Reconnect {
                            gap_ms: t.elapsed().as_millis() as i64,
                        },
                    );
                }
            }
            let connected_at = Instant::now();
            let (mut sink, mut stream) = ws.split();
            let mut ping = tokio::time::interval_at(
                tokio::time::Instant::now() + self.timing.ping_every,
                self.timing.ping_every,
            );
            // A Board Manager that stops answering without closing the socket (a hung process,
            // the network to it gone) would otherwise keep the bridge waiting for good
            let mut pong_due: Option<tokio::time::Instant> = None;
            loop {
                let watchdog = async {
                    match pong_due {
                        Some(due) => tokio::time::sleep_until(due).await,
                        None => std::future::pending().await,
                    }
                };
                tokio::select! {
                    msg = stream.next() => match msg {
                        Some(Ok(Message::Text(text))) => {
                            delay = backoff::RECONNECT.reset(delay, connected_at);
                            self.emit_ws(out, &text);
                        }
                        Some(Ok(Message::Pong(_))) => pong_due = None,
                        Some(Ok(Message::Close(_))) | None => break,
                        Some(Ok(_)) => {}
                        Some(Err(err)) => {
                            warn!(%err, "Board Manager events socket: read error");
                            break;
                        }
                    },
                    _ = ping.tick() => {
                        if sink.send(Message::Ping(Default::default())).await.is_err() {
                            break;
                        }
                        pong_due.get_or_insert(tokio::time::Instant::now() + self.timing.ping_timeout);
                    }
                    _ = watchdog => {
                        warn!("Board Manager stopped answering, reconnecting");
                        break;
                    }
                }
            }
            let _ = sink.close().await;
            down_since = Some(Instant::now());
            self.linked.store(false, Ordering::Release);
            self.emit(out, FrameKind::Disconnect);
            delay = backoff::RECONNECT.next(delay);
            sleep(delay).await;
        }
    }

    fn emit_ws(&self, out: &mpsc::Sender<Frame>, text: &str) {
        #[derive(Deserialize)]
        struct Envelope {
            #[serde(rename = "type")]
            bm_type: String,
            #[serde(default)]
            data: Value,
        }
        let mut count = self.ws_frames.lock().expect("ws frame count");
        *count += 1;
        let Ok(env) = serde_json::from_str::<Envelope>(text) else {
            return;
        };
        let data = if env.bm_type == "auth" {
            Value::from("[REDACTED]")
        } else {
            env.data
        };
        self.emit(
            out,
            FrameKind::Message {
                source: Source::Ws,
                bm_type: env.bm_type,
                data,
            },
        );
    }

    async fn poll_loop(&self, out: &mpsc::Sender<Frame>) {
        loop {
            sleep(self.timing.poll_every).await;
            self.poll_once(out).await;
        }
    }

    /// GETs the state and emits it, unless a socket frame arrived meanwhile: that frame may be
    /// newer, and feeding the older poll after it would replay darts or a visit.
    async fn poll_once(&self, out: &mpsc::Sender<Frame>) {
        let seen = *self.ws_frames.lock().expect("ws frame count");
        let body = match get(&self.http, &format!("{}/api/state", self.base)).await {
            Ok(b) => b,
            Err(err) => return warn!(err, "Board Manager poll failed"),
        };
        let count = self.ws_frames.lock().expect("ws frame count");
        if *count == seen {
            let data = serde_json::from_slice(&body).unwrap_or(Value::Null);
            self.emit(
                out,
                FrameKind::Message {
                    source: Source::Poll,
                    bm_type: "state".into(),
                    data,
                },
            );
        }
    }

    fn emit(&self, out: &mpsc::Sender<Frame>, kind: FrameKind) {
        let frame = Frame {
            kind,
            recv_wall: Utc::now(),
            recv_mono_ns: self.started.elapsed().as_nanos() as i64,
        };
        if out.try_send(frame).is_err() {
            warn!("Board Manager frame channel full, dropping a frame");
        }
    }
}

/// GETs `url`'s body; an error for a failed request or a status other than 2xx.
async fn get(http: &reqwest::Client, url: &str) -> Result<Vec<u8>, String> {
    let res = http.get(url).send().await.map_err(|e| e.to_string())?;
    let status = res.status();
    if !status.is_success() {
        return Err(format!("GET {}: {status}", res.url().path()));
    }
    res.bytes()
        .await
        .map(|b| b.to_vec())
        .map_err(|e| e.to_string())
}

/// Most Board Manager builds answer with a bare version ("1.0.7"), some older ones with
/// {"version": "1.0.7"}. Anything else (an HTML error page, a wrong URL) is refused.
fn parse_version(body: &[u8]) -> Result<String, String> {
    #[derive(Deserialize)]
    struct V {
        version: String,
    }
    if let Ok(V { version }) = serde_json::from_slice(body)
        && !version.is_empty()
    {
        return Ok(version);
    }
    let text = String::from_utf8_lossy(body);
    let bare = text.trim();
    let mut chars = bare.chars();
    let plain = chars.next().is_some_and(|c| c.is_ascii_digit())
        && bare.len() <= 32
        && chars.all(|c| c.is_ascii_alphanumeric() || ".+_-".contains(c));
    if plain {
        return Ok(bare.to_owned());
    }
    let shown: String = bare.chars().take(80).collect();
    Err(format!(
        "decode /api/version: not JSON and not a bare version string: {shown:?}"
    ))
}

/// The board id (Board Manager 2 camelCases its keys) and camera setup from `/api/config`.
fn parse_config(body: &[u8]) -> Result<(String, Cameras), String> {
    #[derive(Deserialize, Default)]
    #[serde(default)]
    struct Config {
        auth: Auth,
        cam: Cam,
    }
    #[derive(Deserialize, Default)]
    #[serde(default)]
    struct Auth {
        board_id: String,
        #[serde(rename = "boardId")]
        board_id_v2: String,
    }
    #[derive(Deserialize, Default)]
    #[serde(default)]
    struct Cam {
        cams: Vec<Value>,
        width: Option<i64>,
        height: Option<i64>,
        fps: Option<f64>,
    }
    let c: Config = serde_json::from_slice(body).map_err(|e| format!("decode /api/config: {e}"))?;
    let board_id = if c.auth.board_id.is_empty() {
        c.auth.board_id_v2
    } else {
        c.auth.board_id
    };
    Ok((
        board_id,
        Cameras {
            count: c.cam.cams.len(),
            width: c.cam.width,
            height: c.cam.height,
            fps: c.cam.fps,
        },
    ))
}

#[cfg(test)]
mod tests;
