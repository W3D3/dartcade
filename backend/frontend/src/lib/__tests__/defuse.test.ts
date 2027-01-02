import { describe, expect, it } from 'vitest'
import type { DefuseGame } from '../api/game-ws'
import { calloutFor } from '../callouts'
import { defuseClockCall, eventCalls } from '../caller/calls'
import { defuseSlots } from '../dartSlots'
import { expectedScore, leavesBefore, liveTag, msLeft, nextOffset, presetLine, tierPath, timeCall, urgency, wireFx } from '../defuse/view'
import { extremes, timeWent, wireTimes } from '../defuse/result'
import { parseSnapshot, type Snapshot } from '../ws'
import { PRESETS } from '$shared/defuse'
import fixture from './fixtures/x01-snapshot.json'

const base = parseSnapshot(fixture)!
const wire = (
  colour: 'grey' | 'blue' | 'yellow',
  number: number,
  o: Partial<DefuseGame['wires'][number]> = {},
): DefuseGame['wires'][number] => ({
  colour,
  number,
  cut: false,
  cutBy: null,
  cutAt: null,
  left: null,
  busts: 0,
  ...o,
})
const game = (o: Partial<DefuseGame> = {}): DefuseGame => ({
  currentVisitDarts: [],
  totalDarts: [0, 0],
  totalVisits: [0, 0],
  cfg: { difficulty: 'normal', penaltyS: 15, bullValue: '25_50', timeS: 225 },
  phase: 'game',
  wires: [wire('grey', 32), wire('blue', 57, { left: 57 }), wire('grey', 18)],
  live: 1,
  route: ['S17', 'D20'],
  visit: [],
  startedAt: 1_000,
  deadline: 226_000,
  serverNow: 1_000,
  timeLeftMs: null,
  elapsedMs: null,
  outcome: null,
  boom: null,
  busts: 0,
  darts: 0,
  order: [0, 1],
  currentPlayer: 0,
  nextPlayer: 1,
  winner: null,
  visitLocked: false,
  ...o,
})
const snap = (g: DefuseGame): Snapshot => ({ ...base, gameId: 'defuse', game: g })
const dart = (name: string, number: number, multiplier: 0 | 1 | 2 | 3) => ({
  segment: { name, number, bed: 'SingleOuter' as const, multiplier },
  score: number * multiplier,
})

describe('the clock', () => {
  it('shows the full time before the first dart, the result once over', () => {
    expect(msLeft(game({ startedAt: null, deadline: null }), 5_000)).toBe(225_000)
    expect(msLeft(game(), 100_000)).toBe(126_000)
    expect(msLeft(game(), 300_000)).toBe(0)
    expect(msLeft(game({ outcome: 'defused', timeLeftMs: 4_000 }), 300_000)).toBe(4_000)
  })
  it('counts down on the server time when the clock of this device is off', () => {
    // The device runs 20 s behind: a dart the server timed at 100 s arrives at the device's 80 s
    const offset = nextOffset(null, 100_000, 80_000, 0)
    expect(offset).toBe(20_000)
    expect(msLeft(game(), 80_000 + offset)).toBe(126_000)
    // Ahead by 20 s, the screen would hit 0 early without it
    expect(msLeft(game(), 246_000 + nextOffset(null, 226_000, 246_000, 0))).toBe(0)
    expect(msLeft(game(), 236_000 + nextOffset(null, 216_000, 236_000, 0))).toBe(10_000)
  })
  it('learns the offset only from a snapshot a new input caused', () => {
    expect(nextOffset(undefined, 100_000, 400_000, 0)).toBe(0)
    expect(nextOffset(100_000, 100_000, 400_000, 5_000)).toBe(5_000)
    expect(nextOffset(100_000, null, 400_000, 5_000)).toBe(5_000)
    expect(nextOffset(100_000, 130_000, 125_000, 5_000)).toBe(5_000)
    expect(nextOffset(100_000, 130_000, 120_000, 5_000)).toBe(10_000)
  })
  it('turns urgent in the last 30 s, then the last 10 s', () => {
    expect([31_000, 30_000, 10_001, 10_000].map(urgency)).toEqual(['calm', 'hurry', 'hurry', 'final'])
  })

  it('calls 30 and 10 seconds once each, as the clock passes them', () => {
    expect(timeCall(30_400, 29_900, true)).toBe(30)
    expect(timeCall(29_900, 29_400, true)).toBeNull()
    expect(timeCall(10_050, 9_990, true)).toBe(10)
    expect(timeCall(40_000, 35_000, true)).toBeNull()
  })

  it('calls nothing on a page opened under 30 s, after a penalty jumps past it, or once the clock stopped', () => {
    expect(timeCall(null, 25_000, true)).toBeNull()
    expect(timeCall(35_000, 20_000, true)).toBeNull()
    expect(timeCall(30_400, 29_900, false)).toBeNull()
  })

  it("says the pack's warning, else the number", () => expect(defuseClockCall(30)).toEqual([['seconds_30', '30']]))
})

