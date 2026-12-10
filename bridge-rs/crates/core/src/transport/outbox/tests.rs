// Ported from bridge/internal/transport's outbox, seq, ack and persistence tests.

use chrono::{TimeZone, Utc};
use dartcade_bridge_schema as schema;

use super::*;

fn ids(boot: &str) -> Ids {
    Ids {
        bridge_id: "br_1".into(),
        boot_id: boot.into(),
        board_id: "board".into(),
        bm_version: "1.0.7".into(),
    }
}

fn ev(data: EventData) -> Event {
    Event {
        data,
        recv_wall: Utc.with_ymd_and_hms(2026, 1, 1, 10, 0, 0).unwrap(),
        recv_mono_ns: 7,
    }
}

fn frame() -> Event {
    ev(EventData::BmFrame(schema::BmFrameData {
        source: schema::BmFrameDataSource::Ws,
    }))
}

fn motion() -> Event {
    ev(EventData::Motion(schema::MotionData {
        is_dart: false,
        is_hand: false,
        is_stable: true,
        is_takeout_partial: false,
        is_takeout_full: false,
        is_waiting: false,
    }))
}

fn opened() -> Event {
    ev(EventData::VisitOpened(schema::VisitOpenedData {
        visit_id: schema::VisitId("v".into()),
    }))
}

fn dart() -> Event {
    ev(EventData::DartDetected(schema::DartDetectedData {
        visit_id: schema::VisitId("v".into()),
        index: 0,
        source_seq: 0,
        dart: schema::Dart {
            segment: schema::Segment {
                name: "S1".into(),
                number: 1,
                bed: schema::SegmentBed::Single,
                multiplier: 1.try_into().unwrap(),
            },
            score: 1,
            coords: None,
            polar: None,
            bouncer: None,
        },
    }))
}

fn seqs(envs: &[Envelope]) -> Vec<u64> {
    envs.iter().map(|e| e.seq).collect()
}

#[test]
fn seqs_count_up_and_envelopes_carry_the_boot() {
    let mut o = Outbox::new(ids("boot1"), vec![]);
    o.enqueue(vec![frame(), opened()]);
    o.enqueue(vec![frame()]);
    let all = o.unacked();
    assert_eq!(seqs(&all), [1, 2, 3]);
    let e = &all[1];
    assert_eq!(
        (e.v, e.schema.as_str(), e.kind.as_str(), e.boot_id.as_str()),
        (1, "adbridge/1.0", "visit.opened", "boot1")
    );
    assert_eq!(
        (
            e.bridge_id.as_str(),
            e.board_id.as_str(),
            e.bm_version.as_str()
        ),
        ("br_1", "board", "1.0.7")
    );
    assert_eq!(
        (e.recv_wall.as_str(), e.recv_mono_ns),
        ("2026-01-01T10:00:00Z", 7)
    );
    assert_eq!(e.data, serde_json::json!({ "visit_id": "v" }));
}

#[test]
fn dart_events_carry_their_frames_seq_and_send_returns_it() {
    let mut o = Outbox::new(ids("b"), vec![]);
    o.enqueue(vec![frame()]);
    assert_eq!(o.enqueue(vec![frame(), opened(), dart()]), (2, true));
    assert_eq!(o.unacked()[3].data["source_seq"], 2);
    assert_eq!(
        o.enqueue(vec![opened()]),
        (0, true),
        "a batch without bm.frame has no frame seq"
    );
    assert_eq!(
        o.enqueue(vec![frame()]),
        (6, false),
        "telemetry alone is no game data"
    );
}

#[test]
fn an_ack_clears_up_to_its_seq() {
    let mut o = Outbox::new(ids("b"), vec![]);
    o.enqueue(vec![frame(), opened(), frame(), opened()]);
    assert!(o.ack(2, Some("b")), "game data left");
    assert_eq!(seqs(&o.unacked()), [3, 4]);
    assert!(!o.ack(2, Some("b")), "nothing more to clear");
    assert!(
        !o.ack(9, Some("another boot")),
        "an ack for another boot leaves this one's"
    );
    assert_eq!(seqs(&o.unacked()), [3, 4]);
    assert!(o.ack(4, None), "no boot named: this boot's");
    assert!(o.unacked().is_empty());
}

