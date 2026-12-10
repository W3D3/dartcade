// Ported from bridge/internal/differ's unit tests; the recorded sessions are the golden tests
// (tests/differ_golden.rs).

use chrono::{DateTime, Duration, TimeZone, Utc};
use dartcade_bridge_schema::SegmentBed;
use serde_json::json;

use super::*;

fn t0() -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 1, 1, 10, 0, 0).unwrap()
}

fn throw(name: &str, number: i64, bed: &str, mult: i64) -> serde_json::Value {
    json!({ "segment": { "name": name, "number": number, "bed": bed, "multiplier": mult } })
}

fn s20() -> serde_json::Value {
    throw("S20", 20, "SingleInner", 1)
}
fn t20() -> serde_json::Value {
    throw("T20", 20, "Triple", 3)
}
fn s5() -> serde_json::Value {
    throw("S5", 5, "SingleInner", 1)
}
fn s1() -> serde_json::Value {
    throw("S1", 1, "SingleInner", 1)
}

fn frame(secs: i64, kind: FrameKind) -> Frame {
    Frame {
        kind,
        recv_wall: t0() + Duration::seconds(secs),
        recv_mono_ns: 0,
    }
}

fn state(secs: i64, status: &str, event: &str, throws: Vec<serde_json::Value>) -> Frame {
    let data = json!({ "connected": true, "running": true, "status": status, "event": event, "numThrows": throws.len(), "throws": throws });
    frame(
        secs,
        FrameKind::Message {
            source: Source::Ws,
            bm_type: "state".into(),
            data,
        },
    )
}

fn motion(secs: i64, data: serde_json::Value) -> Frame {
    frame(
        secs,
        FrameKind::Message {
            source: Source::Ws,
            bm_type: "motion_state".into(),
            data,
        },
    )
}

/// The events the frames cause, without bm.frame and board.status.
fn process(s: &mut State, frames: &[Frame]) -> Vec<EventData> {
    frames
        .iter()
        .flat_map(|f| s.process(f))
        .map(|e| e.data)
        .filter(|d| !matches!(d, EventData::BmFrame(_) | EventData::BoardStatus(_)))
        .collect()
}

fn kinds(evs: &[EventData]) -> Vec<&'static str> {
    evs.iter().map(EventData::kind).collect()
}

fn dart(v: serde_json::Value) -> schema::Dart {
    to_dart(&serde_json::from_value(v).unwrap())
}

#[test]
fn to_dart_scores_and_places_a_dart() {
    let mut v = throw("T20", 20, "Triple", 3);
    v["coords"] = json!({ "x": 0.0, "y": 0.9 });
    let d = dart(v);
    assert_eq!(d.score, 60);
    let p = d.polar.unwrap();
    assert!(
        (p.r - 0.9).abs() < 1e-9 && (p.theta_deg - 90.0).abs() < 1e-3,
        "{p:?}"
    );
}

#[test]
fn to_dart_gives_no_position_for_a_bounce_out_or_a_miss_on_the_board() {
    let mut bounce = throw("Miss", 0, "Outside", 0);
    bounce["bouncer"] = json!(true);
    bounce["coords"] = json!({ "x": 0, "y": 0 });
    let d = dart(bounce);
    assert_eq!(
        (d.score, d.bouncer, d.coords, d.polar),
        (0, Some(true), None, None)
    );
    let mut miss = throw("Miss", 0, "Outside", 0);
    miss["coords"] = json!({ "x": 0.3, "y": 0.2 });
    let d = dart(miss);
    assert_eq!((d.coords, d.polar), (None, None));
}

#[test]
fn to_dart_keeps_a_near_miss_beyond_the_wire() {
    let mut v = throw("M17", 17, "Outside", 0);
    v["coords"] = json!({ "x": 1.052, "y": 0.431 });
    let d = dart(v);
    assert_eq!(d.score, 0);
    assert!(d.coords.is_some() && d.polar.unwrap().r > 1.0);
}

#[test]
fn to_dart_folds_theta_onto_the_schema_range() {
    let at = |x: f64, y: f64| {
        let mut v = throw("S6", 6, "SingleInner", 1);
        v["coords"] = json!({ "x": x, "y": y });
        dart(v).polar.unwrap().theta_deg
    };
    assert!(at(0.5, 0.0).abs() < 1e-3);
    assert!(
        (at(-0.5, 0.0) + 180.0).abs() < 1e-3,
        "atan2(+0, -x) is +180, folded to -180"
    );
    assert_eq!(dart(throw("25", 25, "Single", 1)).score, 25);
    assert_eq!(
        dart(throw("25", 25, "Single", 1)).segment.bed,
        SegmentBed::Single
    );
}

