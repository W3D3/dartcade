import { describe, it, expect, vi } from 'vitest'
import { render } from 'svelte/server'
import type { KillerGame, Snapshot } from '$lib/api'
import { configMeta, killerGame, type KillerConfig, type KillerState } from '../../../../src/games/killer.js'
import { seededRng } from '../../../../src/session/rng.js'
import KillerMatch from '$lib/components/killer/KillerMatch.svelte'
import WinScreen from '$lib/components/WinScreen.svelte'
import { killerWin } from '$lib/winScreen'
import GameSettings from '$lib/components/GameSettings.svelte'
import { eventCalls } from '$lib/caller/calls'
import { killerSlots } from '$lib/dartSlots'
import {
  boardMarks,
  drawnLine,
  drawResult,
  effectText,
  howItWorks,
  killerMeta,
  lastVisitLine,
  phoneLine,
  placingLine,
  rulesTable,
  suggestion,
  winnerLine,
} from '$lib/killer/view'

// The options carry tooltips, which need the Tooltip.Provider that App mounts
vi.mock('bits-ui', async importOriginal => ({
  ...(await importOriginal<typeof import('bits-ui')>()),
  Tooltip: { Root: () => {}, Trigger: () => {}, Portal: () => {}, Content: () => {} },
}))

const NAMES = ['Lena', 'Christoph', 'Max', 'Anna']
const RING: Record<string, number> = { S: 1, D: 2, T: 3 }
const seg = (l: string) => (l === 'M' ? { number: 0, multiplier: 0 } : { number: Number(l.slice(1)), multiplier: RING[l[0]] })
const ev = (kind: string, data: unknown = {}) => ({ kind, data }) as never

/** Plays visits (dart labels) through the real reducer; the last one left open when `open`. */
function play(s: KillerState, visits: string[], open = false): KillerState {
  visits.forEach((v, n) => {
    s = killerGame.onBoardEvent(s, ev('visit.opened')).state
    for (const l of v.split(' ').filter(Boolean)) s = killerGame.onBoardEvent(s, ev('dart.detected', { dart: { segment: seg(l) } })).state
    if (!open || n < visits.length - 1) s = killerGame.onBoardEvent(s, ev('takeout.finished')).state
  })
  return s
}
/** Seat i owns 7, 14, 11, 20 (Killer-Party's numbers). */
function start(c: Partial<KillerConfig> = {}, n = 4): KillerState {
  return {
    ...killerGame.init(
      { ...killerGame.defaultConfig, ...c },
      NAMES.slice(0, n).map(name => ({ name })),
    ),
    numbers: [7, 14, 11, 20].slice(0, n),
  }
}
const view = (s: KillerState, open: string[] = []): KillerGame => ({
  ...killerGame.view(s, []),
  bullOff: null,
  currentVisitDarts: open.map(l => ({ segment: { name: l, ...seg(l) }, score: 0 })) as never,
  totalDarts: [],
  totalVisits: [],
})
const who = NAMES.map(name => ({ name, face: null }))

// Lena becomes a killer and takes Christoph to 2; Christoph misses; Max misses; Anna becomes a killer
const midGame = () => play(start(), ['D7 D14 M', 'M', 'S11', 'D20'])