describe('the slots', () => {
  it('say what each dart did, then the route at the live wire', () => {
    const g = game({ visit: [{ wire: 1, points: 17, result: 'scored' }] })
    const slots = defuseSlots({
      darts: [dart('S17', 17, 1)],
      visit: g.visit,
      before: leavesBefore(g),
      live: 1,
      route: ['D20'],
      locked: false,
    })
    expect(slots.map(s => [s.label, s.points, s.foot])).toEqual([
      ['S17', '57 → 40', ''],
      ['D20', '', 'Dart 2'],
      ['', '', ''],
    ])
  })
  it('end the visit on a cut: no route and no next wire for the darts left', () => {
    const slots = defuseSlots({
      darts: [dart('D16', 16, 2)],
      visit: [{ wire: 0, points: 32, result: 'cut' }],
      before: [32],
      live: 1,
      route: null,
      locked: true,
    })
    expect(slots[0]).toMatchObject({ points: 'Wire 1 cut', alert: false })
    expect(slots.slice(1).map(s => [s.label, s.foot])).toEqual([
      ['', ''],
      ['', ''],
    ])
  })
  it('end the visit on a bust', () => {
    const slots = defuseSlots({
      darts: [dart('T20', 20, 3)],
      visit: [{ wire: 1, points: 0, result: 'bust' }],
      before: [57],
      live: 1,
      route: null,
      locked: true,
    })
    expect(slots[0]).toMatchObject({ points: 'Bust', alert: true })
    expect(slots.slice(1).every(s => s.label === '')).toBe(true)
  })
  it('end the visit at no outshot', () => {
    const slots = defuseSlots({
      darts: [dart('S10', 10, 1), dart('S3', 3, 1)],
      visit: [
        { wire: 1, points: 10, result: 'scored' },
        { wire: 1, points: 3, result: 'noout' },
      ],
      before: [36, 26],
      live: 1,
      route: null,
      locked: true,
    })
    expect(slots.map(s => s.points)).toEqual(['36 → 26', 'No outshot', ''])
    expect(slots[1].alert).toBe(true)
  })
})

describe('the result', () => {
  it('times each wire from the cut before it, the boom wire to the end', () => {
    const g = game({
      outcome: 'boom',
      elapsedMs: 210_000,
      boom: { wire: 1, left: 24 },
      wires: [wire('grey', 32, { cut: true, cutAt: 20_000 }), wire('blue', 57, { busts: 2 }), wire('grey', 18)],
    })
    expect(wireTimes(g)).toEqual([20_000, 190_000, null])
    expect(timeWent(g)).toEqual({ cut: 'Wires 1–1 · 0:20', boom: 'Wire 2 · 3:10, 2 busts' })
  })

  it('marks the fastest and slowest cut wire, and neither for a lone one', () => {
    const w = [wire('grey', 1, { cutAt: 50_000 }), wire('grey', 2, { cutAt: 70_000 }), wire('grey', 3, { cutAt: 160_000 }), wire('grey', 4)]
    expect(extremes(wireTimes({ wires: w }), w)).toEqual({ fastest: 1, slowest: 2 })
    expect(extremes([50_000, null], [w[0], w[3]])).toEqual({ fastest: null, slowest: null })
  })
})