#[test]
fn a_seq_is_never_reused_when_telemetry_is_dropped() {
    let mut o = Outbox::new(ids("b"), vec![]);
    o.enqueue((0..OUTBOX_MAX).map(|_| opened()).collect());
    // Full, and no bm.frame queued to collapse into: dropped, but its seq is spent
    assert_eq!(o.enqueue(vec![frame()]), (1001, false));
    assert_eq!(o.last_seq(), 1000);
    o.enqueue(vec![opened()]);
    assert_eq!(o.last_seq(), 1002);
}

#[test]
fn collapsing_telemetry_keeps_seq_order() {
    let mut o = Outbox::new(ids("b"), vec![]);
    o.enqueue(vec![motion()]);
    o.enqueue((1..OUTBOX_MAX).map(|_| opened()).collect());
    o.enqueue(vec![motion()]);
    let all = o.unacked();
    assert_eq!(
        all.len(),
        OUTBOX_MAX,
        "the old motion was replaced, not added to"
    );
    assert!(
        all.windows(2).all(|w| w[0].seq < w[1].seq),
        "still in seq order"
    );
    assert_eq!(
        (all.last().unwrap().kind.as_str(), all.last().unwrap().seq),
        ("motion", 1001)
    );
    assert_eq!(
        o.enqueue(vec![opened()]),
        (0, true),
        "game data is kept past the limit"
    );
    assert_eq!(o.unacked().len(), OUTBOX_MAX + 1);
}

#[test]
fn backlog_counts_and_dates_the_oldest() {
    let mut o = Outbox::new(ids("b"), vec![]);
    assert_eq!(o.backlog(), (0, None));
    o.enqueue(vec![frame(), opened()]);
    assert_eq!(o.backlog(), (2, Some("2026-01-01T10:00:00Z")));
}

#[test]
fn after_gives_what_a_connection_has_not_sent() {
    let mut o = Outbox::new(ids("b"), vec![]);
    o.enqueue(vec![frame(), opened(), frame()]);
    assert_eq!(seqs(&o.after(1)), [2, 3]);
    assert!(o.after(o.last_seq()).is_empty());
}

#[test]
fn the_outbox_survives_a_restart() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("state/outbox.json");
    let mut first = Outbox::new(ids("boot1"), vec![]);
    first.enqueue(vec![frame(), opened(), motion(), dart()]);
    save_outbox(&path, &first.to_persist()).unwrap();

    let replay = load_outbox(&path);
    assert_eq!(
        replay.iter().map(|e| e.kind.as_str()).collect::<Vec<_>>(),
        ["visit.opened", "dart.detected"],
        "no telemetry in the file"
    );
    let mut second = Outbox::new(ids("boot2"), replay);
    second.enqueue(vec![opened()]);
    let all = second.unacked();
    assert_eq!(
        all.iter()
            .map(|e| (e.boot_id.as_str(), e.seq))
            .collect::<Vec<_>>(),
        [("boot1", 2), ("boot1", 4), ("boot2", 1)]
    );
    assert!(second.ack(4, Some("boot1")));
    assert_eq!(second.unacked().len(), 1);
    assert!(
        second.ack(1, None),
        "no boot named: the earliest still waiting, this boot's now"
    );
    assert!(second.unacked().is_empty());
}

#[test]
fn an_unnamed_ack_goes_to_the_earliest_boot_first() {
    let mut first = Outbox::new(ids("boot1"), vec![]);
    first.enqueue(vec![opened()]);
    let mut o = Outbox::new(ids("boot2"), first.to_persist());
    o.enqueue(vec![opened()]);
    assert!(o.ack(1, None));
    assert_eq!(
        o.unacked()
            .iter()
            .map(|e| e.boot_id.as_str())
            .collect::<Vec<_>>(),
        ["boot2"]
    );
}

#[test]
fn reads_the_go_bridges_outbox_file() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("outbox.json");
    // As the Go bridge writes it (transport/persist.go): an array of envelopes
    std::fs::write(
        &path,
        r#"[{"v":1,"schema":"adbridge/1.0","bridge_id":"br_1","boot_id":"01J0","seq":3,"board_id":"b","bm_version":"1.0.7","recv_wall":"2026-01-01T10:00:00.1Z","recv_mono_ns":5,"kind":"visit.opened","data":{"visit_id":"v"}}]"#,
    )
    .unwrap();
    let envs = load_outbox(&path);
    assert_eq!(
        (envs.len(), envs[0].seq, envs[0].kind.as_str()),
        (1, 3, "visit.opened")
    );
    std::fs::write(&path, "not json").unwrap();
    assert!(
        load_outbox(&path).is_empty(),
        "an unreadable file is left out, not fatal"
    );
    assert!(load_outbox(&dir.path().join("missing.json")).is_empty());
}