describe('killer view helpers', () => {
  it('header line and rules table', () => {
    expect(killerMeta(view(midGame()), 4)).toBe('4 players · 3 lives · doubles · Round 2')
    expect(rulesTable(killerGame.defaultConfig)).toEqual([
      ['Lives', '3'],
      ['Kill ring', 'Doubles'],
      ['Become a killer', '1 hit on your own double'],
      ['Own double as a killer', '−1 life'],
      ['Numbers', 'Random'],
    ])
    expect(howItWorks({ ...killerGame.defaultConfig, numbers: 'throw' })[0].text).toContain('other hand')
  })

  it('marks the board: your own ring while arming; everyone else’s once a killer, your own in red, the out ones grey', () => {
    let s = start({ lives: 1 })
    expect(boardMarks(view(s))).toEqual([{ number: 7, tone: 'target' }])
    s = play(s, ['D7 D14'])
    s = play(s, ['M', 'M']) // back to Lena, Christoph out
    expect(boardMarks(view(s))).toEqual([
      { number: 7, tone: 'own' },
      { number: 14, tone: 'out' },
      { number: 11, tone: 'target' },
      { number: 20, tone: 'target' },
    ])
    expect(boardMarks(view({ ...s, cfg: { ...s.cfg, ownHit: 'nothing' } }))[0].number).toBe(14)
  })

  it('last visit lines, from each seat’s view', () => {
    const g = view(play(midGame(), ['D14']))
    expect(lastVisitLine(g, 1, NAMES)).toBe('Lena hit D14 · −1 life')
    expect(lastVisitLine(g, 2, NAMES)).toBe('Missed D11 · 1 visit arming')
    expect(lastVisitLine(g, 3, NAMES)).toBe('Hit D20 · now a killer')
    expect(phoneLine(g, 2, false)).toBe('Needs D11 to become a killer')
    expect(phoneLine(g, 3, true)).toBe('Up next · Killer')
  })

  it('the dart line and the suggestion: the weakest player still in', () => {
    const s = play(midGame(), ['D14 S7'], true)
    const g = view(s, ['D14', 'S7'])
    expect(g.darts.map(d => effectText(d.effect, NAMES))).toEqual(['Christoph −1', 'No effect'])
    expect(suggestion(g, NAMES)).toEqual({ label: 'D14', foot: 'takes Christoph out' })
    const slots = killerSlots({
      darts: g.currentVisitDarts,
      effects: g.darts.map(d => ({ text: effectText(d.effect, NAMES), hit: d.effect.kind !== 'none' })),
      locked: g.visitLocked,
      suggest: suggestion(g, NAMES),
    })
    expect(slots.map(x => [x.label, x.points])).toEqual([
      ['D14', 'Christoph −1'],
      ['S7', 'No effect'],
      ['D14', ''],
    ])
  })

  it('the draw: who drew what, and the last dart', () => {
    let s = killerGame.init(
      { ...killerGame.defaultConfig, numbers: 'throw' },
      NAMES.slice(0, 3).map(name => ({ name })),
      seededRng(1),
    )
    s = play(s, ['S7', 'T7 M D14'])
    s = play(s, ['S7'], true)
    const g = view(s)
    expect(drawnLine(g, 0)).toBe('Hit S7 first try')
    expect(drawnLine(g, 1)).toBe('Hit D14 after 3 tries')
    expect(drawResult(g)).toEqual({ number: '7', result: 'taken' })
    expect(boardMarks(g).map(m => m.tone)).toEqual(['taken', 'taken'])
  })

  it('the result: placings and the winner’s line', () => {
    // Lena takes Christoph out, Anna takes Max and then Lena
    let s = play(start({ lives: 1 }), ['D7 D14', 'M', 'D20 D11'])
    s = play(s, ['M', 'D7'], true)
    const g = view(s)
    expect(g.winner).toBe(3)
    expect(g.seats.map(x => x.place)).toEqual([2, 4, 3, 1])
    expect(winnerLine(g, NAMES)).toBe('1 life left · took Lena’s last life with D7 in round 2')
    expect(placingLine(g, 1, NAMES)).toBe('Out in round 1 · never became a killer')
    expect(placingLine(g, 0, NAMES)).toBe('Out in round 2 · Anna hit D7')
    expect(placingLine(g, 3, NAMES)).toBe('Winner · 1 life left')
  })
})

const matchProps = (game: KillerGame, layout: 'party' | 'phone' | 'duel', o: Record<string, unknown> = {}) => ({
  game,
  who,
  darts: game.currentVisitDarts,
  layout,
  canThrow: true,
  locked: false,
  canUndo: true,
  next: { label: 'Next player', prominent: true, enabled: true },
  onUndo: () => {},
  onNext: () => {},
  onBoardClick: () => {},
  ...o,
})

