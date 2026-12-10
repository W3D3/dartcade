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
