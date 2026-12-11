package differ

import (
	"encoding/json"
	"math"
	"time"

	"dartcade/bridge/internal/bm"
	"dartcade/bridge/internal/schema"
	"github.com/oklog/ulid/v2"
)

// Event is one outbound adbridge/v1 event produced by the differ.
// Data is a pointer to one of the generated schema structs.
// RecvWall and RecvMonoNs carry the BM frame's receive timestamp for the envelope.
type Event struct {
	Kind       string
	Data       any
	RecvWall   time.Time
	RecvMonoNs int64
}

// State is the differ's mutable context between frames.
type State struct {
	PrevThrows       []bm.BMThrow
	VisitID          ulid.ULID // zero value = no open visit
	InTakeout        bool
	ExpectResync     bool
	Reconnected      bool // the next state frame is the first since a BM WS reconnect
	PrevStatus       string
	PrevEvent        string
	PrevRunning      bool
	PrevMotion       string    // the last motion state sent (see motionKey); empty: nothing sent yet
	LastMotion       Event     // that state's event, for ReplayMotion
	TakeoutStartedAt time.Time // zero when !InTakeout
}

func toDart(t bm.BMThrow) schema.Dart {
	score := t.Segment.Number * t.Segment.Multiplier
	d := schema.Dart{
		Segment: schema.Segment{
			Name:       t.Segment.Name,
			Number:     t.Segment.Number,
			Bed:        schema.SegmentBed(t.Segment.Bed),
			Multiplier: schema.SegmentMultiplier(t.Segment.Multiplier),
		},
		Score: score,
	}
	if t.Bouncer {
		v := true
		d.Bouncer = &v
	}
	// Board Manager can report a bounce-out at the board's centre; neither it nor a miss
	// inside the outer double wire (r = 1) is where the dart landed.
	if t.Coords != nil && (t.Bouncer || t.Segment.Bed == "Outside" && math.Hypot(t.Coords.X, t.Coords.Y) <= 1) {
		t.Coords = nil
	}
	if t.Coords != nil {
		d.Coords = &schema.Coords{X: t.Coords.X, Y: t.Coords.Y}
		d.Polar = Polar(t.Coords.X, t.Coords.Y)
	}
	return d
}

// Polar is a board position's polar form as the schema carries it.
func Polar(x, y float64) *schema.Polar {
	theta := math.Atan2(y, x) * 180.0 / math.Pi
	// atan2 returns (-180, 180]; the schema's theta_deg is [-180, 180), so
	// fold the single value that can hit the closed boundary (a dart on
	// the negative x axis, y == +0) back onto it.
	if theta >= 180 {
		theta -= 360
	}
	return &schema.Polar{R: math.Sqrt(x*x + y*y), ThetaDeg: theta}
}

// Process applies one BMFrame to the current state and returns the new state
// plus any derived events. Always emits bm.frame first for ws/poll frames
// so the transport can assign source_seq.
func Process(s State, frame bm.BMFrame) (State, []Event) {
	wall, mono := frame.RecvWall, frame.RecvMonoNs
	switch frame.Kind {
	case "bm_connect":
		s.ExpectResync = true
		return s, []Event{{Kind: "bm.link", Data: &schema.BmLinkData{Up: true}, RecvWall: wall, RecvMonoNs: mono}}
	case "bm_reconnect":
		s.Reconnected = true
		return s, []Event{{Kind: "bm.link", Data: &schema.BmLinkData{Up: true}, RecvWall: wall, RecvMonoNs: mono}}
	case "bm_disconnect":
		reason := "disconnected"
		s.PrevMotion = "" // the backend forgets the state with the link, so the next frame must say it again
		return s, []Event{{Kind: "bm.link", Data: &schema.BmLinkData{Up: false, Reason: &reason}, RecvWall: wall, RecvMonoNs: mono}}
	case "ws", "poll":
		switch frame.BMType {
		case "state":
			return processState(s, frame)
		case "motion_state":
			return processMotion(s, frame)
		default:
			return s, []Event{frameEvent(frame)}
		}
	default:
		return s, nil
	}
}

