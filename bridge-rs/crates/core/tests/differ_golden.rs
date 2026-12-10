//! The Rust differ must emit what the Go differ emits for every recorded Board Manager session.
//! The expected events are `bridge replay`'s output, written by scripts/gen-golden.sh.

use std::{collections::HashMap, fs, path::Path};

use dartcade_bridge_core::{bm, differ};
use serde_json::Value;

fn repo() -> &'static Path {
    Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../../.."))
}

/// What the Rust differ emits for a session, as replay prints it: one {kind, data} per event,
/// with visit ids numbered by first appearance as gen-golden.sh does.
fn replay(session: &Path) -> Vec<Value> {
    let mut s = differ::State::default();
    let mut ids = HashMap::new();
    fs::read_to_string(session)
        .unwrap()
        .lines()
        .filter(|l| !l.trim().is_empty())
        .filter_map(|l| bm::parse_recorded(l).ok().flatten())
        .flat_map(|f| s.process(&f))
        .map(|ev| {
            let mut v = serde_json::to_value(&ev.data).unwrap();
            assert_eq!(
                v["kind"],
                ev.data.kind(),
                "EventData::kind matches its serde tag"
            );
            number_visits(&mut v, &mut ids);
            v
        })
        .collect()
}

fn number_visits(v: &mut Value, ids: &mut HashMap<String, String>) {
    match v {
        Value::String(s) if s.len() == 26 && s.parse::<ulid::Ulid>().is_ok() => {
            let n = ids.len() + 1;
            *s = ids
                .entry(s.clone())
                .or_insert_with(|| format!("visit-{n}"))
                .clone();
        }
        Value::Array(a) => a.iter_mut().for_each(|v| number_visits(v, ids)),
        Value::Object(o) => o.values_mut().for_each(|v| number_visits(v, ids)),
        _ => {}
    }
}

/// Equal, with numbers compared as f64 within 1e-12: Go and Rust may print 0 and 0.0 differently,
/// and Go's pure-Go atan2 may differ from libm's in the last bit.
fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => {
            (x.as_f64().unwrap() - y.as_f64().unwrap()).abs() <= 1e-12
        }
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(x, y)| same(x, y))
        }
        (Value::Object(x), Value::Object(y)) => {
            // Go's generated MotionData (additionalProperties allowed) sends a stray
            // "AdditionalProperties": null, which the backend drops; the Rust types don't send it
            let y: Vec<_> = y
                .iter()
                .filter(|(k, v)| !(*k == "AdditionalProperties" && v.is_null()))
                .collect();
            x.len() == y.len() && y.iter().all(|(k, w)| x.get(*k).is_some_and(|v| same(v, w)))
        }
        _ => a == b,
    }
}

#[test]
fn rust_differ_matches_go_on_every_recorded_session() {
    let golden = repo().join("bridge-rs/crates/core/tests/golden");
    let mut sessions: Vec<_> = ["bridge/internal/differ/testdata", "fixtures"]
        .iter()
        .flat_map(|d| fs::read_dir(repo().join(d)).unwrap())
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|e| e == "jsonl"))
        .collect();
    sessions.sort();
    assert!(sessions.len() >= 21, "found {} sessions", sessions.len());

    for session in sessions {
        let name = session.file_stem().unwrap().to_str().unwrap();
        let want: Vec<Value> = fs::read_to_string(golden.join(format!("{name}.events.jsonl")))
            .unwrap_or_else(|e| panic!("{name}: no golden file ({e}): run scripts/gen-golden.sh"))
            .lines()
            .map(|l| serde_json::from_str(l).unwrap())
            .collect();
        let got = replay(&session);
        for (i, (g, w)) in got.iter().zip(&want).enumerate() {
            assert!(
                same(g, w),
                "{name}: event {i} differs\n rust: {g}\n   go: {w}"
            );
        }
        assert_eq!(got.len(), want.len(), "{name}: event count");
    }
}
