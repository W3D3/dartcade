//! The bridge binary: runs a board, or `version` / `replay`. Service install, self-update,
//! cameras, lights and big screen follow (docs/superpowers/specs/2026-12-10-bridge-rust-design.md).

mod console;
mod replay;
mod run;

use std::{path::PathBuf, process::ExitCode};

use clap::{Args, Parser, Subcommand};

/// The release this binary is, stamped by the release workflow (`vX.Y.Z`). A Go bridge updating
/// into this binary runs `version` and accepts it only if it prints exactly the tag.
pub const VERSION: &str = match option_env!("DARTCADE_BRIDGE_VERSION") {
    Some(v) => v,
    None => "dev",
};

#[derive(Parser)]
#[command(
    name = "dartcade-bridge",
    about = "Connects a board's Board Manager to Dartcade",
    disable_version_flag = true
)]
struct Cli {
    #[command(subcommand)]
    command: Option<Command>,
    #[command(flatten)]
    run: RunArgs,
}

#[derive(Subcommand)]
enum Command {
    /// Print the bridge's version
    Version,
    /// Print the events a recorded Board Manager session gives, or send them to a backend
    Replay {
        /// Send the events to this backend WebSocket URL, at the recording's tempo
        #[arg(long)]
        backend_url: Option<String>,
        /// Bridge token for --backend-url
        #[arg(long, default_value = "")]
        token: String,
        file: PathBuf,
    },
}

/// The flags of a running bridge; each also comes from bridge.toml or DARTCADE_<KEY>.
#[derive(Args, Default)]
pub struct RunArgs {
    /// Board Manager base URL (e.g. http://192.168.1.10:3180)
    #[arg(long, default_value = "")]
    pub board_url: String,
    /// Backend URL (e.g. wss://host; default: wss://play.dartca.de/bridge)
    #[arg(long, default_value = "")]
    pub backend_url: String,
    /// Stable bridge identifier (generated if empty)
    #[arg(long, default_value = "")]
    pub bridge_id: String,
    /// Log level: debug, info, warn, error
    #[arg(long, default_value = "")]
    pub log_level: String,
    /// Verbose (debug-level) logging
    #[arg(long)]
    pub verbose: bool,
    /// Bridge authentication token (skips pairing if set)
    #[arg(long, default_value = "")]
    pub token: String,
    /// One-time token from the dashboard's install command (also DARTCADE_INSTALL_TOKEN); the bridge pairs itself with it
    #[arg(long, default_value = "")]
    pub install_token: String,
    /// Directory holding bridge.toml (also DARTCADE_CONFIG_DIR; default: OS user config dir)
    #[arg(long, default_value = "")]
    pub config_dir: String,
    /// Address the big-screen helper connects to (big screen is not ported yet)
    #[arg(long, default_value = "")]
    pub helper_addr: String,
}

fn main() -> ExitCode {
    let cli = Cli::parse();
    match cli.command {
        Some(Command::Version) => {
            println!("{VERSION}");
            ExitCode::SUCCESS
        }
        Some(Command::Replay {
            backend_url: None,
            file,
            ..
        }) => replay::print(&file),
        Some(Command::Replay {
            backend_url: Some(url),
            token,
            file,
        }) => runtime().block_on(replay::send(&url, &token, &file)),
        None => runtime().block_on(run::run(cli.run)),
    }
}

fn runtime() -> tokio::runtime::Runtime {
    tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("tokio runtime")
}

/// The log output: stderr (the console has stdout), at `level`.
pub fn logger(level: &str) -> impl tracing::Subscriber + Send + Sync {
    let level = match level {
        "debug" | "warn" | "error" => level,
        _ => "info",
    };
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::new(format!(
            "{level},hyper=warn,reqwest=warn,tungstenite=warn"
        )))
        .with_writer(std::io::stderr)
        .finish()
}

pub fn init_logging(level: &str) {
    tracing::subscriber::set_global_default(logger(level)).expect("logging set up once");
}
