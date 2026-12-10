//! The bridge's settings: defaults, then `bridge.toml`, then `DARTCADE_*` variables, then
//! flags. The same keys and file as the Go bridge, so a swapped binary keeps its pairing.

use std::{
    collections::HashMap,
    fs,
    io::Write,
    path::{Path, PathBuf},
};

use tracing::{info, warn};
use url::Url;

pub const DEFAULT_BACKEND_URL: &str = "wss://play.dartca.de/bridge";

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Config {
    pub board_url: String,
    pub backend_url: String,
    pub bridge_id: String,
    pub log_level: String,
    pub token: String,
    /// The one-time token from the install command, swapped for `token` on first start.
    pub install_token: String,
    /// "off" stops `bridge.telemetry` (DARTCADE_BRIDGE_TELEMETRY=off).
    pub bridge_telemetry: String,
}

/// The keys a variable or flag can set.
const KEYS: [&str; 7] = [
    "board_url",
    "backend_url",
    "bridge_id",
    "log_level",
    "token",
    "install_token",
    "bridge_telemetry",
];

/// Builds the config. `overrides` are the flags (key to value; empty values are ignored), `env`
/// looks up a variable, and `path` is where bridge.toml is read and a new bridge_id written back.
pub fn load(
    overrides: &HashMap<&str, String>,
    env: impl Fn(&str) -> Option<String>,
    path: Option<&Path>,
) -> Result<Config, String> {
    let mut values: HashMap<String, String> =
        [("log_level", "info"), ("backend_url", DEFAULT_BACKEND_URL)]
            .into_iter()
            .map(|(k, v)| (k.into(), v.into()))
            .collect();
    if let Some(path) = path.filter(|p| p.exists()) {
        match fs::read_to_string(path)
            .map_err(|e| e.to_string())
            .and_then(|t| toml::from_str::<toml::Table>(&t).map_err(|e| e.to_string()))
        {
            Ok(table) => {
                for (k, v) in table {
                    let v = match v {
                        toml::Value::String(s) => s,
                        other => other.to_string(),
                    };
                    values.insert(k, v);
                }
            }
            Err(err) => warn!(path = %path.display(), err, "could not load config file"),
        }
    }
    for key in KEYS {
        if let Some(v) = env(&format!("DARTCADE_{}", key.to_uppercase())) {
            values.insert(key.into(), v);
        }
    }
    for (k, v) in overrides.iter().filter(|(_, v)| !v.is_empty()) {
        values.insert((*k).into(), v.clone());
    }
    let mut take = |key: &str| values.remove(key).unwrap_or_default();
    let mut cfg = Config {
        board_url: take("board_url"),
        backend_url: take("backend_url"),
        bridge_id: take("bridge_id"),
        log_level: take("log_level"),
        token: take("token"),
        install_token: take("install_token"),
        bridge_telemetry: take("bridge_telemetry"),
    };

    if cfg.board_url.is_empty() {
        return Err("board_url is required (--board-url or DARTCADE_BOARD_URL)".into());
    }
    let mut url = Url::parse(&cfg.backend_url)
        .ok()
        .filter(|u| u.host_str().is_some_and(|h| !h.is_empty()))
        .ok_or_else(|| {
            format!(
                "backend_url {:?} is not a valid URL (want e.g. wss://host/bridge)",
                cfg.backend_url
            )
        })?;
    // A bare host would reach the SPA, which answers the WebSocket dial with 200
    if url.path() == "/" {
        url.set_path("/bridge");
        cfg.backend_url = url.to_string();
    }
    if cfg.bridge_id.is_empty() {
        cfg.bridge_id = format!("br_{}", ulid::Ulid::generate());
        info!(bridge_id = cfg.bridge_id, "generated new bridge_id");
        if let Some(path) = path
            && let Err(err) = set_key(path, "bridge_id", &cfg.bridge_id)
        {
            warn!(path = %path.display(), %err, "could not persist bridge_id");
        }
    }
    Ok(cfg)
}

/// Where bridge.toml lives: in the `--config-dir` flag's directory, else DARTCADE_CONFIG_DIR's,
/// else the OS user config dir under dartcade/.
pub fn file_path(
    dir_override: Option<&str>,
    env: impl Fn(&str) -> Option<String>,
) -> Option<PathBuf> {
    let dir = dir_override
        .filter(|d| !d.is_empty())
        .map(str::to_owned)
        .or_else(|| env("DARTCADE_CONFIG_DIR").filter(|d| !d.is_empty()));
    match dir {
        Some(dir) => Some(Path::new(&dir).join("bridge.toml")),
        None => user_config_dir(&env).map(|d| d.join("dartcade").join("bridge.toml")),
    }
}

