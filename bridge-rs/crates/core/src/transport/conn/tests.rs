// Ported from bridge/internal/transport's connection tests, against a local WebSocket server.

use std::sync::atomic::AtomicUsize;

use chrono::Utc;
use dartcade_bridge_schema as schema;
use tokio::net::TcpListener;
use tokio_tungstenite::{
    accept_hdr_async,
    tungstenite::{
        handshake::server::{Request, Response},
        protocol::{CloseFrame, frame::coding::CloseCode},
    },
};

use super::*;
use crate::source::EventData;

#[derive(Default)]
struct TestHooks {
    connects: AtomicUsize,
    commands: Mutex<Vec<(String, Value)>>,
}

impl Hooks for TestHooks {
    fn bm_up(&self) -> Option<bool> {
        Some(true)
    }
    fn on_connect(&self) {
        self.connects.fetch_add(1, Ordering::SeqCst);
    }
    fn on_message(&self, kind: &str, data: Value) {
        self.commands.lock().unwrap().push((kind.to_owned(), data));
    }
}

/// One accepted connection: the Authorization header it came with, and its socket.
struct Conn {
    auth: Option<String>,
    ws: WebSocketStream<TcpStream>,
}

impl Conn {
    async fn recv(&mut self) -> Value {
        loop {
            match timeout(Duration::from_secs(5), self.ws.next())
                .await
                .expect("a message in time")
            {
                Some(Ok(Message::Text(t))) => return serde_json::from_str(&t).unwrap(),
                Some(Ok(_)) => continue,
                other => panic!("connection ended: {other:?}"),
            }
        }
    }

    async fn send(&mut self, v: Value) {
        self.ws.send(Message::text(v.to_string())).await.unwrap();
    }
}

async fn backend() -> (String, mpsc::Receiver<Conn>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("ws://{}/bridge", listener.local_addr().unwrap());
    let (tx, rx) = mpsc::channel(4);
    tokio::spawn(async move {
        loop {
            let (tcp, _) = listener.accept().await.unwrap();
            let auth = Arc::new(Mutex::new(None));
            let seen = auth.clone();
            let ws = accept_hdr_async(tcp, move |req: &Request, res: Response| {
                *seen.lock().unwrap() = req
                    .headers()
                    .get("authorization")
                    .map(|v| v.to_str().unwrap().to_owned());
                Ok(res)
            })
            .await
            .unwrap();
            let auth = auth.lock().unwrap().clone();
            tx.send(Conn { auth, ws }).await.unwrap();
        }
    });
    (url, rx)
}

fn transport(url: &str) -> Transport {
    let mut cfg = Config::new(url.into(), "secret-token".into());
    cfg.bridge_version = "v1.2.3".into();
    cfg.bm_version = "1.0.7".into();
    cfg.bm_url = "http://10.0.0.5:3180".into();
    cfg.updatable = true;
    let ids = Ids {
        bridge_id: "br_1".into(),
        boot_id: "boot1".into(),
        board_id: "board".into(),
        bm_version: "1.0.7".into(),
    };
    Transport::new(cfg, ids)
}

fn opened() -> Event {
    Event {
        data: EventData::VisitOpened(schema::VisitOpenedData {
            visit_id: schema::VisitId("v".into()),
        }),
        recv_wall: Utc::now(),
        recv_mono_ns: 0,
    }
}

fn start(t: &Transport, hooks: Arc<TestHooks>) -> tokio::task::JoinHandle<()> {
    let t = t.clone();
    tokio::spawn(async move { t.run(hooks.as_ref()).await })
}

#[tokio::test]
async fn hello_comes_first_with_a_bearer_token_then_the_events_sent_offline() {
    let (url, mut conns) = backend().await;
    let t = transport(&url);
    t.send(vec![opened()]);
    assert!(
        !t.send_message(json!({ "kind": "camera.still" })),
        "live messages are dropped while offline"
    );
    let hooks = Arc::new(TestHooks::default());
    let run = start(&t, hooks.clone());

    let mut c = conns.recv().await.unwrap();
    assert_eq!(c.auth.as_deref(), Some("Bearer secret-token"));
    let hello = c.recv().await;
    assert_eq!(hello["kind"], "bridge.hello");
    let d = &hello["data"];
    assert_eq!(
        (
            d["schema"].as_str(),
            d["level"].as_i64(),
            d["updatable"].as_bool()
        ),
        (Some("adbridge/1.0"), Some(LEVEL), Some(true))
    );
    assert_eq!(
        (
            d["bridge_version"].as_str(),
            d["bm_version"].as_str(),
            d["bm_up"].as_bool()
        ),
        (Some("v1.2.3"), Some("1.0.7"), Some(true))
    );
    assert_eq!(
        (d["os"].as_str(), d["arch"].as_str()),
        (Some(go_os()), Some(go_arch()))
    );
    let ev = c.recv().await;
    assert_eq!(
        (ev["kind"].as_str(), ev["seq"].as_u64()),
        (Some("visit.opened"), Some(1))
    );
    assert_eq!(hooks.connects.load(Ordering::SeqCst), 1);
    run.abort();
}