#[test]
fn throws_shrinking_to_non_zero_emit_nothing() {
    let mut s = State::default();
    process(
        &mut s,
        &[state(0, "Throw", "Throw detected", vec![s20(), s5(), s1()])],
    );
    let id = s.visit.clone().unwrap();
    assert!(
        process(
            &mut s,
            &[state(1, "Takeout", "Throw detected", vec![s20()])]
        )
        .is_empty()
    );
    assert_eq!(
        s.visit.as_ref(),
        Some(&id),
        "the visit stays open after a partial takeout"
    );
    assert_eq!(s.prev_throws.len(), 1);
    let evs = process(&mut s, &[state(2, "Throw", "Takeout finished", vec![])]);
    assert!(
        matches!(&evs[..], [EventData::VisitCleared(d)] if d.visit_id == id),
        "{evs:?}"
    );
}

#[test]
fn a_rescored_dart_left_on_the_board_is_a_correction() {
    let mut s = State::default();
    process(
        &mut s,
        &[state(0, "Throw", "Throw detected", vec![s20(), s5()])],
    );
    let evs = process(&mut s, &[state(1, "Throw", "Throw detected", vec![t20()])]);
    assert!(
        matches!(&evs[..], [EventData::DartCorrected(d)] if d.index == 0 && d.dart.score == 60),
        "{evs:?}"
    );
}

#[test]
fn a_changed_multiplier_alone_is_a_correction() {
    let mut s = State::default();
    process(&mut s, &[state(0, "Throw", "Throw detected", vec![s20()])]);
    let evs = process(
        &mut s,
        &[state(
            1,
            "Throw",
            "Throw detected",
            vec![throw("S20", 20, "SingleInner", 2)],
        )],
    );
    assert!(
        matches!(&evs[..], [EventData::DartCorrected(d)] if d.dart.score == 40 && d.previous.score == 20),
        "{evs:?}"
    );
}

#[test]
fn jitter_below_epsilon_emits_nothing() {
    let (mut a, mut b) = (s20(), s20());
    a["coords"] = json!({ "x": 0, "y": 0.5 });
    b["coords"] = json!({ "x": 0.01, "y": 0.5 });
    let mut s = State::default();
    process(&mut s, &[state(0, "Throw", "Throw detected", vec![a])]);
    assert!(process(&mut s, &[state(1, "Throw", "Throw detected", vec![b])]).is_empty());
}

#[test]
fn a_resync_mid_visit_opens_a_visit_id() {
    let mut s = State::default();
    let evs = process(
        &mut s,
        &[
            frame(0, FrameKind::Connect),
            state(1, "Throw", "Throw detected", vec![s20()]),
        ],
    );
    assert_eq!(kinds(&evs), ["bm.link", "board.resync"]);
    let id = s
        .visit
        .clone()
        .expect("a visit id after a resync with a dart on the board");
    let evs = process(
        &mut s,
        &[
            state(2, "Throw", "Throw detected", vec![s20(), s5()]),
            motion(3, json!({ "isHand": true })),
            state(
                4,
                "Takeout in progress",
                "Takeout started",
                vec![s20(), s5()],
            ),
            state(5, "Throw", "Takeout finished", vec![]),
        ],
    );
    assert_eq!(
        kinds(&evs),
        [
            "dart.detected",
            "takeout.started",
            "motion",
            "motion.state",
            "takeout.finished"
        ]
    );
    assert!(matches!(&evs[0], EventData::DartDetected(d) if d.visit_id == id && d.index == 1));
    assert!(matches!(&evs[1], EventData::TakeoutStarted(d) if d.visit_id == id));
    assert!(
        matches!(&evs[4], EventData::TakeoutFinished(d) if d.visit_id == id && d.duration_ms == 2000)
    );
}

#[test]
fn a_reset_after_a_resync_clears_that_visit() {
    let mut s = State::default();
    process(
        &mut s,
        &[
            frame(0, FrameKind::Connect),
            state(1, "Throw", "Throw detected", vec![s20()]),
        ],
    );
    let id = s.visit.clone().unwrap();
    let evs = process(&mut s, &[state(2, "Throw", "Manual reset", vec![])]);
    assert!(
        matches!(&evs[..], [EventData::VisitCleared(d)] if d.visit_id == id && d.reason == VisitClearedDataReason::ManualReset)
    );
    assert!(s.visit.is_none());
}

#[test]
fn a_resync_on_an_empty_board_has_no_visit() {
    let mut s = State::default();
    let evs = process(
        &mut s,
        &[
            frame(0, FrameKind::Connect),
            state(1, "Throw", "Takeout finished", vec![]),
        ],
    );
    assert_eq!(kinds(&evs), ["bm.link", "board.resync"]);
    assert!(s.visit.is_none() && s.takeout_since.is_none());
    let evs = process(&mut s, &[state(2, "Throw", "Throw detected", vec![s20()])]);
    assert_eq!(kinds(&evs), ["visit.opened", "dart.detected"]);
}

#[test]
fn a_reconnect_diffs_against_the_darts_already_seen() {
    let mut s = State::default();
    process(
        &mut s,
        &[
            frame(0, FrameKind::Connect),
            state(1, "Throw", "Throw detected", vec![]),
            state(2, "Throw", "Throw detected", vec![s20()]),
            state(3, "Throw", "Throw detected", vec![s20(), s5()]),
        ],
    );
    let id = s.visit.clone().unwrap();
    let evs = process(
        &mut s,
        &[
            frame(4, FrameKind::Disconnect),
            frame(5, FrameKind::Reconnect { gap_ms: 1000 }),
            state(5, "Throw", "Throw detected", vec![s20(), s5()]),
            state(6, "Takeout", "Throw detected", vec![s20(), s5(), s1()]),
        ],
    );
    assert_eq!(kinds(&evs), ["bm.link", "bm.link", "dart.detected"]);
    assert!(matches!(&evs[2], EventData::DartDetected(d) if d.visit_id == id && d.index == 2));
}

