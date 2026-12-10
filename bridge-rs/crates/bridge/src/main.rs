//! The bridge binary. Only `version` works so far; see
//! docs/superpowers/specs/2026-12-10-bridge-rust-design.md for the plan.

use std::process::ExitCode;

/// The release this binary is, stamped by the release workflow (`vX.Y.Z`). A Go bridge updating
/// into this binary runs `version` and accepts it only if it prints exactly the tag.
const VERSION: &str = match option_env!("DARTCADE_BRIDGE_VERSION") {
    Some(v) => v,
    None => "dev",
};

fn main() -> ExitCode {
    match std::env::args().nth(1).as_deref() {
        Some("version") => {
            println!("{VERSION}");
            ExitCode::SUCCESS
        }
        _ => {
            eprintln!(
                "dartcade-bridge {VERSION}: only `version` is implemented in the Rust port so far"
            );
            ExitCode::from(2)
        }
    }
}
