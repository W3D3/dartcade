//! The real binary between a stand-in Board Manager and a stand-in backend: a dart thrown on
//! the board arrives at the backend as the Go bridge would send it.

use std::{collections::HashMap, process::Stdio, time::Duration};

use axum::{Router, extract::ws::WebSocketUpgrade, routing::get};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::{net::TcpListener, process::Command, sync::mpsc, time::timeout};
use tokio_tungstenite::tungstenite::{
    Message,
    handshake::server::{Request, Response},
};

const DART: &str = r#"{"type":"state","data":{"connected":true,"event":"Throw detected","running":true,"status":"Throw",
  "throws":[{"segment":{"name":"T20","number":20,"bed":"Triple","multiplier":3},"coords":{"x":0,"y":0.6}}]}}"#;
const EMPTY: &str = r#"{"type":"state","data":{"connected":true,"event":"Takeout finished","running":true,"status":"Throw","throws":[]}}"#;

async fn board_manager() -> String {
    let app = Router::new()
        .route("/api/version", get(|| async { "1.0.7" }))
        .route("/api/config", get(|| async { r#"{"auth":{"board_id":"board-1"},"cam":{"cams":["a","b","c"]}}"# }))
        .route("/api/state", get(|| async { r#"{"connected":true,"event":"Takeout finished","running":true,"status":"Throw","throws":[]}"# }))
        .route(
            "/api/events",
            get(|ws: WebSocketUpgrade| async {
                ws.on_upgrade(|mut socket| async move {
                    for frame in [EMPTY, DART] {
                        tokio::time::sleep(Duration::from_millis(300)).await;
                        let _ = socket.send(axum::extract::ws::Message::Text(frame.into())).await;
                    }
                    while socket.recv().await.is_some() {}
                })
            }),
        );
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    url
}

/// Accepts one bridge, acks every envelope, and passes on what it receives with the bearer header.
async fn backend() -> (String, mpsc::Receiver<Value>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("ws://{}/bridge", listener.local_addr().unwrap());
    let (tx, rx) = mpsc::channel(64);
    tokio::spawn(async move {
        let (tcp, _) = listener.accept().await.unwrap();
        let auth = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
        let seen = auth.clone();
        let mut ws =
            tokio_tungstenite::accept_hdr_async(tcp, move |req: &Request, res: Response| {
                *seen.lock().unwrap() = req.headers()["authorization"].to_str().unwrap().to_owned();
                Ok(res)
            })
            .await
            .unwrap();
        tx.send(json!({ "auth": *auth.lock().unwrap() }))
            .await
            .unwrap();
        while let Some(Ok(Message::Text(t))) = ws.next().await {
            let v: Value = serde_json::from_str(&t).unwrap();
            if let Some(seq) = v.get("seq") {
                ws.send(Message::text(
                    json!({ "ack": seq, "boot_id": v["boot_id"] }).to_string(),
                ))
                .await
                .unwrap();
            }
            if tx.send(v).await.is_err() {
                return;
            }
        }
    });
    (url, rx)
}

/// Checks a message as the Go bridge's schema test does (bridge/internal/schema/validate_test.go):
/// the envelope against BaseEnvelope (only seq-numbered events have one; bridge.hello goes
/// bare), the data against the $defs entry its kind has in the schema's root oneOf. The root
/// itself asks for more than either bridge sends (an enveloped hello, bm.frame's raw).
fn adbridge_errors(schema: &Value) -> impl Fn(&Value) -> Vec<String> + use<> {
    let at = |r: &str| {
        jsonschema::validator_for(&json!({ "$ref": r, "$defs": schema["$defs"] })).unwrap()
    };
    let base = at("#/$defs/BaseEnvelope");
    let data: HashMap<String, jsonschema::Validator> = schema["oneOf"]
        .as_array()
        .unwrap()
        .iter()
        .map(|branch| {
            let p = &branch["allOf"][1]["properties"];
            (
                p["kind"]["const"].as_str().unwrap().to_owned(),
                at(p["data"]["$ref"].as_str().unwrap()),
            )
        })
        .collect();
    move |msg| {
        let mut errors: Vec<String> = vec![];
        if msg.get("seq").is_some() {
            errors.extend(base.iter_errors(msg).map(|e| e.to_string()));
        }
        match data.get(msg["kind"].as_str().unwrap_or_default()) {
            Some(v) => errors.extend(v.iter_errors(&msg["data"]).map(|e| e.to_string())),
            None => errors.push(format!("unknown kind {}", msg["kind"])),
        }
        errors
    }
}

#[tokio::test]
async fn a_dart_on_the_board_reaches_the_backend() {
    let (bm, (backend, mut rx)) = (board_manager().await, backend().await);
    let dir = tempfile::tempdir().unwrap();
    let mut bridge = Command::new(env!("CARGO_BIN_EXE_dartcade-bridge"))
        .args([
            "--board-url",
            &bm,
            "--backend-url",
            &backend,
            "--token",
            "board-token",
        ])
        .args(["--config-dir", dir.path().to_str().unwrap()])
        .env_remove("DARTCADE_CONFIG_DIR")
        // Spent already: a saved token wins, nothing is exchanged or rewritten
        .env("DARTCADE_INSTALL_TOKEN", "leftover")
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .unwrap();

    assert_eq!(rx.recv().await.unwrap()["auth"], "Bearer board-token");
    let check = adbridge_errors(
        &serde_json::from_str(include_str!("../../../../schema/adbridge-v1.json")).unwrap(),
    );
    // Every message the bridge sends must be a valid adbridge/v1 message
    let mut next = async || {
        let v = timeout(Duration::from_secs(10), rx.recv())
            .await
            .expect("the bridge sent it in time")
            .unwrap();
        let errors = check(&v);
        assert!(
            errors.is_empty(),
            "{v}\nis not valid adbridge/v1: {errors:?}"
        );
        v
    };
    let hello = next().await;
    assert_eq!(
        (hello["kind"].as_str(), hello["data"]["bm_version"].as_str()),
        (Some("bridge.hello"), Some("1.0.7"))
    );
    let mut got = vec![];
    while got
        .last()
        .is_none_or(|v: &Value| v["kind"] != "dart.detected")
    {
        got.push(next().await);
    }
    let kinds: Vec<&str> = got
        .iter()
        .filter_map(|v| v["kind"].as_str())
        .filter(|k| *k != "bm.frame" && *k != "board.status")
        .collect();
    assert_eq!(
        kinds,
        ["bm.link", "board.resync", "visit.opened", "dart.detected"]
    );
    let dart = got.last().unwrap();
    let frame = got.iter().rev().find(|v| v["kind"] == "bm.frame").unwrap();
    assert_eq!(
        dart["data"]["source_seq"], frame["seq"],
        "the dart points at its bm.frame"
    );
    assert_eq!(dart["data"]["dart"]["score"], 60);
    assert_eq!(
        (dart["board_id"].as_str(), dart["bm_version"].as_str()),
        (Some("board-1"), Some("1.0.7"))
    );
    let toml = std::fs::read_to_string(dir.path().join("bridge.toml")).unwrap();
    assert!(
        toml.contains(&format!(
            "bridge_id = \"{}\"",
            dart["bridge_id"].as_str().unwrap()
        )),
        "{toml}"
    );
    bridge.kill().await.unwrap();
    let console = String::from_utf8(bridge.wait_with_output().await.unwrap().stdout).unwrap();
    assert!(
        console.contains("Board Manager found") && !console.contains("Paired"),
        "{console}"
    );
}
