//! Turns Board Manager's state snapshots into adbridge/v1 events (`schema/diff-rules.md`). A pure
//! fold: the same frames from the same state give the same events, which the golden tests check
//! against the Go bridge's differ.

use chrono::{DateTime, Utc};
use dartcade_bridge_schema as schema;
use schema::{
    BmFrameDataSource, MotionStateDataState as MState, MotionStateDataTakeout, SegmentBed,
    TakeoutFinishedDataTrigger, TakeoutStartedDataTrigger, VisitClearedDataReason, VisitId,
};
use serde::Deserialize;

use crate::bm::{self, Frame, FrameKind, Source};
use crate::source::{Event, EventData};

/// A dart moving further than this (in normalised board units) is a `dart.moved`.
const MOVE_EPSILON: f64 = 0.02;

/// What the differ remembers between frames.
#[derive(Clone, Debug, Default)]
pub struct State {
    prev_throws: Vec<bm::Throw>,
    /// The open visit; none between a takeout (or clear) and the next dart.
    visit: Option<VisitId>,
    /// When the takeout of the open visit began; none when no takeout is under way.
    takeout_since: Option<DateTime<Utc>>,
    expect_resync: bool,
    /// The next state frame is the first since a Board Manager reconnect.
    reconnected: bool,
    prev_status: String,
    prev_event: String,
    prev_running: bool,
    /// The last motion state sent and its event, for `replay_motion`. None: nothing sent since
    /// the start or the last disconnect.
    motion: Option<(schema::MotionStateData, Event)>,
}

impl State {
    /// Applies one frame and returns the events it causes. Every ws or poll frame starts with
    /// `bm.frame`, so the transport can give the events after it their `source_seq`.
    pub fn process(&mut self, frame: &Frame) -> Vec<Event> {
        let at = |data| Event {
            data,
            recv_wall: frame.recv_wall,
            recv_mono_ns: frame.recv_mono_ns,
        };
        match &frame.kind {
            FrameKind::Connect => {
                self.expect_resync = true;
                vec![at(EventData::BmLink(schema::BmLinkData {
                    up: true,
                    reason: None,
                }))]
            }
            FrameKind::Reconnect { .. } => {
                self.reconnected = true;
                vec![at(EventData::BmLink(schema::BmLinkData {
                    up: true,
                    reason: None,
                }))]
            }
            FrameKind::Disconnect => {
                // The backend forgets the motion state with the link, so the next frame says it again
                self.motion = None;
                vec![at(EventData::BmLink(schema::BmLinkData {
                    up: false,
                    reason: Some("disconnected".into()),
                }))]
            }
            FrameKind::Message {
                source,
                bm_type,
                data,
            } => {
                let source = match source {
                    Source::Ws => BmFrameDataSource::Ws,
                    Source::Poll => BmFrameDataSource::Poll,
                };
                let first = at(EventData::BmFrame(schema::BmFrameData { source }));
                match bm_type.as_str() {
                    "state" => match bm::State::deserialize(data) {
                        Ok(cur) => self.state(first, &cur, &at),
                        Err(_) => vec![],
                    },
                    "motion_state" => match bm::Motion::deserialize(data) {
                        Ok(cur) => self.motion(first, cur, &at),
                        Err(_) => vec![],
                    },
                    _ => vec![first],
                }
            }
        }
    }

    /// The current motion state again, for a backend that just (re)connected: the differ only
    /// emits on change and the backend keeps it in memory only. The event keeps the time the
    /// state began. None before the first motion frame.
    pub fn replay_motion(&self) -> Option<Event> {
        self.motion.as_ref().map(|(_, ev)| ev.clone())
    }

