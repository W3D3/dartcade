// The three dart slots under the board: thrown darts, then what to aim at next.
import { parseLabel } from './dartUtils.js'
import { finishRoute, type BullValue, type CheckoutPrefs, type SetupTip } from '$shared/checkout.js'
import { nextTargetIndex } from '$shared/atc.js'
import { dartMarks } from './cricket/view.js'
import { plural } from './fmt.js'
import { signed } from './missions/view.js'
import { DARTS_PER_VISIT } from '$shared/darts.js'
import { isHit, targetLabel, valueOf } from '$shared/bobs27.js'

export type SlotKind = 'thrown' | 'miss' | 'suggested-next' | 'suggested-later' | 'empty-next' | 'empty-later'
/**
 * `struck`: the label is drawn crossed out (Cricket: a dart on a number every team has closed).
 * `alert`: the dart is drawn red (Missions: it ended the attempt).
 */
export type Slot = { kind: SlotKind; label: string; points: string; foot: string; aria: string; struck?: boolean; alert?: boolean }
export type ThrownDart = { segment?: { name?: string; number?: number; multiplier?: number }; score?: number }

function thrownSlot(d: ThrownDart, i: number, hit: boolean, points: string): Slot {
  const label = d.segment?.name || 'Miss'
  return {
    kind: hit ? 'thrown' : 'miss',
    label,
    points,
    foot: '',
    aria: `Dart ${i + 1}: ${label}, ${hit ? `${points} points` : 'no hit'}`,
  }
}

/** Slots from `from` to the third: suggestions first, then empty ones. */
function openSlots(from: number, suggestions: { label: string; foot: string }[]): Slot[] {
  const out: Slot[] = []
  for (let i = from; i < DARTS_PER_VISIT; i++) {
    const s = suggestions.at(i - from)
    const next = i === from
    out.push(
      s
        ? {
            kind: next ? 'suggested-next' : 'suggested-later',
            label: s.label,
            points: '',
            foot: s.foot,
            aria: `Dart ${i + 1}: suggested ${s.label}, ${s.foot}`,
          }
        : {
            kind: next ? 'empty-next' : 'empty-later',
            label: '',
            points: '',
            foot: '',
            aria: `Dart ${i + 1}: ${next ? 'next' : 'not thrown'}`,
          },
    )
  }
  return out
}

/** "Setup · leaves 40": the dart is not a finish, it sets one up */
const setupFoot = ({ leaves }: SetupTip): string => (leaves === null ? 'Setup' : `Setup · leaves ${leaves}`)

export function x01Slots(o: {
  darts: ThrownDart[]
  remaining: number
  inMode: 'straight' | 'double' | 'master'
  outMode: 'straight' | 'double' | 'master'
  opened: boolean
  bust: boolean
  suggest: boolean
  /** The player's checkout preferences (favourite double). */
  checkout?: CheckoutPrefs
  bullValue?: BullValue
  /** Replaces the last suggestion's 'Game shot'/'to win the leg' foot, e.g. 121's 'checks out'. */
  finishFoot?: string
  /** The best setup dart for a score no finish is left for: shown in place of a finish route. */
  setup?: (left: number, darts: number) => SetupTip | null
}): Slot[] {
  const done = o.darts.slice(0, DARTS_PER_VISIT).map((d, i) => {
    const score = d.score ?? 0
    return thrownSlot(d, i, score > 0, String(score))
  })
  if (o.bust) {
    return [
      ...done,
      ...Array.from({ length: DARTS_PER_VISIT - done.length }, (_, k): Slot => ({
        // Plain empty slots: the visit summary already says Bust
        kind: 'empty-later',
        label: '',
        points: '',
        foot: '',
        aria: `Dart ${done.length + k + 1}: bust`,
      })),
    ]
  }
  const dartsLeft = DARTS_PER_VISIT - done.length
  const suggest = o.suggest && o.remaining > 0 && dartsLeft > 0
  const rules = { inMode: o.inMode, outMode: o.outMode, opened: o.opened, bullValue: o.bullValue }
  const hint = suggest ? finishRoute(o.remaining, dartsLeft, rules, o.checkout) : null
  const setup = suggest && o.opened && !hint ? o.setup?.(o.remaining, dartsLeft) : null
  if (setup) return [...done, ...openSlots(done.length, [{ label: setup.label, foot: setupFoot(setup) }])]
  let rest = o.remaining
  const suggestions = (hint ?? []).map((label, k, all) => {
    rest -= parseLabel(label).score
    const foot = k < all.length - 1 ? `leaves ${rest}` : (o.finishFoot ?? (all.length === 1 ? 'Game shot' : 'to win the leg'))
    return { label, foot }
  })
  return [...done, ...openSlots(done.length, suggestions)]
}