#[tokio::test]
async fn acks_clear_the_outbox_and_events_go_before_live_messages() {
    let (url, mut conns) = backend().await;
    let t = transport(&url);
    let run = start(&t, Arc::new(TestHooks::default()));
    let mut c = conns.recv().await.unwrap();
    c.recv().await; // hello
    while !t.connected() {
        tokio::task::yield_now().await;
    }
    t.send(vec![opened(), opened()]);
    assert!(t.send_message(json!({ "kind": "camera.still" })));
    let kinds: Vec<Value> = [c.recv().await, c.recv().await, c.recv().await]
        .into_iter()
        .map(|v| v["kind"].clone())
        .collect();
    assert_eq!(kinds, ["visit.opened", "visit.opened", "camera.still"]);
    assert_eq!(t.backlog().0, 2);
    c.send(json!({ "ack": 2, "boot_id": "boot1" })).await;
    for _ in 0..100 {
        if t.backlog().0 == 0 {
            break;
        }
        sleep(Duration::from_millis(10)).await;
    }
    assert_eq!(t.backlog(), (0, None));
    run.abort();
}

#[tokio::test]
async fn a_reconnect_says_hello_again_and_replays_only_what_is_unacked() {
    let (url, mut conns) = backend().await;
    let t = transport(&url);
    t.send(vec![opened(), opened()]);
    let hooks = Arc::new(TestHooks::default());
    let run = start(&t, hooks.clone());
    let mut c = conns.recv().await.unwrap();
    c.recv().await;
    assert_eq!(c.recv().await["seq"], 1);
    assert_eq!(c.recv().await["seq"], 2);
    c.send(json!({ "ack": 1 })).await;
    sleep(Duration::from_millis(50)).await;
    c.ws.close(None).await.unwrap();

    let mut c = conns.recv().await.unwrap();
    assert_eq!(c.recv().await["kind"], "bridge.hello");
    assert_eq!(c.recv().await["seq"], 2, "only the unacked one, once");
    t.send(vec![opened()]);
    assert_eq!(c.recv().await["seq"], 3);
    assert_eq!(hooks.connects.load(Ordering::SeqCst), 2);
    run.abort();
}

#[tokio::test]
async fn commands_reach_the_hooks_but_dont_keep_a_silent_backend() {
    let (url, mut conns) = backend().await;
    let mut cfg = Config::new(url.clone(), String::new());
    cfg.dead_after = Duration::from_millis(300);
    let t = Transport::new(cfg, Ids::default());
    let hooks = Arc::new(TestHooks::default());
    let run = start(&t, hooks.clone());
    let mut c = conns.recv().await.unwrap();
    assert_eq!(c.auth, None, "no token: no header");
    c.recv().await;
    // Commands every 50 ms for 2 s and no answer to anything: if commands counted as answers the
    // connection would last the 2 s; it must end at the 300 ms deadline
    let flood = tokio::spawn(async move {
        for _ in 0..40 {
            let _ =
                c.ws.send(Message::text(
                    json!({ "kind": "wled.scan", "data": { "n": 1 } }).to_string(),
                ))
                .await;
            sleep(Duration::from_millis(50)).await;
        }
    });
    timeout(Duration::from_secs(1), conns.recv())
        .await
        .expect("dropped at the deadline and redialled")
        .unwrap();
    assert_eq!(
        hooks.commands.lock().unwrap()[0],
        ("wled.scan".to_owned(), json!({ "n": 1 }))
    );
    flood.abort();
    run.abort();
}

#[tokio::test]
async fn an_unauthorized_close_ends_the_connection() {
    let (url, mut conns) = backend().await;
    let t = transport(&url);
    let run = start(&t, Arc::new(TestHooks::default()));
    let mut c = conns.recv().await.unwrap();
    c.recv().await;
    c.ws.close(Some(CloseFrame {
        code: CloseCode::from(CLOSE_UNAUTHORIZED),
        reason: "unknown token".into(),
    }))
    .await
    .unwrap();
    for _ in 0..100 {
        if !t.connected() {
            break;
        }
        sleep(Duration::from_millis(10)).await;
    }
    assert!(!t.connected());
    run.abort();
}

#[test]
fn dial_errors_leave_the_token_out() {
    let t = Transport::new(
        Config::new("wss://host/bridge?token=abc123".into(), "xyz789".into()),
        Ids::default(),
    );
    assert_eq!(
        t.redact("failed wss://host/bridge?token=abc123 with xyz789"),
        "failed wss://host/bridge?token=REDACTED with REDACTED"
    );
}

#[test]
fn level_and_close_code_match_the_schema() {
    let schema: Value =
        serde_json::from_str(include_str!("../../../../../../schema/adbridge-v1.json")).unwrap();
    assert_eq!(schema["x-adbridge-level"], LEVEL);
    let codes = schema["$defs"]["BridgeCloseCode"].to_string();
    assert!(codes.contains(&CLOSE_UNAUTHORIZED.to_string()), "{codes}");
    let compat: Value =
        serde_json::from_str(include_str!("../../../../../../bridge/compat.json")).unwrap();
    assert!(
        compat["min_server_level"].as_i64().unwrap() <= LEVEL,
        "the bridge asks for no more than it knows"
    );
}