func processState(s State, frame bm.BMFrame) (State, []Event) {
	var cur bm.BMStateData
	if err := json.Unmarshal(frame.Data, &cur); err != nil {
		return s, nil
	}

	wall, mono := frame.RecvWall, frame.RecvMonoNs
	evs := []Event{frameEvent(frame)}

	// 1. Resync: on the first connect, or on a reconnect when a dart still on the board
	// changed (a correction or a new visit while we weren't looking: a diff can't tell which)
	reconnected := s.Reconnected
	s.Reconnected = false
	if s.ExpectResync || reconnected && dartChanged(s.PrevThrows, cur.Throws) {
		throws := make([]schema.Dart, len(cur.Throws))
		for i, t := range cur.Throws {
			throws[i] = toDart(t)
		}
		evs = append(evs, Event{Kind: "board.resync", Data: &schema.BoardResyncData{Throws: throws}, RecvWall: wall, RecvMonoNs: mono})
		s.ExpectResync = false
		// Darts already on the board belong to a visit in progress: give it an id so the
		// darts, takeout and clear that follow carry one. No visit.opened: the resync is
		// the baseline, not new darts.
		s.VisitID = ulid.ULID{}
		if len(cur.Throws) > 0 {
			s.VisitID = ulid.Make()
		}
		s.InTakeout = false
		s.TakeoutStartedAt = time.Time{}
		return s.remember(cur), evs
	}

	// 2. Spurious frame guard: skip if both empty
	if len(cur.Throws) == 0 && len(s.PrevThrows) == 0 {
		return s.remember(cur), append(evs, boardStatusEvents(s, cur, wall, mono)...)
	}

	// 3. board.status (before dart events)
	evs = append(evs, boardStatusEvents(s, cur, wall, mono)...)

	// 4. Takeout signals from state — only if visit open, not already in takeout, numThrows > 0
	// NOTE: status="Takeout" on 3rd dart is board.status ONLY (diff-rules §8); NOT a takeout signal.
	if !s.InTakeout && !s.VisitID.IsZero() && cur.NumThrows > 0 {
		if cur.Status == bm.StatusTakeoutInProgress {
			s.InTakeout = true
			s.TakeoutStartedAt = frame.RecvWall
			evs = append(evs, Event{Kind: "takeout.started", Data: &schema.TakeoutStartedData{
				VisitId: schema.VisitId(s.VisitID.String()),
				Trigger: schema.TakeoutStartedDataTriggerStatusTakeoutInProgress,
			}, RecvWall: wall, RecvMonoNs: mono})
		} else if cur.Event == bm.EventTakeoutStarted {
			s.InTakeout = true
			s.TakeoutStartedAt = frame.RecvWall
			evs = append(evs, Event{Kind: "takeout.started", Data: &schema.TakeoutStartedData{
				VisitId: schema.VisitId(s.VisitID.String()),
				Trigger: schema.TakeoutStartedDataTriggerEventTakeoutStarted,
			}, RecvWall: wall, RecvMonoNs: mono})
		}
	}

	// 5. New darts
	if len(cur.Throws) > len(s.PrevThrows) {
		if len(s.PrevThrows) == 0 {
			s.VisitID = ulid.Make()
			evs = append(evs, Event{Kind: "visit.opened", Data: &schema.VisitOpenedData{
				VisitId: schema.VisitId(s.VisitID.String()),
			}, RecvWall: wall, RecvMonoNs: mono})
		}
		for i := len(s.PrevThrows); i < len(cur.Throws); i++ {
			evs = append(evs, Event{Kind: "dart.detected", Data: &schema.DartDetectedData{
				VisitId:   schema.VisitId(s.VisitID.String()),
				Index:     i,
				Dart:      toDart(cur.Throws[i]),
				SourceSeq: 0, // transport backfills
			}, RecvWall: wall, RecvMonoNs: mono})
		}
	}

	// 6. Correction and movement
	minLen := len(cur.Throws)
	if len(s.PrevThrows) < minLen {
		minLen = len(s.PrevThrows)
	}
	for i := 0; i < minLen; i++ {
		c, p := cur.Throws[i], s.PrevThrows[i]
		if c.Segment != p.Segment {
			evs = append(evs, Event{Kind: "dart.corrected", Data: &schema.DartCorrectedData{
				VisitId:   schema.VisitId(s.VisitID.String()),
				Index:     i,
				Dart:      toDart(c),
				Previous:  toDart(p),
				SourceSeq: 0,
			}, RecvWall: wall, RecvMonoNs: mono})
		} else if c.Coords != nil && p.Coords != nil {
			dx := c.Coords.X - p.Coords.X
			dy := c.Coords.Y - p.Coords.Y
			if dx*dx+dy*dy > 0.02*0.02 {
				evs = append(evs, Event{Kind: "dart.moved", Data: &schema.DartMovedData{
					VisitId:        schema.VisitId(s.VisitID.String()),
					Index:          i,
					Coords:         schema.Coords{X: c.Coords.X, Y: c.Coords.Y},
					PreviousCoords: schema.Coords{X: p.Coords.X, Y: p.Coords.Y},
					SourceSeq:      0,
				}, RecvWall: wall, RecvMonoNs: mono})
			}
		}
	}

	// 7. Full takeout / visit cleared
	if len(cur.Throws) == 0 && len(s.PrevThrows) > 0 {
		if s.InTakeout {
			dur := frame.RecvWall.Sub(s.TakeoutStartedAt).Milliseconds()
			if dur < 0 {
				dur = 0
			}
			evs = append(evs, Event{Kind: "takeout.finished", Data: &schema.TakeoutFinishedData{
				VisitId:    schema.VisitId(s.VisitID.String()),
				Trigger:    schema.TakeoutFinishedDataTriggerNumThrowsZero,
				DurationMs: int(dur),
			}, RecvWall: wall, RecvMonoNs: mono})
		} else {
			reason := schema.VisitClearedDataReasonUnknown
			if cur.Event == bm.EventManualReset {
				reason = schema.VisitClearedDataReasonManualReset
			}
			evs = append(evs, Event{Kind: "visit.cleared", Data: &schema.VisitClearedData{
				VisitId: schema.VisitId(s.VisitID.String()),
				Reason:  reason,
			}, RecvWall: wall, RecvMonoNs: mono})
		}
		s.VisitID = ulid.ULID{}
		s.InTakeout = false
		s.TakeoutStartedAt = time.Time{}
	}

	return s.remember(cur), evs
}

