//! The bridge itself: reach the board, get a token, then keep the board's events flowing to
//! the backend until stopped.

use std::{
    collections::HashMap,
    process::ExitCode,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use dartcade_bridge_core::{
    bm::{self, BmSource},
    config::{self, Config},
    forward::forward,
    pairing::{self, ExchangeError},
    source::EventSource,
    transport::{self, Hooks, Ids, Transport},
};
use serde_json::Value;
use tokio::sync::{Notify, mpsc};
use tracing::{debug, error, warn};

use crate::{RunArgs, VERSION, console::Console, init_logging, logger};

struct BridgeHooks {
    bm_linked: Arc<AtomicBool>,
    connected: Notify,
}

impl Hooks for BridgeHooks {
    fn bm_up(&self) -> Option<bool> {
        Some(self.bm_linked.load(Ordering::Acquire))
    }
    fn on_connect(&self) {
        self.connected.notify_one();
    }
    fn on_message(&self, kind: &str, _: Value) {
        debug!(kind, "backend command not handled by this bridge yet");
    }
}

pub async fn run(args: RunArgs) -> ExitCode {
    let env = |k: &str| std::env::var(k).ok();
    let path = config::file_path(Some(&args.config_dir), env);
    let flags: HashMap<&str, String> = [
        ("board_url", args.board_url),
        ("backend_url", args.backend_url),
        ("bridge_id", args.bridge_id),
        ("log_level", args.log_level),
        ("token", args.token),
        ("install_token", args.install_token),
    ]
    .into_iter()
    .collect();
    // The config's own warnings are logged at info; its log level applies from then on
    let loaded = tracing::subscriber::with_default(logger("info"), || {
        config::load(&flags, env, path.as_deref())
    });
    let mut cfg = match loaded {
        Ok(c) => c,
        Err(err) => {
            eprintln!("config error: {err}");
            return ExitCode::FAILURE;
        }
    };
    init_logging(if args.verbose {
        "debug"
    } else {
        &cfg.log_level
    });
    let console = Console::new();
    console.banner(VERSION);

    let client =
        match tokio::time::timeout(Duration::from_secs(30), bm::Client::connect(&cfg.board_url))
            .await
        {
            Ok(Ok(c)) => Arc::new(c),
            failed => {
                console.board_unreachable(&cfg.board_url);
                let err = match failed {
                    Ok(Err(err)) => err,
                    _ => "timed out".to_owned(),
                };
                error!(err, "Board Manager init failed");
                return ExitCode::FAILURE;
            }
        };
    console.board_found(
        &config::host_of(&cfg.board_url),
        client.info().cameras.count,
    );

    if !ensure_token(&mut cfg, path.as_deref(), &console).await {
        return ExitCode::FAILURE;
    }

    let info = client.info().clone();
    let mut tcfg = transport::Config::new(cfg.backend_url.clone(), cfg.token.clone());
    tcfg.bridge_version = VERSION.into();
    tcfg.bm_version = info.bm_version.clone();
    tcfg.bm_url = bm::reachable(&cfg.board_url, &cfg.backend_url);
    tcfg.outbox_path = path
        .as_deref()
        .and_then(|p| p.parent())
        .map(|d| d.join("outbox.json"));
    let ids = Ids {
        bridge_id: cfg.bridge_id.clone(),
        boot_id: ulid::Ulid::generate().to_string(),
        board_id: info.board_id,
        bm_version: info.bm_version,
    };
    let transport = Transport::new(tcfg, ids);
    let hooks = BridgeHooks {
        bm_linked: client.linked(),
        connected: Notify::new(),
    };
    let (tx, rx) = mpsc::channel(256);

    tokio::select! {
        () = transport.run(&hooks) => {}
        _ = BmSource(client).run(tx) => warn!("Board Manager source stopped"),
        () = forward(&transport, rx, &hooks.connected) => {}
        _ = tokio::signal::ctrl_c() => {}
    }
    tracing::info!("shutting down");
    ExitCode::SUCCESS
}

/// Gets the bridge a token if it has none: the install token first (single use, so a saved
/// token wins and a leftover install token is ignored), then a pairing code. A new token is
/// written to bridge.toml. False when the bridge can't go on.
async fn ensure_token(cfg: &mut Config, path: Option<&std::path::Path>, console: &Console) -> bool {
    if !cfg.token.is_empty() {
        return true;
    }
    let http = reqwest::Client::new();
    let base = config::http_base(&cfg.backend_url);
    let exchanged = match cfg.install_token.as_str() {
        "" => None,
        install => match pairing::exchange_install_token(&http, &base, install).await {
            Ok(token) => Some(token),
            Err(ExchangeError::Refused) => {
                warn!(
                    "the install token was already used or has expired, falling back to a pairing code; get a new command from the dashboard to skip it"
                );
                None
            }
            Err(ExchangeError::Failed(err)) => {
                error!(err, "install token exchange failed");
                return false;
            }
        },
    };
    cfg.token = match exchanged {
        Some(token) => token,
        None => pairing::pair(&http, &base, console).await,
    };
    if let Some(path) = path
        && let Err(err) = config::set_key(path, "token", &cfg.token)
    {
        warn!(path = %path.display(), %err, "could not persist the token, the bridge will pair again on restart");
    }
    console.paired();
    true
}