    fn state(
        &mut self,
        first: Event,
        cur: &bm::State,
        at: &impl Fn(EventData) -> Event,
    ) -> Vec<Event> {
        let wall = first.recv_wall;
        let mut evs = vec![first];

        // 1. Resync: on the first connect, or on a reconnect when a dart still on the board
        // changed (a correction or a new visit while we weren't looking: a diff can't tell which)
        let reconnected = std::mem::take(&mut self.reconnected);
        if self.expect_resync || reconnected && dart_changed(&self.prev_throws, &cur.throws) {
            evs.push(at(EventData::BoardResync(schema::BoardResyncData {
                throws: cur.throws.iter().map(to_dart).collect(),
            })));
            self.expect_resync = false;
            // Darts already on the board belong to a visit in progress: give it an id so the
            // darts, takeout and clear that follow carry one. No visit.opened: the resync is the
            // baseline, not new darts.
            self.visit = (!cur.throws.is_empty()).then(new_visit);
            self.takeout_since = None;
            self.remember(cur);
            return evs;
        }

        // 2. Spurious frame guard: nothing on the board before or now
        if cur.throws.is_empty() && self.prev_throws.is_empty() {
            evs.extend(self.board_status(cur, at));
            self.remember(cur);
            return evs;
        }

        // 3. board.status, before the dart events
        evs.extend(self.board_status(cur, at));

        // 4. Takeout signals from the state, only for an open visit not already in takeout. A
        // status of "Takeout" on the 3rd dart is board.status only (diff-rules §8).
        if let (None, Some(visit)) = (self.takeout_since, &self.visit)
            && cur.num_throws > 0
        {
            let trigger = if cur.status == bm::STATUS_TAKEOUT_IN_PROGRESS {
                Some(TakeoutStartedDataTrigger::StatusTakeoutInProgress)
            } else if cur.event == bm::EVENT_TAKEOUT_STARTED {
                Some(TakeoutStartedDataTrigger::EventTakeoutStarted)
            } else {
                None
            };
            if let Some(trigger) = trigger {
                evs.push(at(EventData::TakeoutStarted(schema::TakeoutStartedData {
                    visit_id: visit.clone(),
                    trigger,
                })));
                self.takeout_since = Some(wall);
            }
        }

        // 5. New darts
        if cur.throws.len() > self.prev_throws.len() {
            if self.prev_throws.is_empty() {
                let visit = new_visit();
                evs.push(at(EventData::VisitOpened(schema::VisitOpenedData {
                    visit_id: visit.clone(),
                })));
                self.visit = Some(visit);
            }
            let visit = self.visit_id();
            for (i, t) in cur.throws.iter().enumerate().skip(self.prev_throws.len()) {
                evs.push(at(EventData::DartDetected(schema::DartDetectedData {
                    visit_id: visit.clone(),
                    index: i as i64,
                    dart: to_dart(t),
                    source_seq: 0, // the transport fills it in
                })));
            }
        }

        // 6. Corrections and moves of the darts on both boards
        for (i, (c, p)) in cur.throws.iter().zip(&self.prev_throws).enumerate() {
            if c.segment != p.segment {
                evs.push(at(EventData::DartCorrected(schema::DartCorrectedData {
                    visit_id: self.visit_id(),
                    index: i as i64,
                    dart: to_dart(c),
                    previous: to_dart(p),
                    source_seq: 0,
                })));
            } else if let (Some(cc), Some(pc)) = (c.coords, p.coords) {
                let (dx, dy) = (cc.x - pc.x, cc.y - pc.y);
                if dx * dx + dy * dy > MOVE_EPSILON * MOVE_EPSILON {
                    evs.push(at(EventData::DartMoved(schema::DartMovedData {
                        visit_id: self.visit_id(),
                        index: i as i64,
                        coords: schema::Coords { x: cc.x, y: cc.y },
                        previous_coords: schema::Coords { x: pc.x, y: pc.y },
                        source_seq: 0,
                    })));
                }
            }
        }

        // 7. Board empty again: the takeout finished, or the visit was cleared
        if cur.throws.is_empty() && !self.prev_throws.is_empty() {
            let visit_id = self.visit_id();
            evs.push(at(match self.takeout_since {
                Some(since) => EventData::TakeoutFinished(schema::TakeoutFinishedData {
                    visit_id,
                    trigger: TakeoutFinishedDataTrigger::NumThrowsZero,
                    duration_ms: (wall - since).num_milliseconds().max(0) as u64,
                }),
                None => EventData::VisitCleared(schema::VisitClearedData {
                    visit_id,
                    reason: if cur.event == bm::EVENT_MANUAL_RESET {
                        VisitClearedDataReason::ManualReset
                    } else {
                        VisitClearedDataReason::Unknown
                    },
                }),
            }));
            self.visit = None;
            self.takeout_since = None;
        }

        self.remember(cur);
        evs
    }

