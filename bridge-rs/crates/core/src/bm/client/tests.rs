// Ported from bridge/internal/bm's client tests, against a stand-in Board Manager (axum).

use std::sync::atomic::AtomicUsize;

use axum::{
    Router,
    extract::{
        State,
        ws::{Message as AxMessage, WebSocketUpgrade},
    },
    routing::get as route,
};
use tokio::net::TcpListener;

use super::*;

#[derive(Clone, Default)]
struct Board {
    version: &'static str,
    /// The events socket hangs (never reads, so never answers a ping) on these connections.
    frozen: Arc<AtomicUsize>,
    sockets: Arc<AtomicUsize>,
    /// Sends a socket frame before answering each state poll.
    frame_during_poll: bool,
    to_socket: Arc<tokio::sync::Mutex<Option<mpsc::Sender<String>>>>,
}

async fn serve(board: Board) -> String {
    let app = Router::new()
        .route("/api/version", route(|State(b): State<Board>| async move { b.version }))
        .route("/api/config", route(|| async { r#"{"auth":{"boardId":"bd_1","api_key":"x"},"cam":{"cams":["a","b","c"],"width":1280,"fps":30.5}}"# }))
        .route(
            "/api/state",
            route(|State(b): State<Board>| async move {
                if b.frame_during_poll
                    && let Some(tx) = b.to_socket.lock().await.as_ref()
                {
                    tx.send(r#"{"type":"motion_state","data":{"isStable":true}}"#.into()).await.unwrap();
                    sleep(Duration::from_millis(100)).await;
                }
                r#"{"connected":true,"status":"Throw","event":"Throw detected","running":true,"throws":[]}"#
            }),
        )
        .route(
            "/api/events",
            route(|State(b): State<Board>, ws: WebSocketUpgrade| async move {
                ws.on_upgrade(move |mut socket| async move {
                    let n = b.sockets.fetch_add(1, Ordering::SeqCst);
                    if n < b.frozen.load(Ordering::SeqCst) {
                        sleep(Duration::from_secs(60)).await;
                        return;
                    }
                    let (tx, mut rx) = mpsc::channel::<String>(4);
                    *b.to_socket.lock().await = Some(tx);
                    loop {
                        tokio::select! {
                            Some(text) = rx.recv() => if socket.send(AxMessage::Text(text.into())).await.is_err() { return },
                            msg = socket.recv() => if msg.is_none() { return },
                        }
                    }
                })
            }),
        )
        .with_state(board);
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    url
}

fn board() -> Board {
    Board {
        version: "1.0.7",
        ..Board::default()
    }
}

#[tokio::test]
async fn connect_reads_version_and_config() {
    let c = Client::connect(&(serve(board()).await + "/"))
        .await
        .unwrap();
    assert_eq!(c.info().bm_version, "1.0.7");
    assert_eq!(c.info().board_id, "bd_1", "Board Manager 2's camelCase key");
    assert_eq!(
        c.info().cameras,
        Cameras {
            count: 3,
            width: Some(1280),
            height: None,
            fps: Some(30.5)
        }
    );
    assert!(!c.base_url().ends_with('/'));
}

#[test]
fn checks_what_answers_as_board_manager() {
    assert_eq!(parse_version(b"1.0.7\n"), Ok("1.0.7".into()));
    assert_eq!(
        parse_version(br#"{"version":"2.1.0-beta"}"#),
        Ok("2.1.0-beta".into())
    );
    assert!(
        parse_version(b"<!doctype html><title>Not Found</title>").is_err(),
        "an HTML page is not a version"
    );
    assert!(parse_version(b"").is_err());
    assert!(parse_config(b"<html>").is_err());
    assert_eq!(
        parse_config(br#"{"auth":{"board_id":"b1"}}"#).unwrap().0,
        "b1"
    );
}

#[tokio::test]
async fn connect_refuses_a_server_that_is_not_board_manager() {
    let err = Client::connect(
        &serve(Board {
            version: "<html>oops</html>",
            ..board()
        })
        .await,
    )
    .await
    .err()
    .unwrap();
    assert!(err.contains("/api/version"), "{err}");
    assert!(
        Client::connect("http://127.0.0.1:9").await.is_err(),
        "nothing listening"
    );
}

async fn next_kind(rx: &mut mpsc::Receiver<Frame>) -> FrameKind {
    timeout(Duration::from_secs(5), rx.recv())
        .await
        .expect("a frame in time")
        .unwrap()
        .kind
}

#[tokio::test]
async fn emits_socket_frames_and_polls() {
    let b = board();
    let mut c = Client::connect(&serve(b.clone()).await).await.unwrap();
    c.timing.poll_every = Duration::from_millis(100);
    let (tx, mut rx) = mpsc::channel(64);
    let c = Arc::new(c);
    let run = tokio::spawn({
        let c = c.clone();
        async move { c.run(&tx).await }
    });
    assert_eq!(next_kind(&mut rx).await, FrameKind::Connect);
    assert!(c.linked().load(Ordering::Acquire));
    while b.to_socket.lock().await.is_none() {
        sleep(Duration::from_millis(10)).await;
    }
    b.to_socket
        .lock()
        .await
        .as_ref()
        .unwrap()
        .send(r#"{"type":"auth","data":{"token":"secret"}}"#.into())
        .await
        .unwrap();
    let mut saw = (false, false);
    while saw != (true, true) {
        match next_kind(&mut rx).await {
            FrameKind::Message {
                source: Source::Ws,
                bm_type,
                data,
            } if bm_type == "auth" => {
                assert_eq!(
                    data, "[REDACTED]",
                    "Board Manager's auth frame never leaves the bridge"
                );
                saw.0 = true;
            }
            FrameKind::Message {
                source: Source::Poll,
                bm_type,
                data,
            } if bm_type == "state" => {
                assert_eq!(data["status"], "Throw");
                saw.1 = true;
            }
            _ => {}
        }
    }
    run.abort();
}

#[tokio::test]
async fn a_poll_is_dropped_if_a_socket_frame_arrived_meanwhile() {
    let b = Board {
        frame_during_poll: true,
        ..board()
    };
    let mut c = Client::connect(&serve(b.clone()).await).await.unwrap();
    c.timing.poll_every = Duration::from_millis(50);
    let (tx, mut rx) = mpsc::channel(64);
    let run = tokio::spawn(async move { c.run(&tx).await });
    let mut motions = 0;
    while motions < 5 {
        match next_kind(&mut rx).await {
            FrameKind::Message {
                source: Source::Poll,
                ..
            } => panic!("a stale poll was emitted"),
            FrameKind::Message { bm_type, .. } if bm_type == "motion_state" => motions += 1,
            _ => {}
        }
    }
    run.abort();
}

#[tokio::test]
async fn recovers_from_a_frozen_board_manager() {
    let b = Board {
        frozen: Arc::new(AtomicUsize::new(1)),
        ..board()
    };
    let mut c = Client::connect(&serve(b.clone()).await).await.unwrap();
    c.timing = Timing {
        poll_every: Duration::from_secs(60),
        ping_every: Duration::from_millis(100),
        ping_timeout: Duration::from_millis(100),
        dial_timeout: Duration::from_secs(1),
    };
    let (tx, mut rx) = mpsc::channel(64);
    let run = tokio::spawn(async move { c.run(&tx).await });
    assert_eq!(next_kind(&mut rx).await, FrameKind::Connect);
    assert_eq!(
        next_kind(&mut rx).await,
        FrameKind::Disconnect,
        "an unanswered ping ends the socket"
    );
    assert!(matches!(next_kind(&mut rx).await, FrameKind::Reconnect { gap_ms } if gap_ms >= 0));
    assert_eq!(b.sockets.load(Ordering::SeqCst), 2);
    run.abort();
}