describe('callouts and calls', () => {
  it('plays Defused or Boom once, on the step that ends the bomb', () => {
    const before = game()
    const done = game({ outcome: 'defused', timeLeftMs: 4_000, wires: before.wires.map(w => ({ ...w, cut: true, cutBy: 1 })), live: null })
    expect(calloutFor(snap(before), snap(done))).toMatchObject({ kind: 'defused', timeLeft: '0:04', wires: '3/3' })
    expect(calloutFor(snap(done), snap(done))).toBeNull()
    expect(calloutFor(snap(before), snap(game({ outcome: 'boom', boom: { wire: 1, left: 24 } })))).toMatchObject({
      kind: 'boom',
      wire: 2,
      line: '1 big dart · 24 of 57 left',
    })
  })
  it('calls a cut, the wrong wire and the end', () => {
    const before = game()
    expect(eventCalls(snap(before), snap(game({ wires: [wire('grey', 32, { cut: true }), ...before.wires.slice(1)] })))).toEqual([
      ['wire_cut'],
    ])
    expect(eventCalls(snap(before), snap(game({ visit: [{ wire: 1, points: 0, result: 'bust' }] })))).toEqual([
      ['wrong_wire', 'busted', '0'],
    ])
    expect(
      eventCalls(
        snap(before),
        snap(
          game({
            visit: [
              { wire: 1, points: 17, result: 'scored' },
              { wire: 1, points: 19, result: 'noout' },
            ],
          }),
        ),
      ),
    ).toEqual([['0']])
    expect(eventCalls(snap(before), snap(game({ outcome: 'boom' })))).toEqual([['boom']])
    expect(eventCalls(snap(before), snap(game({ totalVisits: [1, 0] })))).toEqual([['require_57', ['you_require', '57']]])
  })
  it('says what the first wire needs at the start, not on a reload mid-game', () => {
    const start = game({
      live: 0,
      wires: [wire('grey', 32, { left: 32 }), wire('blue', 57), wire('grey', 18)],
      startedAt: null,
      deadline: null,
    })
    expect(eventCalls(null, snap(start))).toEqual([['require_32', ['you_require', '32']]])
    expect(eventCalls(null, snap(game({ visit: [{ wire: 1, points: 20, result: 'scored' }] })))).toEqual([])
    expect(eventCalls(null, snap(game({ totalVisits: [1, 0] })))).toEqual([])
    expect(eventCalls(null, snap(game({ outcome: 'boom' })))).toEqual([])
  })
  it('says only the cut when a wire is cut, and names the next wire when the next visit starts', () => {
    const before = game({ live: 0, wires: [wire('grey', 32, { left: 12 }), wire('blue', 57), wire('grey', 18)] })
    const wires = [wire('grey', 32, { cut: true }), wire('blue', 57, { left: 57 }), wire('grey', 18)]
    const cut = game({ wires, live: 1, route: null, visitLocked: true, visit: [{ wire: 0, points: 12, result: 'cut' }] })
    expect(eventCalls(snap(before), snap(cut))).toEqual([['wire_cut']])
    const next = game({ wires, live: 1, totalVisits: [1, 0], currentPlayer: 1 })
    expect(eventCalls(snap(cut), snap(next))).toEqual([['require_57', ['you_require', '57']]])
  })
  it('says the wire again for the next visit after a failed one, and nothing when the visit just ends', () => {
    const failed = game({ visit: [1, 2, 3].map(() => ({ wire: 1, points: 10, result: 'scored' as const })), visitLocked: false })
    expect(eventCalls(snap(game({ visit: failed.visit.slice(0, 2) })), snap(failed))).toEqual([])
    expect(eventCalls(snap(failed), snap(game({ totalVisits: [1, 0], currentPlayer: 1 })))).toEqual([['require_57', ['you_require', '57']]])
  })
})

describe('tiers', () => {
  it('names a wire by how hard it is', () => expect(liveTag(wire('yellow', 120, { left: 60 }))).toBe('2 BIG DARTS · 60 LEFT'))

  it('gives each colour its own shape', () => {
    const shapes = (['grey', 'blue', 'yellow'] as const).map(c => tierPath(c, 6, 6, 5))
    expect(new Set(shapes).size).toBe(3)
  })
})

describe('expectedScore', () => {
  it("adds up each wire's score: a fixed number's own, a colour's average", () => {
    // 60 is S20 S20 S20: 3; 90 is S10 T20 S20: 6
    expect(expectedScore({ ...PRESETS.normal, wires: [60, 90, 60, 90] }, '25_50')).toBe(18)
    // grey deals 1 to 60: singles, 1, 2 or 3 darts, 2 on average
    expect(expectedScore({ ...PRESETS.normal, wires: ['grey', 60, 60, 60] }, '25_50')).toBe(11)
    // a random wire averages its colours
    expect(expectedScore({ ...PRESETS.normal, wires: ['random', 60, 60, 60], colours: ['grey'] }, '25_50')).toBe(11)
  })
})

describe('the setup line', () => {
  it("says a preset's wires, its players' average and its time", () => {
    expect(presetLine('normal', 540)).toBe('3 grey, 3 blue · for an average of about 40 · 9:00')
    expect(presetLine('extreme', 540)).toBe('1 grey, 4 blue, 3 yellow · for an average of about 70 · 9:00')
  })
})

describe('wireFx', () => {
  const wires = (...cut: boolean[]) =>
    cut.map(c => ({ colour: 'grey' as const, number: 20, cut: c, cutBy: null, cutAt: null, left: null, busts: 0 }))
  const at = (darts: number, ...cut: boolean[]) => ({ darts, wires: wires(...cut) })

  it('plays nothing for the first snapshot', () => {
    expect(wireFx(null, at(5, false, false))).toBeNull()
  })

  it('shakes on any one new dart and names no wire', () => {
    expect(wireFx(at(3, false, false), at(4, false, false))).toEqual({ cut: null })
  })

  it('names the wire a new dart cut', () => {
    expect(wireFx(at(3, true, false), at(4, true, true))).toEqual({ cut: 1 })
  })

  it('stays quiet for a snapshot with no new dart, a correction, an undo and a jump after a reconnect', () => {
    const before = at(4, false, false)
    expect(wireFx(before, at(4, false, false))).toBeNull()
    expect(wireFx(before, at(4, true, false))).toBeNull()
    expect(wireFx(before, at(3, false, false))).toBeNull()
    expect(wireFx(before, at(9, true, true))).toBeNull()
  })
})
