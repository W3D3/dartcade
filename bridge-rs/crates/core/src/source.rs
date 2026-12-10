//! Where a board's events come from. Board Manager is one source; a vision detector that reads
//! the cameras itself is another. Both emit the same events, so the transport, the backend and
//! the games never know which one ran.

use std::future::Future;

use chrono::{DateTime, Utc};
use dartcade_bridge_schema as schema;
use serde::Serialize;
use tokio::sync::mpsc;

/// One event a source observed, with when it saw the input that caused it.
#[derive(Clone, Debug, PartialEq)]
pub struct Event {
    pub data: EventData,
    pub recv_wall: DateTime<Utc>,
    /// Monotonic nanoseconds; replays of recorded sessions set it, so the differ stays deterministic.
    pub recv_mono_ns: i64,
}

/// The adbridge/v1 events a source emits, one variant per `kind`. Serialises as the envelope's
/// `kind` and `data`.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", content = "data")]
pub enum EventData {
    #[serde(rename = "bm.link")]
    BmLink(schema::BmLinkData),
    #[serde(rename = "bm.frame")]
    BmFrame(schema::BmFrameData),
    #[serde(rename = "board.status")]
    BoardStatus(schema::BoardStatusData),
    #[serde(rename = "board.resync")]
    BoardResync(schema::BoardResyncData),
    #[serde(rename = "visit.opened")]
    VisitOpened(schema::VisitOpenedData),
    #[serde(rename = "dart.detected")]
    DartDetected(schema::DartDetectedData),
    #[serde(rename = "dart.corrected")]
    DartCorrected(schema::DartCorrectedData),
    #[serde(rename = "dart.moved")]
    DartMoved(schema::DartMovedData),
    #[serde(rename = "takeout.started")]
    TakeoutStarted(schema::TakeoutStartedData),
    #[serde(rename = "takeout.finished")]
    TakeoutFinished(schema::TakeoutFinishedData),
    #[serde(rename = "visit.cleared")]
    VisitCleared(schema::VisitClearedData),
    #[serde(rename = "motion")]
    Motion(schema::MotionData),
    #[serde(rename = "motion.state")]
    MotionState(schema::MotionStateData),
}

impl EventData {
    /// The envelope's `kind`.
    pub fn kind(&self) -> &'static str {
        match self {
            Self::BmLink(_) => "bm.link",
            Self::BmFrame(_) => "bm.frame",
            Self::BoardStatus(_) => "board.status",
            Self::BoardResync(_) => "board.resync",
            Self::VisitOpened(_) => "visit.opened",
            Self::DartDetected(_) => "dart.detected",
            Self::DartCorrected(_) => "dart.corrected",
            Self::DartMoved(_) => "dart.moved",
            Self::TakeoutStarted(_) => "takeout.started",
            Self::TakeoutFinished(_) => "takeout.finished",
            Self::VisitCleared(_) => "visit.cleared",
            Self::Motion(_) => "motion",
            Self::MotionState(_) => "motion.state",
        }
    }
}

/// A source of board events: the plug-in point for a dart detector.
///
/// `run` sends event batches (the events one input caused, in order) on `out` until the source
/// runs dry or fails. The bridge stops a source by dropping the future, so `run` holds no state
/// that must outlive it. A send error means the bridge is shutting down: return `Ok(())`.
pub trait EventSource: Send {
    type Error: std::error::Error + Send + Sync + 'static;

    fn run(
        self,
        out: mpsc::Sender<Vec<Event>>,
    ) -> impl Future<Output = Result<(), Self::Error>> + Send;
}