// dartChanged reports whether a dart on both boards has a different segment in cur.
func dartChanged(prev, cur []bm.BMThrow) bool {
	for i := 0; i < min(len(prev), len(cur)); i++ {
		if prev[i].Segment != cur[i].Segment {
			return true
		}
	}
	return false
}

// remember makes cur the frame the next one is compared against.
func (s State) remember(cur bm.BMStateData) State {
	s.PrevThrows = cur.Throws
	s.PrevStatus = cur.Status
	s.PrevEvent = cur.Event
	s.PrevRunning = cur.Running
	return s
}

// frameEvent is the bm.frame event every ws and poll frame starts with.
func frameEvent(frame bm.BMFrame) Event {
	src := schema.BmFrameDataSourceWs
	if frame.Kind == "poll" {
		src = schema.BmFrameDataSourcePoll
	}
	return Event{Kind: "bm.frame", Data: &schema.BmFrameData{Source: src}, RecvWall: frame.RecvWall, RecvMonoNs: frame.RecvMonoNs}
}

func processMotion(s State, frame bm.BMFrame) (State, []Event) {
	var cur bm.BMMotionData
	if err := json.Unmarshal(frame.Data, &cur); err != nil {
		return s, nil
	}
	wall, mono := frame.RecvWall, frame.RecvMonoNs
	evs := []Event{frameEvent(frame)}

	if !s.InTakeout && !s.VisitID.IsZero() && len(s.PrevThrows) > 0 {
		if cur.IsHand || cur.IsTakeoutPartial {
			s.InTakeout = true
			s.TakeoutStartedAt = frame.RecvWall
			evs = append(evs, Event{Kind: "takeout.started", Data: &schema.TakeoutStartedData{
				VisitId: schema.VisitId(s.VisitID.String()),
				Trigger: schema.TakeoutStartedDataTriggerMotionIsHand,
			}, RecvWall: wall, RecvMonoNs: mono})
		}
	}
	evs = append(evs, Event{Kind: "motion", Data: &schema.MotionData{
		IsDart:           cur.IsDart,
		IsHand:           cur.IsHand,
		IsStable:         cur.IsStable,
		IsTakeoutPartial: cur.IsTakeoutPartial,
		IsTakeoutFull:    cur.IsTakeoutFull,
		IsWaiting:        cur.IsWaiting,
	}, RecvWall: wall, RecvMonoNs: mono})
	if ms := motionState(cur); motionKey(ms) != s.PrevMotion {
		s.PrevMotion = motionKey(ms)
		s.LastMotion = Event{Kind: "motion.state", Data: &ms, RecvWall: wall, RecvMonoNs: mono}
		evs = append(evs, s.LastMotion)
	}
	return s, evs
}

// ReplayMotion is the current motion state again, for a backend that just (re)connected: the
// differ only emits on change and the backend keeps the state in memory only. Empty before the
// first motion frame. The event keeps the time the state began.
func ReplayMotion(s State) []Event {
	if s.PrevMotion == "" {
		return nil
	}
	return []Event{s.LastMotion}
}

func motionKey(m schema.MotionStateData) string {
	if m.Takeout == nil {
		return string(m.State)
	}
	return string(m.State) + "/" + string(*m.Takeout)
}

// motionState collapses the flags into one state: takeout, hand, dart, waiting, stable, in that priority.
// No flag set is read as stable, the board's resting state.
func motionState(m bm.BMMotionData) schema.MotionStateData {
	switch {
	case m.IsTakeoutFull:
		full := schema.MotionStateDataTakeoutFull
		return schema.MotionStateData{State: schema.MotionStateDataStateTakeout, Takeout: &full}
	case m.IsTakeoutPartial:
		partial := schema.MotionStateDataTakeoutPartial
		return schema.MotionStateData{State: schema.MotionStateDataStateTakeout, Takeout: &partial}
	case m.IsHand:
		return schema.MotionStateData{State: schema.MotionStateDataStateHand}
	case m.IsDart:
		return schema.MotionStateData{State: schema.MotionStateDataStateDart}
	case m.IsWaiting:
		return schema.MotionStateData{State: schema.MotionStateDataStateWaiting}
	}
	return schema.MotionStateData{State: schema.MotionStateDataStateStable}
}

func boardStatusEvents(s State, cur bm.BMStateData, wall time.Time, mono int64) []Event {
	if cur.Status == s.PrevStatus && cur.Event == s.PrevEvent && cur.Running == s.PrevRunning {
		return nil
	}
	return []Event{{Kind: "board.status", Data: &schema.BoardStatusData{
		Status:    cur.Status,
		Event:     cur.Event,
		Running:   cur.Running,
		Connected: cur.Connected,
	}, RecvWall: wall, RecvMonoNs: mono}}
}