/** `walk` is the sequence and the index the visit started on, when known: each hit then shows how
 *  far the game moved it. Without it, a double/treble shows 2/3 and a bull 1. */
export function atcSlots(o: {
  darts: ThrownDart[]
  hits: boolean[]
  target: string | null
  multiplierAdvances?: boolean
  walk?: { sequence: number[]; start: number }
}): Slot[] {
  let at = o.walk?.start
  const steps = (d: ThrownDart) => {
    const n = o.multiplierAdvances ? Math.max(1, d.segment?.multiplier ?? 1) : 1
    if (!o.walk || at === undefined) return (d.segment?.number ?? 0) <= 20 ? n : 1
    const from = at
    at = nextTargetIndex(o.walk.sequence, from, n)
    return at - from
  }
  const done = o.darts.slice(0, DARTS_PER_VISIT).map((d, i) => thrownSlot(d, i, o.hits[i], o.hits[i] ? `+${steps(d)}` : '0'))
  return [...done, ...openSlots(done.length, o.target ? [{ label: o.target, foot: 'your target' }] : [])]
}

/**
 * Higher Lower: the thrown darts, then the score that beats the high bar (`highHint`) in the next
 * slot: "61+" over "in 3 darts · beats 60", or "beats 60" on the last dart. A visit a miss
 * locked is over: the slots left are not thrown, with no next dart.
 */
export function hiloSlots(o: { darts: ThrownDart[]; hint: { need: number; high: number } | null; locked?: boolean }): Slot[] {
  const done = o.darts.slice(0, DARTS_PER_VISIT).map((d, i) => thrownSlot(d, i, (d.score ?? 0) > 0, String(d.score ?? 0)))
  if (o.locked) return [...done, ...notThrown(done.length)]
  const left = DARTS_PER_VISIT - done.length
  if (!o.hint || left === 0) return [...done, ...openSlots(done.length, [])]
  const { need, high } = o.hint
  const within = left > 1 ? `in ${left} darts` : ''
  const foot = [within, `beats ${high}`].filter(Boolean).join(' · ')
  const [next, ...rest] = openSlots(done.length, [{ label: `${need}+`, foot }])
  const aria = `Dart ${done.length + 1}: needs ${need} or more ${within ? `${within} ` : ''}to beat HIGH ${high}`
  return [...done, { ...next, aria }, ...rest]
}

/** Shanghai: the thrown darts (what each scored on the round's number), then the kinds still missing for a Shanghai, treble first, while three darts can still make one. */
export function shanghaiSlots(o: { darts: ThrownDart[]; hits: boolean[]; target: number; suggest: string[] }): Slot[] {
  const done = o.darts.slice(0, DARTS_PER_VISIT).map((d, i) => thrownSlot(d, i, o.hits[i], o.hits[i] ? `+${d.score ?? 0}` : '0'))
  const left = DARTS_PER_VISIT - done.length
  const fits = o.suggest.length > 0 && o.suggest.length <= left
  return [...done, ...openSlots(done.length, fits ? o.suggest.map(label => ({ label, foot: 'for a Shanghai' })) : [])]
}

/** Bob's 27: each thrown dart as a hit on the round's double (what it added) or a miss, then the double for the darts left. */
export function bobs27Slots(o: { darts: ThrownDart[]; target: number }): Slot[] {
  const done = o.darts.slice(0, DARTS_PER_VISIT).map((d, i) => {
    const hit = isHit({ segment: { number: d.segment?.number ?? 0, multiplier: d.segment?.multiplier ?? 0 } }, o.target)
    return thrownSlot(d, i, hit, hit ? `+${valueOf(o.target)}` : 'No hit')
  })
  return [
    ...done,
    ...openSlots(
      done.length,
      Array.from({ length: DARTS_PER_VISIT - done.length }, (_, i) => ({
        label: targetLabel(o.target),
        foot: `Dart ${done.length + i + 1}`,
      })),
    ),
  ]
}

