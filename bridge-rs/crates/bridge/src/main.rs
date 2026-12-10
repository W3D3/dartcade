//! The bridge binary. So far it answers `version` and `replay`; see
//! docs/superpowers/specs/2026-12-10-bridge-rust-design.md for the plan.

use std::{fs, process::ExitCode};

use dartcade_bridge_core::{bm, differ};

/// The release this binary is, stamped by the release workflow (`vX.Y.Z`). A Go bridge updating
/// into this binary runs `version` and accepts it only if it prints exactly the tag.
const VERSION: &str = match option_env!("DARTCADE_BRIDGE_VERSION") {
    Some(v) => v,
    None => "dev",
};

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["version"] => {
            println!("{VERSION}");
            ExitCode::SUCCESS
        }
        ["replay", file] => replay(file),
        _ => {
            eprintln!("usage: dartcade-bridge version | replay <file.jsonl>");
            eprintln!("dartcade-bridge {VERSION}: the Rust port does not run a board yet");
            ExitCode::from(2)
        }
    }
}

/// Prints the events a recorded Board Manager session gives, one {kind, data} JSON per line, as
/// the Go bridge's `replay` does. Lines that don't parse are skipped with a warning.
fn replay(file: &str) -> ExitCode {
    let text = match fs::read_to_string(file) {
        Ok(t) => t,
        Err(e) => {
            eprintln!("replay: {file}: {e}");
            return ExitCode::FAILURE;
        }
    };
    let mut s = differ::State::default();
    for line in text.lines().filter(|l| !l.trim().is_empty()) {
        match bm::parse_recorded(line) {
            Ok(Some(frame)) => {
                for ev in s.process(&frame) {
                    println!(
                        "{}",
                        serde_json::to_string(&ev.data).expect("events serialise")
                    );
                }
            }
            Ok(None) => {}
            Err(e) => eprintln!("replay: skipped a line: {e}"),
        }
    }
    ExitCode::SUCCESS
}