describe('KillerMatch', () => {
  it('party rows: the number, the hearts, the Killer badge, Can hit and the lives taken', () => {
    const out = render(KillerMatch, { props: matchProps(view(play(midGame(), ['M', 'M', 'M', 'M'])), 'party') }).body
    expect(out).toContain('aria-label="Lena, throwing, killer, number 7, 3 of 3 lives"')
    expect(out).toContain('aria-label="Christoph, up next, number 14, 2 of 3 lives"')
    expect(out).toContain('2 of 3 lives left')
    expect(out).toContain('Can hit')
    expect(out).toContain('D14 · D11 · D20')
    expect(out).toContain('Needs D11')
    expect((out.match(/Killer<\/span>/g) ?? []).length).toBe(2) // Lena's and Anna's badges
  })

  it('a player who is out: grey, Out · place, the last visit', () => {
    const s = play(start({ lives: 1 }), ['D7 D14'])
    const out = render(KillerMatch, { props: matchProps(view(s), 'party') }).body
    expect(out).toContain('Out · 4th')
    expect(out).toContain('Out in round 1 · 4th')
  })

  it('the phone: compact rows, the thrower’s card, the visit', () => {
    const s = play(midGame(), ['M', 'M', 'M', 'D14'], true)
    const out = render(KillerMatch, { props: matchProps(view(s, ['D14']), 'phone') }).body
    expect(out).toContain('Needs D11 to become a killer')
    expect(out).toContain('This visit: 1 life taken')
    expect(out).toContain('Can hit · not D20')
  })

  it('the draw: a "?" for the thrower, Shuffle and Start for the host', () => {
    let s = killerGame.init(
      { ...killerGame.defaultConfig, numbers: 'throw' },
      NAMES.map(name => ({ name })),
      seededRng(1),
    )
    s = play(s, ['S7', 'S14', 'S14'], true)
    const out = render(KillerMatch, { props: matchProps(view(s), 'party', { host: true }) }).body
    expect(out).toContain('Hit 14 · taken · throw again')
    expect(out).toContain('Shuffle the rest')
    expect(out).toContain('Start · 2 to go')
    expect(out).toContain('How it works')
    expect(render(KillerMatch, { props: matchProps(view(s), 'party') }).body).not.toContain('Shuffle the rest')
  })
})

/** A finished game's snapshot, as the win screen gets it: the server's places, and who forfeited. */
const finishedSnap = (g: KillerGame, forfeited: number[] = []) =>
  ({
    gameId: 'killer',
    sessionId: 's',
    status: 'finished',
    players: NAMES.slice(0, g.seats.length).map(name => ({ name })),
    seats: g.seats.map((_, i) => ({
      userId: null,
      avatar: { kind: 'none' },
      bot: null,
      boardName: null,
      forfeited: forfeited.includes(i),
    })),
    results: g.seats.map((s, i) => ({ placement: s.place ?? i + 1, forfeited: forfeited.includes(i) })),
    game: g,
  }) as unknown as Snapshot & { game: KillerGame }