    fn motion(
        &mut self,
        first: Event,
        cur: bm::Motion,
        at: &impl Fn(EventData) -> Event,
    ) -> Vec<Event> {
        let wall = first.recv_wall;
        let mut evs = vec![first];
        if let (None, Some(visit)) = (self.takeout_since, &self.visit)
            && !self.prev_throws.is_empty()
            && (cur.is_hand || cur.is_takeout_partial)
        {
            evs.push(at(EventData::TakeoutStarted(schema::TakeoutStartedData {
                visit_id: visit.clone(),
                trigger: TakeoutStartedDataTrigger::MotionIsHand,
            })));
            self.takeout_since = Some(wall);
        }
        evs.push(at(EventData::Motion(schema::MotionData {
            is_dart: cur.is_dart,
            is_hand: cur.is_hand,
            is_stable: cur.is_stable,
            is_takeout_partial: cur.is_takeout_partial,
            is_takeout_full: cur.is_takeout_full,
            is_waiting: cur.is_waiting,
        })));
        let state = motion_state(cur);
        if self.motion.as_ref().is_none_or(|(prev, _)| *prev != state) {
            let ev = at(EventData::MotionState(state.clone()));
            self.motion = Some((state, ev.clone()));
            evs.push(ev);
        }
        evs
    }

    fn board_status(&self, cur: &bm::State, at: &impl Fn(EventData) -> Event) -> Option<Event> {
        let same = cur.status == self.prev_status
            && cur.event == self.prev_event
            && cur.running == self.prev_running;
        (!same).then(|| {
            at(EventData::BoardStatus(schema::BoardStatusData {
                status: cur.status.clone(),
                event: cur.event.clone(),
                running: cur.running,
                connected: cur.connected,
            }))
        })
    }

    /// The open visit's id, or the zero ULID with none open, as the Go differ sends.
    fn visit_id(&self) -> VisitId {
        self.visit
            .clone()
            .unwrap_or_else(|| VisitId(ulid::Ulid::nil().to_string()))
    }

    /// Makes `cur` the frame the next one is compared against.
    fn remember(&mut self, cur: &bm::State) {
        self.prev_throws.clone_from(&cur.throws);
        self.prev_status.clone_from(&cur.status);
        self.prev_event.clone_from(&cur.event);
        self.prev_running = cur.running;
    }
}

fn new_visit() -> VisitId {
    VisitId(ulid::Ulid::generate().to_string())
}

/// Whether a dart on both boards has a different segment in `cur`.
fn dart_changed(prev: &[bm::Throw], cur: &[bm::Throw]) -> bool {
    prev.iter().zip(cur).any(|(p, c)| p.segment != c.segment)
}

/// Collapses the flags into one state: takeout, hand, dart, waiting, stable, in that priority.
/// No flag set is read as stable, the board's resting state.
fn motion_state(m: bm::Motion) -> schema::MotionStateData {
    let (state, takeout) = if m.is_takeout_full {
        (MState::Takeout, Some(MotionStateDataTakeout::Full))
    } else if m.is_takeout_partial {
        (MState::Takeout, Some(MotionStateDataTakeout::Partial))
    } else if m.is_hand {
        (MState::Hand, None)
    } else if m.is_dart {
        (MState::Dart, None)
    } else if m.is_waiting {
        (MState::Waiting, None)
    } else {
        (MState::Stable, None)
    };
    schema::MotionStateData { state, takeout }
}

pub(crate) fn to_dart(t: &bm::Throw) -> schema::Dart {
    let s = &t.segment;
    // Board Manager can report a bounce-out at the board's centre; neither it nor a miss inside
    // the outer double wire (r = 1) is where the dart landed.
    let coords = t
        .coords
        .filter(|c| !(t.bouncer || s.bed == SegmentBed::Outside && c.x.hypot(c.y) <= 1.0));
    schema::Dart {
        score: s.number * *s.multiplier,
        segment: schema::Segment {
            name: s.name.clone(),
            number: s.number,
            bed: s.bed,
            multiplier: s.multiplier.clone(),
        },
        bouncer: t.bouncer.then_some(true),
        coords: coords.map(|c| schema::Coords { x: c.x, y: c.y }),
        polar: coords.map(|c| {
            // atan2 gives (-180, 180]; the schema's theta_deg is [-180, 180), so the one value
            // on the closed end (a dart on the negative x axis, y == +0) folds back onto it.
            let theta = c.y.atan2(c.x) * 180.0 / std::f64::consts::PI; // Go's expression, for the same rounding
            schema::Polar {
                r: (c.x * c.x + c.y * c.y).sqrt(),
                theta_deg: if theta >= 180.0 { theta - 360.0 } else { theta },
            }
        }),
    }
}

#[cfg(test)]
mod tests;