/// The OS user config dir, found as Go's os.UserConfigDir finds it.
fn user_config_dir(env: &impl Fn(&str) -> Option<String>) -> Option<PathBuf> {
    let var = |k| env(k).filter(|v: &String| !v.is_empty()).map(PathBuf::from);
    if cfg!(windows) {
        var("AppData")
    } else if cfg!(target_os = "macos") {
        var("HOME").map(|h| h.join("Library/Application Support"))
    } else {
        var("XDG_CONFIG_HOME").or_else(|| var("HOME").map(|h| h.join(".config")))
    }
}

/// Writes `key = "value"` into the TOML file at `path`, replacing the key's line (and dropping
/// duplicates: a repeated key makes the file unparseable) and keeping every other line. The file
/// is replaced atomically and keeps its permissions (0600 for a new one).
pub fn set_key(path: &Path, key: &str, value: &str) -> std::io::Result<()> {
    let dir = path.parent().unwrap_or(Path::new("."));
    fs::create_dir_all(dir)?;
    let (old, perms) = match fs::read_to_string(path) {
        Ok(text) => (text, Some(fs::metadata(path)?.permissions())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => (String::new(), None),
        Err(e) => return Err(e),
    };
    let entry = format!("{key} = {}", toml::Value::String(value.into()));
    let mut written = false;
    let mut lines: Vec<String> = Vec::new();
    for line in old.trim_end_matches('\n').split('\n') {
        if line
            .split_once('=')
            .is_some_and(|(name, _)| name.trim() == key)
        {
            if !written {
                lines.push(entry.clone());
                written = true;
            }
            continue;
        }
        lines.push(line.to_owned());
    }
    if !written {
        lines.push(entry);
    }
    let content = lines.join("\n").trim_start_matches('\n').to_owned() + "\n";
    let mut tmp = tempfile::Builder::new()
        .prefix(".bridge.toml-")
        .tempfile_in(dir)?;
    tmp.write_all(content.as_bytes())?;
    match perms {
        Some(p) => tmp.as_file().set_permissions(p)?,
        None => owner_only(tmp.as_file())?,
    }
    tmp.persist(path).map(drop).map_err(|e| e.error)
}

#[cfg(unix)]
fn owner_only(f: &fs::File) -> std::io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    f.set_permissions(fs::Permissions::from_mode(0o600))
}

#[cfg(not(unix))]
fn owner_only(_: &fs::File) -> std::io::Result<()> {
    Ok(()) // a temp file is private to its user already
}

/// The backend's HTTP origin for the REST API (pairing): the WebSocket URL's scheme mapped to
/// http(s), without path or query (which may carry a token).
pub fn http_base(backend_url: &str) -> String {
    let Ok(u) = Url::parse(backend_url) else {
        return backend_url.to_owned();
    };
    let Some(host) = u.host_str() else {
        return backend_url.to_owned();
    };
    let scheme = match u.scheme() {
        "wss" => "https",
        "ws" => "http",
        s => s,
    };
    match u.port() {
        Some(p) => format!("{scheme}://{host}:{p}"),
        None => format!("{scheme}://{host}"),
    }
}

