// The events a webhook can fire on (docs/superpowers/specs/2026-12-26-webhooks-design.md), shared by
// the server (backend/src/webhooks/events.ts derives them), the editor and the preview.

export type Ring = 'single' | 'double' | 'treble' | 'bull' | 'double-bull' | 'miss'

export type DartData = { dart: number; segment: string; number: number; multiplier: number; ring: Ring; score: number }
export type VisitData = { score: number; darts: string[]; bust: boolean }
export type GolfResult = 'hole-in-one' | 'albatross' | 'eagle' | 'birdie' | 'par' | 'bogey' | 'double-bogey+'

/** One event of a game; `seat` is its subject (the thrower, the winner, the player now up), 0-based. */
export type WebhookEvent =
  | { kind: 'game.started'; seat: null; data: { players: string[] } }
  | { kind: 'dart.thrown'; seat: number; data: DartData }
  | { kind: 'dart.bull'; seat: number; data: DartData & { double: boolean } }
  | { kind: 'visit.finished' | 'visit.180' | 'visit.ton' | 'bust'; seat: number; data: VisitData }
  | { kind: 'checkout'; seat: number; data: VisitData & { leg: number | null; match: boolean } }
  | { kind: 'leg.won'; seat: number; data: { leg: number } }
  | { kind: 'turn' | 'takeout.started' | 'takeout.finished'; seat: number | null; data: Record<string, never> }
  | { kind: 'golf.hole'; seat: number; data: { hole: number; strokes: number; par: number; toPar: number; result: GolfResult } }
  | { kind: 'game.finished'; seat: number | null; data: { winner: string | null; places: { name: string; place: number }[] } }
  | { kind: 'game.aborted'; seat: null; data: Record<string, never> }

export type WebhookEventKind = WebhookEvent['kind']

type Meta = {
  /** The event in words, for the picker and the list ("A visit of 140 or more"). */
  label: string
  /** Whether the event is about a seat, so the player filter applies. */
  subject: boolean
  /** The event's numeric fields a condition may compare. */
  numbers: readonly string[]
}

/** Every event, in the picker's order. */
export const WEBHOOK_EVENTS: Record<WebhookEventKind, Meta> = {
  'visit.finished': { label: 'A visit is finished', subject: true, numbers: ['score'] },
  'dart.thrown': { label: 'A dart is thrown', subject: true, numbers: ['score', 'number', 'multiplier', 'dart'] },
  'visit.180': { label: 'A 180', subject: true, numbers: [] },
  'visit.ton': { label: 'A ton or more (100+)', subject: true, numbers: ['score'] },
  checkout: { label: 'A checkout', subject: true, numbers: ['score', 'leg'] },
  bust: { label: 'A bust', subject: true, numbers: [] },
  'dart.bull': { label: 'A bull or bullseye', subject: true, numbers: ['score', 'dart'] },
  'leg.won': { label: 'A leg is won', subject: true, numbers: ['leg'] },
  turn: { label: 'A player is up', subject: true, numbers: [] },
  'takeout.started': { label: 'The takeout starts', subject: true, numbers: [] },
  'takeout.finished': { label: 'The takeout is finished', subject: true, numbers: [] },
  'golf.hole': { label: 'A minigolf hole is finished', subject: true, numbers: ['strokes', 'par', 'toPar', 'hole'] },
  'game.started': { label: 'A game starts', subject: false, numbers: [] },
  'game.finished': { label: 'A game is finished', subject: true, numbers: [] },
  'game.aborted': { label: 'A game is aborted', subject: false, numbers: [] },
}

export const isEventKind = (k: string): k is WebhookEventKind => Object.hasOwn(WEBHOOK_EVENTS, k)

export const EVENT_KINDS = Object.keys(WEBHOOK_EVENTS).filter(isEventKind)

const SAMPLE_DART: DartData = { dart: 3, segment: 'T20', number: 20, multiplier: 3, ring: 'treble', score: 60 }
const SAMPLE_VISIT: VisitData = { score: 140, darts: ['T20', 'T20', 'S20'], bust: false }

/** A made-up event of each kind, for the preview and Send test. */
export const SAMPLE_EVENTS: { [K in WebhookEventKind]: WebhookEvent & { kind: K } } = {
  'game.started': { kind: 'game.started', seat: null, data: { players: ['Lena', 'Max'] } },
  'dart.thrown': { kind: 'dart.thrown', seat: 0, data: SAMPLE_DART },
  'dart.bull': {
    kind: 'dart.bull',
    seat: 0,
    data: { dart: 1, segment: 'DB', number: 50, multiplier: 2, ring: 'double-bull', score: 50, double: true },
  },
  'visit.finished': { kind: 'visit.finished', seat: 0, data: SAMPLE_VISIT },
  'visit.180': { kind: 'visit.180', seat: 0, data: { score: 180, darts: ['T20', 'T20', 'T20'], bust: false } },
  'visit.ton': { kind: 'visit.ton', seat: 0, data: SAMPLE_VISIT },
  bust: { kind: 'bust', seat: 0, data: { score: 0, darts: ['T20', 'T19'], bust: true } },
  checkout: { kind: 'checkout', seat: 0, data: { score: 121, darts: ['T20', 'S21', 'D20'], bust: false, leg: 2, match: false } },
  'leg.won': { kind: 'leg.won', seat: 0, data: { leg: 2 } },
  turn: { kind: 'turn', seat: 0, data: {} },
  'takeout.started': { kind: 'takeout.started', seat: 0, data: {} },
  'takeout.finished': { kind: 'takeout.finished', seat: 0, data: {} },
  'golf.hole': { kind: 'golf.hole', seat: 0, data: { hole: 4, strokes: 2, par: 3, toPar: -1, result: 'birdie' } },
  'game.finished': {
    kind: 'game.finished',
    seat: 0,
    data: {
      winner: 'Lena',
      places: [
        { name: 'Lena', place: 1 },
        { name: 'Max', place: 2 },
      ],
    },
  },
  'game.aborted': { kind: 'game.aborted', seat: null, data: {} },
}

/** A dart's ring, from Board Manager's segment fields (bull 25: Single, bull 50: Double). */
export function ringOf(number: number, multiplier: number): Ring {
  if (multiplier === 0) return 'miss'
  if (number === 50) return 'double-bull'
  if (number === 25) return 'bull'
  return multiplier === 3 ? 'treble' : multiplier === 2 ? 'double' : 'single'
}

/** A minigolf hole's result in golf's words. */
export function golfResult(strokes: number, par: number): GolfResult {
  if (strokes === 1) return 'hole-in-one'
  const d = strokes - par
  if (d <= -3) return 'albatross'
  if (d === -2) return 'eagle'
  if (d === -1) return 'birdie'
  if (d === 0) return 'par'
  return d === 1 ? 'bogey' : 'double-bogey+'
}
