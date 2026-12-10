use chrono::{DateTime, Utc};
use dartcade_bridge_schema::{SegmentBed, SegmentMultiplier};
use serde::Deserialize;

/// One frame from Board Manager's client, or a synthetic one about the link itself.
#[derive(Clone, Debug, PartialEq)]
pub struct Frame {
    pub kind: FrameKind,
    pub recv_wall: DateTime<Utc>,
    pub recv_mono_ns: i64,
}

#[derive(Clone, Debug, PartialEq)]
pub enum FrameKind {
    Connect,
    Reconnect {
        gap_ms: i64,
    },
    Disconnect,
    /// A frame from the events socket, or a `state` read by polling.
    Message {
        source: Source,
        bm_type: String,
        data: serde_json::Value,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Source {
    Ws,
    Poll,
}

// The status and event wording the differ acts on: Board Manager 1's, which Board Manager 2's
// camelCase values are converted to (State's Deserialize).
pub const STATUS_TAKEOUT_IN_PROGRESS: &str = "Takeout in progress";
pub const EVENT_TAKEOUT_STARTED: &str = "Takeout started";
pub const EVENT_MANUAL_RESET: &str = "Manual reset";

/// The payload of a Board Manager `state` frame, in either Board Manager's format.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(from = "RawState")]
pub struct State {
    pub connected: bool,
    pub event: String,
    pub num_throws: usize,
    pub running: bool,
    pub status: String,
    pub throws: Vec<Throw>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawState {
    #[serde(default)]
    connected: bool,
    #[serde(default)]
    event: String,
    num_throws: Option<usize>,
    #[serde(default)]
    running: bool,
    #[serde(default)]
    status: String,
    #[serde(default)]
    throws: Vec<Throw>,
}

impl From<RawState> for State {
    // Board Manager 2 camelCases the status and event ("throwDetected") and drops numThrows;
    // they are turned back into the 1.x wording ("Throw detected") the differ and backend know.
    fn from(r: RawState) -> Self {
        State {
            connected: r.connected,
            event: sentence_case(&r.event),
            num_throws: r.num_throws.unwrap_or(r.throws.len()),
            running: r.running,
            status: sentence_case(&r.status),
            throws: r.throws,
        }
    }
}

/// "takeoutInProgress" becomes "Takeout in progress"; 1.x wording passes through.
fn sentence_case(s: &str) -> String {
    if s.contains(' ') {
        return s.to_owned();
    }
    let mut out = String::with_capacity(s.len() + 4);
    for (i, c) in s.chars().enumerate() {
        if i == 0 {
            out.extend(c.to_uppercase());
        } else if c.is_uppercase() {
            out.push(' ');
            out.extend(c.to_lowercase());
        } else {
            out.push(c);
        }
    }
    out
}

/// One dart in a state frame. The bed and multiplier are checked against the schema here: a
/// throw Board Manager describes outside of it fails the frame, which the differ then skips.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(try_from = "RawThrow")]
pub struct Throw {
    pub segment: Segment,
    pub coords: Option<Coords>,
    pub bouncer: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Segment {
    pub name: String,
    pub number: i64,
    pub bed: SegmentBed,
    pub multiplier: SegmentMultiplier,
}

#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
pub struct Coords {
    pub x: f64,
    pub y: f64,
}

// 1.x nests segment and coords; Board Manager 2 flattens them (segmentName, segmentNumber, bed,
// multiplier, coordsX, coordsY) and may camelCase the bed ("singleInner") in either shape.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawThrow {
    #[serde(default)]
    segment: RawSegment,
    coords: Option<Coords>,
    #[serde(default)]
    bouncer: bool,
    #[serde(default)]
    segment_name: String,
    #[serde(default)]
    segment_number: i64,
    #[serde(default)]
    bed: String,
    #[serde(default)]
    multiplier: i64,
    coords_x: Option<f64>,
    coords_y: Option<f64>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct RawSegment {
    name: String,
    number: i64,
    bed: String,
    multiplier: i64,
}

impl TryFrom<RawThrow> for Throw {
    type Error = String;

    fn try_from(r: RawThrow) -> Result<Self, String> {
        let seg = if r.segment_name.is_empty() {
            r.segment
        } else {
            RawSegment {
                name: r.segment_name,
                number: r.segment_number,
                bed: r.bed,
                multiplier: r.multiplier,
            }
        };
        let coords = match (r.coords_x, r.coords_y) {
            (Some(x), Some(y)) => Some(Coords { x, y }),
            _ => r.coords,
        };
        Ok(Throw {
            segment: Segment {
                bed: upper_first(&seg.bed)
                    .parse()
                    .map_err(|_| format!("unknown bed {:?}", seg.bed))?,
                multiplier: seg
                    .multiplier
                    .try_into()
                    .map_err(|_| format!("unknown multiplier {}", seg.multiplier))?,
                name: seg.name,
                number: seg.number,
            },
            coords,
            bouncer: r.bouncer,
        })
    }
}

fn upper_first(s: &str) -> String {
    let mut c = s.chars();
    c.next()
        .map_or_else(String::new, |f| f.to_uppercase().chain(c).collect())
}

/// The payload of a Board Manager `motion_state` frame.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Motion {
    pub is_dart: bool,
    pub is_hand: bool,
    pub is_stable: bool,
    pub is_takeout_partial: bool,
    pub is_takeout_full: bool,
    pub is_waiting: bool,
}

/// One line of a recorded Board Manager session (the recorder's JSONL, `replay` and the tests).
/// `Ok(None)` for lines that carry no frame (startup_version, startup_config, marker, unknown).
pub fn parse_recorded(line: &str) -> Result<Option<Frame>, String> {
    #[derive(Deserialize)]
    struct Line {
        kind: String,
        #[serde(default)]
        bm_type: String,
        #[serde(default)]
        data: serde_json::Value,
        recv_wall: String,
        #[serde(default)]
        recv_mono_ns: i64,
        #[serde(default)]
        gap_ms: i64,
    }
    let l: Line = serde_json::from_str(line).map_err(|e| format!("parse recorder line: {e}"))?;
    let recv_wall = DateTime::parse_from_rfc3339(&l.recv_wall)
        .map_err(|e| format!("parse recv_wall {:?}: {e}", l.recv_wall))?
        .with_timezone(&Utc);
    let kind = match l.kind.as_str() {
        "connect" => FrameKind::Connect,
        "reconnect" => FrameKind::Reconnect { gap_ms: l.gap_ms },
        "disconnect" => FrameKind::Disconnect,
        "ws_frame" => FrameKind::Message {
            source: Source::Ws,
            bm_type: l.bm_type,
            data: l.data,
        },
        "poll" => FrameKind::Message {
            source: Source::Poll,
            bm_type: "state".into(),
            data: l.data,
        },
        _ => return Ok(None),
    };
    Ok(Some(Frame {
        kind,
        recv_wall,
        recv_mono_ns: l.recv_mono_ns,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_board_manager_2_state() {
        let s: State = serde_json::from_value(json!({"connected":true,"event":"throwDetected","running":true,"status":"takeoutInProgress","throws":[
            {"bed":"singleInner","bouncer":false,"coordsX":-0.04,"coordsY":0.46,"multiplier":1,"segmentName":"S20","segmentNumber":20}]}))
        .unwrap();
        assert_eq!(s.event, "Throw detected");
        assert_eq!(s.status, "Takeout in progress");
        assert_eq!(s.num_throws, 1);
        let t = &s.throws[0];
        assert_eq!(
            (
                t.segment.name.as_str(),
                t.segment.number,
                t.segment.bed,
                *t.segment.multiplier
            ),
            ("S20", 20, SegmentBed::SingleInner, 1)
        );
        assert_eq!(t.coords, Some(Coords { x: -0.04, y: 0.46 }));
    }

    #[test]
    fn reads_board_manager_2_beds_flat_and_nested() {
        for (bm2, want) in [
            ("singleInner", SegmentBed::SingleInner),
            ("singleOuter", SegmentBed::SingleOuter),
            ("single", SegmentBed::Single),
            ("double", SegmentBed::Double),
            ("triple", SegmentBed::Triple),
            ("outside", SegmentBed::Outside),
        ] {
            let flat: Throw = serde_json::from_value(
                json!({"bed":bm2,"multiplier":1,"segmentName":"S20","segmentNumber":20}),
            )
            .unwrap();
            assert_eq!(flat.segment.bed, want, "flat {bm2}");
            let nested: Throw = serde_json::from_value(
                json!({"segment":{"bed":bm2,"multiplier":1,"name":"S20","number":20}}),
            )
            .unwrap();
            assert_eq!(nested.segment.bed, want, "nested {bm2}");
        }
    }

    #[test]
    fn reads_board_manager_1_state() {
        let s: State = serde_json::from_value(json!({"event":"Manual reset","numThrows":1,"status":"Throw",
            "throws":[{"coords":{"x":0,"y":0.5},"segment":{"bed":"SingleInner","multiplier":1,"name":"S20","number":20}}]}))
        .unwrap();
        assert_eq!(
            (s.event.as_str(), s.status.as_str(), s.num_throws),
            ("Manual reset", "Throw", 1)
        );
        assert_eq!(s.throws[0].segment.number, 20);
        assert_eq!(s.throws[0].coords, Some(Coords { x: 0.0, y: 0.5 }));
    }

    #[test]
    fn refuses_a_bed_outside_the_schema() {
        assert!(
            serde_json::from_value::<Throw>(
                json!({"segment":{"bed":"Rim","multiplier":1,"name":"S20","number":20}})
            )
            .is_err()
        );
        assert!(
            serde_json::from_value::<Throw>(
                json!({"segment":{"bed":"Single","multiplier":4,"name":"S20","number":20}})
            )
            .is_err()
        );
    }

    #[test]
    fn parses_recorded_lines() {
        let f = parse_recorded(r#"{"kind":"reconnect","recv_wall":"2026-01-01T10:00:00.123456789Z","recv_mono_ns":5,"gap_ms":1500}"#)
            .unwrap()
            .unwrap();
        assert_eq!(f.kind, FrameKind::Reconnect { gap_ms: 1500 });
        assert_eq!(f.recv_wall.timestamp_subsec_nanos(), 123_456_789);
        let p = parse_recorded(
            r#"{"kind":"poll","data":{"throws":[]},"recv_wall":"2026-01-01T10:00:00Z"}"#,
        )
        .unwrap()
        .unwrap();
        assert!(
            matches!(p.kind, FrameKind::Message { source: Source::Poll, ref bm_type, .. } if bm_type == "state")
        );
        assert_eq!(
            parse_recorded(r#"{"kind":"startup_version","recv_wall":"2026-01-01T10:00:00Z"}"#),
            Ok(None)
        );
        assert!(parse_recorded(r#"{"kind":"connect","recv_wall":"yesterday"}"#).is_err());
    }
}