/// A URL's host:port for display, or the raw string when it doesn't parse.
pub fn host_of(raw: &str) -> String {
    Url::parse(raw)
        .ok()
        .and_then(|u| {
            u.host_str().map(|h| {
                u.port()
                    .map_or_else(|| h.to_owned(), |p| format!("{h}:{p}"))
            })
        })
        .unwrap_or_else(|| raw.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn no_env(_: &str) -> Option<String> {
        None
    }

    fn flags(pairs: &[(&'static str, &str)]) -> HashMap<&'static str, String> {
        pairs.iter().map(|(k, v)| (*k, (*v).to_owned())).collect()
    }

    #[test]
    fn http_base_drops_path_and_query_and_maps_the_scheme() {
        assert_eq!(
            http_base("wss://play.dartca.de/bridge?token=x"),
            "https://play.dartca.de"
        );
        assert_eq!(
            http_base("ws://localhost:3000/bridge"),
            "http://localhost:3000"
        );
        assert_eq!(http_base("not a url"), "not a url");
        assert_eq!(host_of("http://192.168.1.10:3180/x"), "192.168.1.10:3180");
    }

    #[test]
    fn the_file_comes_from_the_flag_then_the_variable_then_the_user_config_dir() {
        let env = |k: &str| match k {
            "DARTCADE_CONFIG_DIR" => Some("/var/lib/dartcade-bridge".into()),
            "HOME" => Some("/home/u".into()),
            "AppData" => Some("C:/Users/u/AppData/Roaming".into()),
            _ => None,
        };
        assert_eq!(
            file_path(Some("/data"), env),
            Some(PathBuf::from("/data/bridge.toml"))
        );
        assert_eq!(
            file_path(None, env),
            Some(PathBuf::from("/var/lib/dartcade-bridge/bridge.toml"))
        );
        let home = |k: &str| (k == "HOME" || k == "AppData").then(|| "/home/u".to_owned());
        assert!(
            file_path(None, home)
                .unwrap()
                .ends_with("dartcade/bridge.toml")
        );
    }

    #[test]
    fn set_key_replaces_the_line_keeps_the_rest_and_the_permissions() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sub/bridge.toml");
        set_key(&path, "token", "first").unwrap();
        fs::write(
            &path,
            "board_url = \"http://b:3180\"\n# a comment\ntoken = \"old\"\ntoken = \"dup\"\n",
        )
        .unwrap();
        set_key(&path, "token", "tok\"en").unwrap();
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            "board_url = \"http://b:3180\"\n# a comment\ntoken = 'tok\"en'\n"
        );
        let cfg = load(&HashMap::new(), no_env, Some(&path)).unwrap();
        assert_eq!(cfg.token, "tok\"en", "what set_key writes reads back");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let fresh = dir.path().join("fresh.toml");
            set_key(&fresh, "a", "b").unwrap();
            assert_eq!(
                fs::metadata(&fresh).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
    }

    #[test]
    fn flags_beat_variables_beat_the_file_beat_the_defaults() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("bridge.toml");
        fs::write(&path, "board_url = \"http://file:3180\"\ntoken = \"file\"\nlog_level = \"warn\"\nbridge_id = \"br_file\"\n").unwrap();
        let env = |k: &str| {
            (k == "DARTCADE_TOKEN" || k == "DARTCADE_INSTALL_TOKEN").then(|| "env".to_owned())
        };
        let cfg = load(
            &flags(&[("board_url", "http://flag:3180"), ("token", "")]),
            env,
            Some(&path),
        )
        .unwrap();
        assert_eq!(cfg.board_url, "http://flag:3180");
        assert_eq!(
            (cfg.token.as_str(), cfg.install_token.as_str()),
            ("env", "env"),
            "an empty flag doesn't override"
        );
        assert_eq!(
            (cfg.log_level.as_str(), cfg.bridge_id.as_str()),
            ("warn", "br_file")
        );
        assert_eq!(cfg.backend_url, DEFAULT_BACKEND_URL);
    }

    #[test]
    fn the_backend_url_gets_the_bridge_path_and_must_be_a_url() {
        let load_with = |backend: &str| {
            load(
                &flags(&[
                    ("board_url", "http://b"),
                    ("backend_url", backend),
                    ("bridge_id", "br_x"),
                ]),
                no_env,
                None,
            )
        };
        assert_eq!(
            load_with("wss://example.com").unwrap().backend_url,
            "wss://example.com/bridge"
        );
        assert_eq!(
            load_with("ws://localhost:3000/").unwrap().backend_url,
            "ws://localhost:3000/bridge"
        );
        assert_eq!(
            load_with("wss://example.com/custom").unwrap().backend_url,
            "wss://example.com/custom"
        );
        assert!(load_with("not a url").is_err());
        assert!(
            load(&HashMap::new(), no_env, None)
                .unwrap_err()
                .contains("board_url is required")
        );
    }

    #[test]
    fn a_new_bridge_id_is_written_back() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("bridge.toml");
        let first = load(&flags(&[("board_url", "http://b")]), no_env, Some(&path)).unwrap();
        assert!(
            first.bridge_id.starts_with("br_") && first.bridge_id.len() == 29,
            "{}",
            first.bridge_id
        );
        assert_eq!(
            load(&flags(&[("board_url", "http://b")]), no_env, Some(&path))
                .unwrap()
                .bridge_id,
            first.bridge_id
        );
    }

    #[test]
    fn reads_the_go_bridges_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("bridge.toml");
        // As the Go bridge writes it (setConfigKey quotes with %q)
        fs::write(&path, "board_url = \"http://127.0.0.1:3180\"\nbridge_id = \"br_01J0ABC\"\ntoken = \"t0k\"\nbridge_telemetry = \"off\"\n").unwrap();
        let cfg = load(&HashMap::new(), no_env, Some(&path)).unwrap();
        assert_eq!(
            (
                cfg.bridge_id.as_str(),
                cfg.token.as_str(),
                cfg.bridge_telemetry.as_str()
            ),
            ("br_01J0ABC", "t0k", "off")
        );
    }
}
