use dartcade_bridge_schema::{BridgeHelloData, DartDetectedData};
use serde_json::{Value, json};

fn roundtrip<T: serde::de::DeserializeOwned + serde::Serialize>(v: Value) {
    let typed: T = serde_json::from_value(v.clone()).expect("parses");
    assert_eq!(
        serde_json::to_value(&typed).unwrap(),
        v,
        "serialises back unchanged"
    );
}

#[test]
fn dart_detected_roundtrips() {
    roundtrip::<DartDetectedData>(json!({
        "visit_id": "01JCZ8X3Q6Y0Z5V7W9R2T4M6N8",
        "index": 0,
        "source_seq": 7,
        "dart": {
            "segment": { "name": "T20", "number": 20, "bed": "Triple", "multiplier": 3 },
            "score": 60,
            "coords": { "x": 0.01, "y": 0.6 },
        },
    }));
}

#[test]
fn bounce_out_without_coords_roundtrips() {
    roundtrip::<DartDetectedData>(json!({
        "visit_id": "01JCZ8X3Q6Y0Z5V7W9R2T4M6N8",
        "index": 2,
        "source_seq": 9,
        "dart": {
            "segment": { "name": "Miss", "number": 0, "bed": "Outside", "multiplier": 0 },
            "score": 0,
            "bouncer": true,
        },
    }));
}

#[test]
fn bridge_hello_roundtrips() {
    roundtrip::<BridgeHelloData>(json!({
        "bridge_version": "v0.21.0",
        "schema": "adbridge/1.0",
        "os": "linux",
        "arch": "arm64",
        "bm_version": "1.0.7",
        "bm_url": "http://127.0.0.1:3180/",
        "updatable": true,
        "level": 2,
    }));
}

#[test]
fn unknown_fields_are_refused() {
    let v = json!({ "visit_id": "x", "index": 0, "source_seq": 1, "extra": true,
        "dart": { "segment": { "name": "S1", "number": 1, "bed": "Single", "multiplier": 1 }, "score": 1 } });
    assert!(serde_json::from_value::<DartDetectedData>(v).is_err());
}

#[test]
fn wrong_schema_const_is_refused() {
    let v = json!({ "bridge_version": "v1.0.0", "schema": "adbridge/2.0", "os": "linux", "arch": "amd64",
        "bm_version": "1.0.7", "bm_url": "http://127.0.0.1:3180/" });
    assert!(serde_json::from_value::<BridgeHelloData>(v).is_err());
}
