use std::process::Command;

#[test]
fn version_prints_only_the_version() {
    let out = Command::new(env!("CARGO_BIN_EXE_dartcade-bridge"))
        .arg("version")
        .output()
        .unwrap();
    assert!(out.status.success());
    assert_eq!(
        String::from_utf8(out.stdout).unwrap(),
        format!(
            "{}\n",
            option_env!("DARTCADE_BRIDGE_VERSION").unwrap_or("dev")
        )
    );
}

#[test]
fn replay_prints_the_events_of_a_recorded_session() {
    let session = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../../bridge/internal/differ/testdata/first-dart.jsonl"
    );
    let out = Command::new(env!("CARGO_BIN_EXE_dartcade-bridge"))
        .args(["replay", session])
        .output()
        .unwrap();
    assert!(out.status.success());
    let kinds: Vec<String> = String::from_utf8(out.stdout)
        .unwrap()
        .lines()
        .map(|l| {
            serde_json::from_str::<serde_json::Value>(l).unwrap()["kind"]
                .as_str()
                .unwrap()
                .to_owned()
        })
        .collect();
    assert!(
        kinds.contains(&"visit.opened".to_owned()) && kinds.contains(&"dart.detected".to_owned()),
        "{kinds:?}"
    );
}