/** Killer: each thrown dart with what it did ("Christoph −1", "Killer!", "No effect"), then the dart
 *  worth throwing next; a visit that no longer counts (its thrower is out) is over. */
export function killerSlots(o: {
  darts: ThrownDart[]
  effects: readonly { text: string; hit: boolean }[]
  locked: boolean
  suggest: { label: string; foot: string } | null
}): Slot[] {
  const done = o.darts.slice(0, DARTS_PER_VISIT).map((d, i) => {
    const e = o.effects.at(i) ?? { text: 'No effect', hit: false }
    const slot = thrownSlot(d, i, e.hit, e.text)
    return { ...slot, aria: `Dart ${i + 1}: ${slot.label}, ${e.text}` }
  })
  return [...done, ...(o.locked ? notThrown(done.length) : openSlots(done.length, o.suggest ? [o.suggest] : []))]
}

type SoccerEffect = 'ball' | 'goal' | 'repeat' | 'wasted' | 'none'
/** What a dart did, in the words of what its thrower was after: a shot with the ball, winning it without. */
const soccerEffect = (outcome: SoccerEffect, withBall: boolean): string =>
  ({ ball: 'Ball won', goal: 'Goal', repeat: 'Already scored', wasted: 'Double wasted', none: withBall ? 'No goal' : 'Ball not won' })[
    outcome
  ]

/** Dart Soccer: each thrown dart with what it did ("Goal", "Ball won", "Already scored"), then the next dart: any double
 *  with the ball, the bull without it; once the game is won the visit is over. */
export function soccerSlots(o: {
  darts: ThrownDart[]
  outcomes: readonly SoccerEffect[]
  /** Per thrown dart: whether the side had the ball when it landed (`heldBall`). */
  withBall: readonly boolean[]
  /** Whether it has the ball for the next dart. */
  hasBall: boolean
  /** Doubles must be unique: the next dart needs one the side hasn't scored on. */
  unique?: boolean
  locked: boolean
}): Slot[] {
  const done = o.darts.slice(0, DARTS_PER_VISIT).map((d, i) => {
    const outcome = o.outcomes.at(i) ?? 'none'
    const effect = soccerEffect(outcome, o.withBall.at(i) ?? o.hasBall)
    const slot = thrownSlot(d, i, outcome === 'ball' || outcome === 'goal', effect)
    return { ...slot, aria: `Dart ${i + 1}: ${slot.label}, ${effect}` }
  })
  const next = o.hasBall ? { label: 'D', foot: o.unique ? 'A new double' : 'Any double' } : { label: '25', foot: 'Bull wins the ball' }
  return [...done, ...(o.locked ? notThrown(done.length) : openSlots(done.length, [next]))]
}

/** Missions: each thrown dart with what it did to the step ("+1", "Done", "Reset" when it ended the
 *  attempt), then the next dart; a visit that no longer counts (locked) is over. */
export function missionSlots(o: { darts: ThrownDart[]; chips: readonly { gain: number; outcome: string }[]; locked: boolean }): Slot[] {
  const done = o.darts.slice(0, DARTS_PER_VISIT).map((d, i) => {
    const c = o.chips.at(i) ?? { gain: 0, outcome: 'go' }
    const fail = c.outcome === 'fail'
    const done = c.outcome === 'done'
    const slot = thrownSlot(d, i, fail || c.gain > 0 || done, fail ? 'Reset' : done ? 'Done' : signed(c.gain))
    const said = fail ? 'ends the attempt' : done ? 'completes the step' : c.gain > 0 ? signed(c.gain) : 'no progress'
    return { ...slot, aria: `Dart ${i + 1}: ${slot.label}, ${said}`, alert: fail }
  })
  return [...done, ...(o.locked ? notThrown(done.length) : openSlots(done.length, []))]
}

/** Bomb Defusal: each dart with what it did to its wire ("57 → 40", "Wire 3 cut", "Bust"), then the
 *  live wire's route; a cut, a bust or no outshot ends the visit. */
