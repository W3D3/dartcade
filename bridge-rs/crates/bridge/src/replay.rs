//! `replay`: a recorded Board Manager session through the differ, printed or sent to a backend.

use std::{fs, path::Path, process::ExitCode, time::Duration};

use dartcade_bridge_core::{
    bm::{self, Frame},
    differ,
    transport::{self, Hooks, Ids, Transport},
};
use serde_json::Value;
use tokio::time::{Instant, sleep_until};
use tracing::{info, warn};

fn frames(file: &Path) -> Result<Vec<Frame>, ExitCode> {
    let text = fs::read_to_string(file).map_err(|e| {
        eprintln!("replay: {}: {e}", file.display());
        ExitCode::FAILURE
    })?;
    Ok(text
        .lines()
        .filter(|l| !l.trim().is_empty())
        .filter_map(|l| {
            bm::parse_recorded(l)
                .map_err(|e| eprintln!("replay: skipped a line: {e}"))
                .ok()
                .flatten()
        })
        .collect())
}

/// Prints the events, one {kind, data} JSON per line, as the Go bridge's `replay` does.
pub fn print(file: &Path) -> ExitCode {
    let frames = match frames(file) {
        Ok(f) => f,
        Err(code) => return code,
    };
    let mut s = differ::State::default();
    for ev in frames.iter().flat_map(|f| s.process(f)) {
        println!(
            "{}",
            serde_json::to_string(&ev.data).expect("events serialise")
        );
    }
    ExitCode::SUCCESS
}

struct Quiet;

impl Hooks for Quiet {
    fn bm_up(&self) -> Option<bool> {
        None
    }
    fn on_connect(&self) {}
    fn on_message(&self, _: &str, _: Value) {}
}

/// Sends the events to a backend at the recording's tempo, then waits (up to 10 s) for the acks.
pub async fn send(url: &str, token: &str, file: &Path) -> ExitCode {
    crate::init_logging("info");
    let frames = match frames(file) {
        Ok(f) => f,
        Err(code) => return code,
    };
    let mut cfg = transport::Config::new(url.into(), token.into());
    cfg.bridge_version = format!("{}-replay", crate::VERSION);
    let ids = Ids {
        bridge_id: "replay".into(),
        boot_id: ulid::Ulid::generate().to_string(),
        ..Ids::default()
    };
    let t = Transport::new(cfg, ids);
    let feed = async {
        let mut s = differ::State::default();
        let (start, first) = (Instant::now(), frames.first().map(|f| f.recv_wall));
        for frame in &frames {
            if let Some(first) = first {
                sleep_until(start + (frame.recv_wall - first).to_std().unwrap_or_default()).await;
            }
            t.send(s.process(frame));
        }
        let give_up = Instant::now() + Duration::from_secs(10);
        while t.backlog().0 > 0 && Instant::now() < give_up {
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    };
    tokio::select! {
        () = t.run(&Quiet) => {}
        () = feed => {}
    }
    match t.backlog().0 {
        0 => info!("replay complete"),
        n => warn!(
            unacked = n,
            "replay ended with events the backend did not ack"
        ),
    }
    ExitCode::SUCCESS
}
