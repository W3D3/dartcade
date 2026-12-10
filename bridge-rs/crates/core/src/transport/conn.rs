//! The backend connection: dial with the bridge token, send `bridge.hello`, replay what is
//! unacked, then send new events and live messages while reading acks and commands, until the
//! connection drops; then dial again with backoff.

use std::{
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::{
    net::TcpStream,
    sync::{Notify, mpsc},
    time::{sleep, sleep_until, timeout},
};
use tokio_tungstenite::{
    MaybeTlsStream, WebSocketStream, connect_async,
    tungstenite::{Message, client::IntoClientRequest, http::HeaderValue},
};
use tracing::{error, info, warn};

use super::{Envelope, Ids, LEVEL, Outbox, SCHEMA, load_outbox, save_outbox};
use crate::{backoff, source::Event};

/// BridgeCloseCode.Unauthorized in schema/adbridge-v1.json: the backend does not know the token.
pub const CLOSE_UNAUTHORIZED: u16 = 4401;
/// Live messages (stills, telemetry, answers) waiting for the connection; more are dropped.
const LIVE_QUEUE: usize = 32;

/// What the transport needs to know, fixed for the bridge's run.
#[derive(Clone, Debug)]
pub struct Config {
    /// The backend's WebSocket URL, without the token.
    pub backend_url: String,
    /// Sent as a bearer token, never in the URL (which proxies log); never logged.
    pub token: String,
    pub bridge_version: String,
    pub bm_version: String,
    /// Board Manager's base URL as other devices reach it, for `bridge.hello`.
    pub bm_url: String,
    /// The bridge can update itself (`bridge.update`).
    pub updatable: bool,
    /// Keeps unacked game data across restarts; none: memory only.
    pub outbox_path: Option<PathBuf>,
    pub heartbeat_every: Duration,
    /// No ack or pong for this long ends the connection.
    pub dead_after: Duration,
    pub write_timeout: Duration,
}

impl Config {
    pub fn new(backend_url: String, token: String) -> Self {
        Config {
            backend_url,
            token,
            bridge_version: String::new(),
            bm_version: String::new(),
            bm_url: String::new(),
            updatable: false,
            outbox_path: None,
            heartbeat_every: Duration::from_secs(20),
            dead_after: Duration::from_secs(45),
            write_timeout: Duration::from_secs(10),
        }
    }
}

/// What the run loop hooks into the connection.
pub trait Hooks: Send + Sync {
    /// Whether Board Manager's events socket is up, for `bridge.hello`.
    fn bm_up(&self) -> Option<bool>;
    /// Each time the connection is up, after `bridge.hello`. Must not block.
    fn on_connect(&self);
    /// Each backend message with a `kind` (commands). Must not block.
    fn on_message(&self, kind: &str, data: Value);
}

#[derive(Clone)]
pub struct Transport(Arc<Shared>);

struct AbortOnDrop(tokio::task::JoinHandle<()>);

impl Drop for AbortOnDrop {
    fn drop(&mut self) {
        self.0.abort();
    }
}

struct Shared {
    cfg: Config,
    outbox: Mutex<Outbox>,
    /// Signalled when events were queued.
    wake: Notify,
    /// Signalled when the game data to keep in the outbox file changed.
    dirty: Notify,
    live_tx: mpsc::Sender<Value>,
    live_rx: tokio::sync::Mutex<mpsc::Receiver<Value>>,
    connected: AtomicBool,
}

type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;
type Sink = futures_util::stream::SplitSink<Ws, Message>;

/// What a message from the backend means for the connection.
enum Read {
    /// An ack or a pong: the backend works through what the bridge sends.
    Answer,
    /// A command: handled, but it says nothing about the backend reading.
    Command,
    Closed(Option<u16>),
}

impl Transport {
    pub fn new(cfg: Config, ids: Ids) -> Self {
        let replay = cfg
            .outbox_path
            .as_deref()
            .map(load_outbox)
            .unwrap_or_default();
        let (live_tx, live_rx) = mpsc::channel(LIVE_QUEUE);
        Transport(Arc::new(Shared {
            outbox: Mutex::new(Outbox::new(ids, replay)),
            cfg,
            wake: Notify::new(),
            dirty: Notify::new(),
            live_tx,
            live_rx: tokio::sync::Mutex::new(live_rx),
            connected: AtomicBool::new(false),
        }))
    }

    /// Queues a batch of events, connected or not: the outbox is replayed on the next
    /// connection. Returns the seq of the batch's `bm.frame` (0 without one).
    pub fn send(&self, events: Vec<Event>) -> u64 {
        let (seq, game) = self.outbox().enqueue(events);
        if game {
            self.0.dirty.notify_one();
        }
        self.0.wake.notify_one();
        seq
    }

    /// Queues a message without an envelope on the live connection (stills, telemetry, answers).
    /// Dropped while the backend is unreachable or the queue is full; says whether it was queued.
    pub fn send_message(&self, msg: Value) -> bool {
        self.connected() && self.0.live_tx.try_send(msg).is_ok()
    }

    pub fn connected(&self) -> bool {
        self.0.connected.load(Ordering::Acquire)
    }

    /// How many events wait for an ack, and when the oldest of them was seen.
    pub fn backlog(&self) -> (usize, Option<String>) {
        let o = self.outbox();
        let (n, oldest) = o.backlog();
        (n, oldest.map(str::to_owned))
    }

    fn outbox(&self) -> std::sync::MutexGuard<'_, Outbox> {
        self.0.outbox.lock().expect("outbox lock")
    }

    /// Connects and keeps the connection up, until the future is dropped.
    pub async fn run(&self, hooks: &impl Hooks) {
        // Ends with the run: aborted when this future is dropped
        let _persist = self
            .0
            .cfg
            .outbox_path
            .clone()
            .map(|path| {
                let t = self.clone();
                tokio::spawn(async move {
                    loop {
                        t.0.dirty.notified().await;
                        let envs = t.outbox().to_persist();
                        if let Err(err) = save_outbox(&path, &envs) {
                            warn!(path = %path.display(), %err, "could not write the outbox file");
                        }
                    }
                })
            })
            .map(AbortOnDrop);
        let mut delay = backoff::RECONNECT.initial;
        loop {
            match self.dial().await {
                Ok(ws) => {
                    info!("connected to backend");
                    // Only a connection that stayed up resets the backoff: a backend that closes
                    // right away (token refused, database down) is redialled slower and slower
                    let connected_at = Instant::now();
                    self.serve(ws, hooks).await;
                    self.0.connected.store(false, Ordering::Release);
                    delay = backoff::RECONNECT.reset(delay, connected_at);
                }
                Err(err) => {
                    warn!(err = self.redact(&err), retry_in = ?delay, "backend connect failed")
                }
            }
            sleep(delay).await;
            delay = backoff::RECONNECT.next(delay);
        }
    }

    async fn dial(&self) -> Result<Ws, String> {
        let mut req = self
            .0
            .cfg
            .backend_url
            .as_str()
            .into_client_request()
            .map_err(|e| e.to_string())?;
        if !self.0.cfg.token.is_empty() {
            let auth = HeaderValue::from_str(&format!("Bearer {}", self.0.cfg.token))
                .map_err(|e| e.to_string())?;
            req.headers_mut().insert("authorization", auth);
        }
        let (ws, _) = timeout(self.0.cfg.write_timeout * 3, connect_async(req))
            .await
            .map_err(|_| "timed out".to_owned())?
            .map_err(|e| e.to_string())?;
        Ok(ws)
    }

    /// A configured URL may still carry a token query: keep it out of the logs.
    fn redact(&self, msg: &str) -> String {
        let Ok(url) = url::Url::parse(&self.0.cfg.backend_url) else {
            return msg.to_owned();
        };
        let mut msg = msg.to_owned();
        for (k, v) in url.query_pairs() {
            if k == "token" && !v.is_empty() {
                msg = msg.replace(v.as_ref(), "REDACTED");
            }
        }
        if !self.0.cfg.token.is_empty() {
            msg = msg.replace(&self.0.cfg.token, "REDACTED");
        }
        msg
    }

    async fn serve(&self, ws: Ws, hooks: &impl Hooks) {
        let cfg = &self.0.cfg;
        let (mut sink, mut stream) = ws.split();
        macro_rules! send {
            ($v:expr) => {
                write(&mut sink, &$v, cfg.write_timeout).await
            };
        }

        let hello = json!({ "kind": "bridge.hello", "data": self.hello(hooks.bm_up()) });
        if !send!(hello) {
            return;
        }
        let mut live = self.0.live_rx.lock().await;
        while live.try_recv().is_ok() {} // queued for the previous connection: stale now
        self.0.connected.store(true, Ordering::Release);
        hooks.on_connect();

        // Earlier boots' unacked envelopes first, in the order they happened, then this boot's
        let (unacked, mut sent_up_to) = {
            let o = self.outbox();
            (o.unacked(), o.last_seq())
        };
        for env in &unacked {
            if !send!(env_value(env)) {
                return;
            }
        }

        let mut heartbeat = tokio::time::interval_at(
            tokio::time::Instant::now() + cfg.heartbeat_every,
            cfg.heartbeat_every,
        );
        let mut deadline = tokio::time::Instant::now() + cfg.dead_after;
        loop {
            tokio::select! {
                msg = stream.next() => match self.read(msg, hooks) {
                    Read::Answer => deadline = tokio::time::Instant::now() + cfg.dead_after,
                    Read::Command => {}
                    Read::Closed(Some(CLOSE_UNAUTHORIZED)) => {
                        error!("backend rejected the bridge token (board removed or token changed): delete token from bridge.toml \
                                (or drop --token / DARTCADE_TOKEN) and restart the bridge to pair it again");
                        return;
                    }
                    Read::Closed(code) => {
                        warn!(?code, "backend closed the connection");
                        return;
                    }
                },
                _ = sleep_until(deadline) => {
                    warn!("backend heartbeat timeout");
                    return;
                }
                _ = heartbeat.tick() => if !send!(json!({ "ping": "1" })) { return },
                Some(msg) = live.recv() => {
                    // Events first: a dart waiting in the outbox never queues behind a picture
                    for env in self.unsent(&mut sent_up_to) {
                        if !send!(env_value(&env)) { return }
                    }
                    if !send!(msg) { return }
                }
                _ = self.0.wake.notified() => for env in self.unsent(&mut sent_up_to) {
                    if !send!(env_value(&env)) { return }
                },
            }
        }
    }

    fn unsent(&self, sent_up_to: &mut u64) -> Vec<Envelope> {
        let o = self.outbox();
        let envs = o.after(*sent_up_to);
        *sent_up_to = o.last_seq().max(*sent_up_to);
        envs
    }

    /// Handles what the backend sent: a command (`kind`) goes to the hooks; an ack clears the
    /// outbox. Only answers (acks, pongs) show the backend still works through what the bridge
    /// sends, so commands don't keep the connection alive.
    fn read(
        &self,
        msg: Option<Result<Message, tokio_tungstenite::tungstenite::Error>>,
        hooks: &impl Hooks,
    ) -> Read {
        let text = match msg {
            Some(Ok(Message::Text(t))) => t,
            Some(Ok(Message::Close(frame))) => {
                return Read::Closed(frame.map(|f| u16::from(f.code)));
            }
            Some(Ok(_)) => return Read::Answer,
            Some(Err(err)) => {
                warn!(%err, "backend read error");
                return Read::Closed(None);
            }
            None => return Read::Closed(None),
        };
        let Ok(v) = serde_json::from_str::<Value>(&text) else {
            return Read::Answer;
        };
        if let Some(kind) = v
            .get("kind")
            .and_then(Value::as_str)
            .filter(|k| !k.is_empty())
        {
            hooks.on_message(kind, v.get("data").cloned().unwrap_or(Value::Null));
            return Read::Command;
        }
        if let Some(seq) = v.get("ack").and_then(Value::as_u64)
            && self
                .outbox()
                .ack(seq, v.get("boot_id").and_then(Value::as_str))
        {
            self.0.dirty.notify_one();
        }
        Read::Answer
    }

    fn hello(&self, bm_up: Option<bool>) -> Value {
        let cfg = &self.0.cfg;
        let mut data = json!({
            "bridge_version": cfg.bridge_version,
            "schema": SCHEMA,
            "os": go_os(),
            "arch": go_arch(),
            "bm_version": cfg.bm_version,
            "bm_url": cfg.bm_url,
            "updatable": cfg.updatable,
            "level": LEVEL,
        });
        if let Some(up) = bm_up {
            data["bm_up"] = up.into();
        }
        data
    }
}

/// Sends `v`, giving up after `limit` so a stalled backend can't hang the loop. False when the
/// connection should end.
async fn write(sink: &mut Sink, v: &Value, limit: Duration) -> bool {
    match timeout(limit, sink.send(Message::text(v.to_string()))).await {
        Ok(Ok(())) => true,
        Ok(Err(err)) => {
            warn!(%err, "backend write failed, reconnecting");
            false
        }
        Err(_) => {
            warn!("backend write timed out, reconnecting");
            false
        }
    }
}

fn env_value(env: &Envelope) -> Value {
    serde_json::to_value(env).expect("envelopes serialise")
}

/// The OS name as Go spells it (`runtime.GOOS`), which the backend and diagnostics know.
pub fn go_os() -> &'static str {
    match std::env::consts::OS {
        "macos" => "darwin",
        os => os,
    }
}

/// The architecture as Go spells it (`runtime.GOARCH`).
pub fn go_arch() -> &'static str {
    match std::env::consts::ARCH {
        "x86_64" => "amd64",
        "aarch64" => "arm64",
        "x86" => "386",
        arch => arch,
    }
}

#[cfg(test)]
mod tests;