export function defuseSlots(o: {
  darts: ThrownDart[]
  visit: readonly { wire: number; points: number; result: 'scored' | 'cut' | 'bust' | 'noout' }[]
  before: readonly number[]
  live: number | null
  route: readonly string[] | null
  locked: boolean
}): Slot[] {
  const done = o.darts.slice(0, DARTS_PER_VISIT).map((d, i) => {
    const v = o.visit.at(i)
    const text = !v
      ? ''
      : v.result === 'cut'
        ? `Wire ${v.wire + 1} cut`
        : v.result === 'bust'
          ? 'Bust'
          : v.result === 'noout'
            ? 'No outshot'
            : `${o.before[i]} → ${o.before[i] - v.points}`
    const slot = thrownSlot(d, i, v !== undefined && v.result !== 'bust' && v.points > 0, text)
    return { ...slot, aria: `Dart ${i + 1}: ${slot.label}, ${text || 'no score'}`, alert: v?.result === 'bust' || v?.result === 'noout' }
  })
  if (o.locked || o.live === null) return [...done, ...notThrown(done.length)]
  return [
    ...done,
    ...openSlots(
      done.length,
      (o.route ?? []).map((label, i) => ({ label, foot: `Dart ${done.length + i + 1}` })),
    ),
  ]
}

/** Dungeon: the thrown darts with their score, or once the visit resolved the damage each dealt. */
export function dungeonSlots(o: { darts: ThrownDart[]; damage: readonly number[] | null }): Slot[] {
  const done = o.darts.slice(0, DARTS_PER_VISIT).map((d, i) => {
    const score = d.score ?? 0
    const damage = o.damage?.at(i)
    const slot = thrownSlot(d, i, score > 0, damage === undefined ? String(score) : `${damage} dmg`)
    return damage === undefined ? slot : { ...slot, aria: `Dart ${i + 1}: ${slot.label}, ${damage} damage` }
  })
  return [...done, ...openSlots(done.length, [])]
}

/** A visit that is over early: the slots from `from` on are not thrown, with no next dart. */
function notThrown(from: number): Slot[] {
  return openSlots(from, []).map((s, k): Slot => ({ ...s, kind: 'empty-later', aria: `Dart ${from + k + 1}: not thrown` }))
}

/** Cricket: the thrown darts with what each did ("3 marks", "+57" when it only scored, "2 marks +40"
 *  when it did both), then the next dart. A dart on a number every team has closed is dead: its
 *  label is crossed out and it is no hit. A visit that won the leg is over: the slots left are not
 *  thrown. */
export function cricketSlots(o: {
  darts: ThrownDart[]
  effects: readonly { marks: number; points: number }[]
  targets: readonly number[]
  locked: boolean
}): Slot[] {
  const done = o.darts.slice(0, DARTS_PER_VISIT).map((d, i): Slot => {
    const label = d.segment?.name || 'Miss'
    // No effect is kept for a dart thrown after the leg was won: it counted for nothing, it is no dead number
    const effect = o.effects.at(i)
    if (!effect) return { ...thrownSlot(d, i, false, '0'), aria: `Dart ${i + 1}: ${label}, did not count` }
    const { marks, points } = effect
    const onTarget = dartMarks(d.segment ?? {}, o.targets) > 0
    if (onTarget && marks === 0 && points === 0) {
      return {
        kind: 'miss',
        label,
        points: 'Closed',
        foot: '',
        aria: `Dart ${i + 1}: ${label}, number already closed, no mark`,
        struck: true,
      }
    }
    const said = [marks ? plural(marks, 'mark') : '', points ? `+${points}` : ''].filter(Boolean).join(' ')
    return { ...thrownSlot(d, i, marks > 0 || points > 0, said || '0'), aria: `Dart ${i + 1}: ${label}, ${said || 'no mark'}` }
  })
  return [...done, ...(o.locked ? notThrown(done.length) : openSlots(done.length, []))]
}

/** The checkout labels to highlight on the board: only X01's next suggested dart. ATC's
 *  suggestion is a bare target number, not a checkout; the board shows its whole wedge. */
export function boardCheckoutTargets(slots: Slot[], isX01: boolean): string[] {
  return isX01 ? slots.filter(s => s.kind === 'suggested-next').map(s => s.label) : []
}
