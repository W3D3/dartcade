package vision

import (
	"fmt"
	"image"
	"time"

	"dartcade/bridge/internal/differ"
	"dartcade/bridge/internal/schema"
	"github.com/oklog/ulid/v2"
)

// Tracker turns shots into the board's events: a dart that landed and settled is dart.detected
// (opening a visit first), a large change while a visit is open is takeout.started, and the
// board looking empty again is takeout.finished.
type Tracker struct {
	det *Detector

	// SettleShots is how many shots in a row must look alike before a change counts: a dart in
	// flight, or still wobbling, is not scored.
	SettleShots int
	// MotionShare is the share of the board's pixels changing between two shots above which
	// something moved. On the owner's board a landing dart changed 0.5–0.7 %, light glinting on the
	// flights of darts already in the board at most 0.06 %.
	MotionShare float64
	// TakeoutShare is how much of the board must differ from the last settled board (as the last
	// dart left it) to be a hand pulling darts, and TakeoutShots how many shots in a row: a dart
	// flying close past a camera fills much of its view too, but only for a frame or two.
	TakeoutShare float64
	TakeoutShots int
	// OnChange, when set, hears every settled change while the board is in play, with the shots it
	// came between: a scored dart (found), or a change the detector could not score (a dart it
	// missed, a shadow), which a dataset needs just as much.
	OnChange func(index int, before, after []*image.Gray, tip Point, seen []Sighting, found bool)

	empty     []*image.Gray // the board with no darts, taken after the last takeout
	lastDart  []*image.Gray // the board as the last dart left it: the next dart's before
	prev      []*image.Gray
	still     int // shots in a row like the one before
	big       int // shots in a row a takeout's worth away from the last settled board
	visit     ulid.ULID
	darts     int
	inTakeout bool
	takeoutAt time.Time
}

// NewTracker takes a detector over the board's cameras.
func NewTracker(det *Detector) *Tracker {
	return &Tracker{det: det, SettleShots: 3, MotionShare: 0.002, TakeoutShare: 0.02, TakeoutShots: 4}
}

// Step takes the next shot and returns the events it caused, if any.
func (t *Tracker) Step(s Shot) []differ.Event {
	prev := t.prev
	t.prev = s.View
	if prev == nil {
		return nil
	}
	moved := t.det.Changed(prev, s.View)
	if t.lastDart != nil && t.det.Changed(t.lastDart, s.View) > t.TakeoutShare {
		t.big++
	} else {
		t.big = 0
	}
	if t.big >= t.TakeoutShots && !t.visit.IsZero() && !t.inTakeout {
		t.inTakeout, t.takeoutAt = true, s.At
		return []differ.Event{t.event(s, "takeout.started", &schema.TakeoutStartedData{
			VisitId: t.visitID(), Trigger: schema.TakeoutStartedDataTriggerStatusTakeoutInProgress,
		})}
	}
	if moved > t.MotionShare {
		t.still = 0
		return nil
	}
	t.still++
	if t.still != t.SettleShots {
		return nil
	}
	// Settled: once per still period
	if t.empty == nil {
		t.empty, t.lastDart = s.View, s.View
		return nil
	}
	if t.inTakeout {
		if !t.det.Empty(t.empty, s.View) {
			return nil // a dart is still in the board
		}
		evs := []differ.Event{t.event(s, "takeout.finished", &schema.TakeoutFinishedData{
			VisitId: t.visitID(), Trigger: schema.TakeoutFinishedDataTriggerNumThrowsZero,
			DurationMs: int(s.At.Sub(t.takeoutAt).Milliseconds()),
		})}
		t.empty, t.lastDart = s.View, s.View // the light may have changed since: start from now
		t.visit, t.darts, t.inTakeout = ulid.ULID{}, 0, false
		return evs
	}
	if t.big > 0 { // something a takeout's size is in view, still: a hand, not a dart
		return nil
	}
	if t.det.Removed(t.lastDart, s.View, t.empty) { // a dart pulled out: the takeout has begun
		t.lastDart = s.View
		if t.visit.IsZero() {
			return nil
		}
		t.inTakeout, t.takeoutAt = true, s.At
		return []differ.Event{t.event(s, "takeout.started", &schema.TakeoutStartedData{
			VisitId: t.visitID(), Trigger: schema.TakeoutStartedDataTriggerStatusTakeoutInProgress,
		})}
	}
	before := t.lastDart
	tip, seen, ok := t.det.Locate(before, s.View)
	t.lastDart = s.View // a missed dart is in the board too: the next dart is the change after it
	if t.OnChange != nil {
		t.OnChange(t.darts, before, s.View, tip, seen, ok)
	}
	if !ok {
		return nil
	}
	var evs []differ.Event
	if t.visit.IsZero() {
		t.visit = ulid.Make()
		evs = append(evs, t.event(s, "visit.opened", &schema.VisitOpenedData{VisitId: t.visitID()}))
	}
	evs = append(evs, t.event(s, "dart.detected", &schema.DartDetectedData{VisitId: t.visitID(), Index: t.darts, Dart: DartAt(tip)}))
	t.darts++
	return evs
}

// Missed counts a dart the tracker didn't see (a person says one landed) into the visit: now is
// the board with it, and becomes the next dart's before. It returns the board before it and the
// dart's place in the visit, and visit.opened if this opened the visit; false while the board
// isn't in play (no empty board yet, or a takeout).
func (t *Tracker) Missed(s Shot) (before []*image.Gray, index int, evs []differ.Event, ok bool) {
	if t.lastDart == nil || t.inTakeout {
		return nil, 0, nil, false
	}
	if t.visit.IsZero() {
		t.visit = ulid.Make()
		evs = append(evs, t.event(s, "visit.opened", &schema.VisitOpenedData{VisitId: t.visitID()}))
	}
	before, index = t.lastDart, t.darts
	t.lastDart = s.View
	t.darts++
	return before, index, evs, true
}

// Reset forgets the board: the next still shot is the empty board again.
func (t *Tracker) Reset() {
	*t = Tracker{det: t.det, SettleShots: t.SettleShots, MotionShare: t.MotionShare, TakeoutShare: t.TakeoutShare, TakeoutShots: t.TakeoutShots, OnChange: t.OnChange}
}

// Phase is what the tracker is waiting for: its kind (waiting, takeout, ready, visit) and a line for
// people.
func (t *Tracker) Phase() (kind, text string) {
	switch {
	case t.empty == nil:
		return "waiting", "waiting for a still, empty board"
	case t.inTakeout:
		return "takeout", "takeout: waiting for the empty board"
	case t.visit.IsZero():
		return "ready", "ready: throw"
	default:
		return "visit", fmt.Sprintf("visit: %d darts", t.darts)
	}
}

func (t *Tracker) visitID() schema.VisitId { return schema.VisitId(t.visit.String()) }

// shortcut: the takeout triggers and RecvMonoNs borrow Board Manager's values (its trigger enums, wall
// time as the monotonic clock); the detector PR adds a camera trigger to the schema and a monotonic
// capture clock.
func (t *Tracker) event(s Shot, kind string, data any) differ.Event {
	return differ.Event{Kind: kind, Data: data, RecvWall: s.At, RecvMonoNs: s.At.UnixNano()}
}