describe('the win screen', () => {
  // Lena takes Christoph out, Anna takes Max and then Lena
  const party = () => {
    let s = play(start({ lives: 1 }), ['D7 D14', 'M', 'D20 D11'])
    s = play(s, ['M', 'D7'], true)
    return view(s)
  }

  it('places by elimination order, each row saying how that player went out', () => {
    const w = killerWin(finishedSnap(party()))
    expect(w).toMatchObject({ mode: 'killer', layout: 'party', kicker: 'Last one standing', columns: ['Number', 'Lives', 'Taken'] })
    expect(w.competitors.map(c => [c.name, c.placement, c.score, c.sub, c.cells])).toEqual([
      ['Anna', 1, 2, 'Winner · 1 life left', ['20', '1', '2']],
      ['Lena', 2, 1, 'Out in round 2 · Anna hit D7', ['7', '0', '1']],
      ['Max', 3, 0, 'Out in round 1 · never became a killer', ['11', '0', '0']],
      ['Christoph', 4, 0, 'Out in round 1 · never became a killer', ['14', '0', '0']],
    ])
    expect(w.note).toBe('1 life left · took Lena’s last life with D7 in round 2')
    expect(w.highlights.map(h => [h.label, h.name])).toEqual([
      ['Most lives taken', 'Anna'],
      ['Fastest killer', 'Lena'],
    ])
  })

  it('two players: the duel compares lives taken, lives left and the darts to become a killer', () => {
    let s = play(start({}, 2), ['D7 D14 D14', 'D14'])
    s = play(s, ['D14'], true)
    const w = killerWin(finishedSnap(view(s)))
    expect(w.layout).toBe('duel')
    expect(w.stats.map(r => [r.label, r.values])).toEqual([
      ['Lives taken', ['3', '0']],
      ['Lives left', ['3', '0']],
      ['Darts to become a killer', ['1', '1']],
    ])
  })

  // Fewer darts is better; a player who never became a killer has none and loses the bar
  it.each([
    { armed: 'both', c: {}, visits: ['D7 D14 D14', 'D14'], last: 'D14', values: ['1', '1'], share: 0.5 },
    { armed: 'only the winner', c: {}, visits: ['D7 D14 D14', 'M'], last: 'D14', values: ['1', '—'], share: 1 },
    // Christoph arms on D14, then takes his own last life on it
    { armed: 'only the runner-up', c: { lives: 1 }, visits: ['M'], last: 'D14 D14', values: ['—', '1'], share: 0 },
    // Nobody armed before Christoph forfeited
    { armed: 'neither', c: {}, visits: ['M'], last: null, values: ['—', '—'], share: 0.5 },
  ] as const)('the duel’s darts bar when $armed became a killer', ({ c, visits, last, values, share }) => {
    let s = play(start(c, 2), [...visits])
    if (last) s = play(s, [last], true)
    const row = killerWin(finishedSnap(view(s), last ? [] : [1])).stats.find(r => r.label === 'Darts to become a killer')
    expect(row).toMatchObject({ values, share })
  })

  it('a forfeit: the forfeited seat says so', () => {
    const g = view(play(start(), ['D7 D14']))
    const w = killerWin(finishedSnap(g, [1]))
    expect(w.competitors.find(c => c.name === 'Christoph')?.sub).toBe('Forfeited')
  })

  it('renders in the shared win screen with its rows and buttons', () => {
    const out = render(WinScreen, {
      props: {
        view: killerWin(finishedSnap(party())),
        title: 'Killer',
        meta: '',
        lobbyName: null,
        board: null,
        saved: false,
        primary: { label: 'Rematch', onclick: () => {} },
      },
    }).body
    expect(out).toContain('Last one standing')
    expect(out).toContain('Out in round 2 · Anna hit D7')
    expect(out).toContain('Most lives taken')
    expect(out).toContain('Rematch')
  })
})

describe('GameSettings’ Killer fields', () => {
  it('offers every setting, labelled from the backend', () => {
    const out = render(GameSettings, {
      props: { gameId: 'killer', config: killerGame.defaultConfig, defaults: killerGame.defaultConfig, meta: configMeta },
    }).body
    for (const label of [
      'Lives',
      'Become a killer',
      'Numbers',
      'Throw for it',
      'Kill ring',
      'Whole segment',
      'Own number as a killer',
      'Heal',
      'Bull off',
    ])
      expect(out).toContain(label)
    expect(out).not.toContain('Bot speed')
  })
})

describe('the caller', () => {
  const snap = (g: KillerGame) => ({ gameId: 'killer', game: g, sessionId: 's' }) as unknown as Snapshot
  it('calls a new killer, a player out and the win', () => {
    const s0 = start({ lives: 1 }, 2)
    const s1 = play(s0, ['D7'], true)
    expect(eventCalls(snap(view(s0)), snap(view(s1)))).toEqual([['killer']])
    const s2 = play(s1, ['D14'], true)
    expect(eventCalls(snap(view(s1)), snap(view(s2)))).toEqual([['killer_out'], ['gameshot']])
  })
})