#[test]
fn a_reconnect_diffs_what_happened_in_the_gap() {
    let mut open = State::default();
    process(
        &mut open,
        &[
            frame(0, FrameKind::Connect),
            state(0, "Throw", "Throw detected", vec![]),
            state(1, "Throw", "Throw detected", vec![s20()]),
        ],
    );
    let reconnect = frame(2, FrameKind::Reconnect { gap_ms: 1000 });
    let mut s = open.clone();
    let evs = process(
        &mut s,
        &[
            reconnect.clone(),
            state(3, "Takeout", "Throw detected", vec![s20(), s5(), s1()]),
        ],
    );
    assert_eq!(kinds(&evs), ["bm.link", "dart.detected", "dart.detected"]);
    let mut s = open;
    let evs = process(
        &mut s,
        &[reconnect, state(3, "Throw", "Takeout finished", vec![])],
    );
    assert_eq!(kinds(&evs), ["bm.link", "visit.cleared"]);
    assert!(s.visit.is_none());
}

#[test]
fn a_reconnect_with_a_changed_dart_resyncs_in_a_fresh_visit() {
    let mut s = State::default();
    process(
        &mut s,
        &[
            frame(0, FrameKind::Connect),
            state(0, "Throw", "Throw detected", vec![]),
            state(1, "Throw", "Throw detected", vec![s20(), s5()]),
        ],
    );
    let before = s.visit.clone();
    let evs = process(
        &mut s,
        &[
            frame(2, FrameKind::Reconnect { gap_ms: 1000 }),
            state(3, "Throw", "Throw detected", vec![t20()]),
        ],
    );
    assert_eq!(kinds(&evs), ["bm.link", "board.resync"]);
    assert!(s.visit.is_some() && s.visit != before);
    // Only the first state frame after the reconnect is checked
    let evs = process(&mut s, &[state(4, "Throw", "Throw detected", vec![s5()])]);
    assert_eq!(kinds(&evs), ["dart.corrected"]);
}

#[test]
fn the_motion_state_is_sent_again_after_a_reconnect() {
    let mut s = State::default();
    let stable = motion(0, json!({ "isStable": true }));
    let count = |evs: Vec<EventData>| {
        evs.iter()
            .filter(|e| matches!(e, EventData::MotionState(_)))
            .count()
    };
    assert_eq!(count(process(&mut s, std::slice::from_ref(&stable))), 1);
    assert_eq!(
        count(process(&mut s, std::slice::from_ref(&stable))),
        0,
        "unchanged: not sent"
    );
    assert!(s.replay_motion().is_some());
    process(
        &mut s,
        &[
            frame(1, FrameKind::Disconnect),
            frame(2, FrameKind::Reconnect { gap_ms: 0 }),
        ],
    );
    assert!(s.replay_motion().is_none());
    assert_eq!(count(process(&mut s, &[stable])), 1);
}

#[test]
fn an_unreadable_state_frame_emits_nothing() {
    let mut s = State::default();
    let bad = frame(
        0,
        FrameKind::Message {
            source: Source::Ws,
            bm_type: "state".into(),
            data: json!({ "throws": "no" }),
        },
    );
    assert!(s.process(&bad).is_empty());
    let other = frame(
        0,
        FrameKind::Message {
            source: Source::Poll,
            bm_type: "config".into(),
            data: json!({}),
        },
    );
    assert!(
        matches!(&s.process(&other)[..], [Event { data: EventData::BmFrame(f), .. }] if f.source == BmFrameDataSource::Poll)
    );
}

#[test]
fn motion_state_follows_the_flags_priority() {
    let m = |v: serde_json::Value| motion_state(serde_json::from_value(v).unwrap());
    let all = json!({ "isTakeoutFull": true, "isTakeoutPartial": true, "isHand": true, "isDart": true, "isWaiting": true });
    assert_eq!(
        m(all),
        schema::MotionStateData {
            state: MState::Takeout,
            takeout: Some(MotionStateDataTakeout::Full)
        }
    );
    let partial = m(json!({ "isTakeoutPartial": true, "isHand": true }));
    assert_eq!(partial.takeout, Some(MotionStateDataTakeout::Partial));
    assert_eq!(
        m(json!({ "isHand": true, "isDart": true, "isWaiting": true })).state,
        MState::Hand
    );
    assert_eq!(
        m(json!({ "isDart": true, "isWaiting": true })).state,
        MState::Dart
    );
    assert_eq!(
        m(json!({ "isWaiting": true, "isStable": true })).state,
        MState::Waiting
    );
    assert_eq!(m(json!({})).state, MState::Stable);
}
