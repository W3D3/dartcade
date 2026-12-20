// The win screen after a game: who won, the final standings and the match stats we keep.
// Placements are the server's (the final snapshot's `results`); the X01 match stats (the details
// page's, from the server) and the legs come from the saved game, once it loads.
import type {
  AtcGame,
  CricketGame,
  GameDetail,
  HiloGame,
  KillerGame,
  MinigolfGame,
  ShanghaiGame,
  Bobs27Game,
  Snapshot,
  StatRow as DetailRow,
  X01Game,
} from './api'
import { whoOf, type Face } from './face.js'
import { atcPlayer, fmtAvg } from './playerStats.js'
import { formatStat, statNumber } from './details/stats.js'
import { duelShare, share } from './details/statBars.js'
import { rulesOf } from './gameViews/rules.js'
import { teamsLabel } from './teams.js'
import { fmtToPar } from './minigolf/match.js'
import { outcomeText } from './hilo/view.js'
import { targetLabel } from './shanghai/view.js'
import { deltaText, outLabel, targetLabel as bobsTarget } from './bobs27/view.js'
import { placingLine, winnerLine } from './killer/view.js'
import { cricketMpr, cricketSides, type CricketSide } from './cricket/view.js'
import { plural } from './fmt.js'

type X01Detail = Extract<GameDetail['detail'], { mode: 'x01' }>

/** One side of the result: a player, or a team in a team game. */
export type Competitor = {
  name: string
  /** Whose picture to draw; null for a team. */
  face: Face | null
  /** The team's players; empty for a single player. */
  members: string[]
  seats: number[]
  placement: number
  /** The big number: legs won (X01) or targets done (Around the Clock). */
  score: number
  /** "2 legs · 80.8 avg" / "21 of 21 · 48 darts". */
  sub: string
  /** Standings cells, in `WinView.columns` order. */
  cells: string[]
}

export type WinLeg = { n: number; name: string; face: Face | null; byWinner: boolean; text: string }
export type StatRow = { label: string; values: [string, string]; share: number }

export type WinView = {
  mode: 'x01' | 'atc' | 'minigolf' | 'hilo' | 'cricket' | 'shanghai' | 'killer' | 'bobs27'
  layout: 'duel' | 'party'
  /** By placement: the winner first. */
  competitors: Competitor[]
  /** "Game shot", above the duel's score and the party's headline. */
  kicker: string
  /** Under the duel's score: "Legs · first to 3". */
  scoreLabel: string
  /** Under the party's headline. */
  note: string
  /** "Christoph checked out 75 with T17 · D12 to take leg 4 in 17 darts." */
  checkout: { name: string; left: number; darts: string; tail: string } | null
  /** Every leg of a match of more than one; empty otherwise. */
  legs: WinLeg[]
  /** The duel's side-by-side match stats. */
  stats: StatRow[]
  /** The standings table's columns (after rank and player). */
  columns: string[]
  /** Party highlights. */
  highlights: { name: string; face: Face | null; label: string; text: string }[]
  /** Cricket only: the last leg's final marks, for the win screen's own MarksGrid (never
   *  animated there — the match is already over). */
  cricketMarks?: { game: CricketGame; sides: CricketSide[] }
}

const pair = (a: string, b: string): [string, string] => [a, b]
const dartName = (d: { segment?: { name?: string } }) => d.segment?.name || 'Miss'
const stat = (detail: GameDetail | null, seat: number, key: string): number | undefined => {
  const p = detail?.game.players.find(s => s.seat === seat)
  return p && Object.hasOwn(p.stats, key) ? p.stats[key] : undefined
}

/** The header's line: the rules, and "A vs B" for two. */
export function winMeta(snapshot: Snapshot): string {
  const n = snapshot.players.length
  const vs = n === 2 ? ` · ${snapshot.players[0].name} vs ${snapshot.players[1].name}` : ''
  if (snapshot.gameId === 'x01') {
    const g = snapshot.game
    const teams = g.teams ? teamsLabel(g.teams) : undefined
    return rulesOf('x01', { ...g.config, firstTo: g.firstTo }, n, { teams }) + (teams ? '' : vs)
  }
  if (snapshot.gameId === 'minigolf') {
    const g = snapshot.game
    return rulesOf('minigolf', g.config, n, { course: { name: g.courseName, holes: g.holeCount } }) + vs
  }
  if (snapshot.gameId === 'cricket') return rulesOf('cricket', snapshot.game.config, n) + vs
  if (snapshot.gameId === 'mission') return rulesOf('mission', { mission: snapshot.game.mission }, n)
  if (snapshot.gameId === 'dungeon') return rulesOf('dungeon', { difficulty: snapshot.game.difficulty, floors: snapshot.game.floors }, n)
  if (snapshot.gameId === 'killer') return rulesOf('killer', snapshot.game.config, n) + vs
  if (snapshot.gameId === 'catch40') return rulesOf('catch40', {}, n) + vs
  return rulesOf(snapshot.gameId, snapshot.game.cfg, n) + vs
}

/** The board everyone threw on; null when the seats used different boards (or none). */
export function sharedBoard(snapshot: Snapshot): string | null {
  const names = new Set(snapshot.seats.map(s => s.boardName))
  const [only] = names
  return names.size === 1 ? (only ?? null) : null
}

/** The server's place per seat, in seat order (a finished game's snapshot always carries them). */
const placesOf = (snapshot: Snapshot): number[] => snapshot.players.map((_, i) => snapshot.results?.[i]?.placement ?? i + 1)

/** One player's side (not a team): who they are and their place; the mode fills the rest. */
function soloCompetitor(snapshot: Snapshot, seat: number, places: number[], c: Pick<Competitor, 'score' | 'sub' | 'cells'>): Competitor {
  return {
    name: snapshot.players[seat].name,
    face: whoOf(snapshot)[seat].face,
    members: [],
    seats: [seat],
    placement: places[seat],
    ...c,
  }
}

const byPlacement = (cs: Competitor[]) => [...cs].sort((a, b) => a.placement - b.placement)

// The Win-Duel artboard's match stats: the details page's rows but 140+ and darts thrown (the
// darts are under each name)
const DUEL_LEAVES_OUT = new Set(['count140', 'dartsThrown'])

/** A details-page row side by side; the bar leans to the better value (fewer darts for best leg). */
function duelRow(row: DetailRow, a: Record<string, number>, b: Record<string, number>): StatRow {
  const [x, y] = [statNumber(row, a) ?? 0, statNumber(row, b) ?? 0]
  return {
    label: row.label,
    values: pair(formatStat(row, a), formatStat(row, b)),
    share: duelShare(row, x, y),
  }
}

function x01Win(snapshot: Snapshot & { game: X01Game }, detail: GameDetail | null): WinView {
  const g = snapshot.game
  const who = whoOf(snapshot)
  const seatsOf: number[][] = g.teams ? g.teams.map(t => t.seats) : snapshot.players.map((_, i) => [i])
  const sideOf = (seat: number) => seatsOf.findIndex(s => s.includes(seat))
  const winnerSide = g.winner === null ? null : sideOf(g.winner)
  // Every seat of a side carries its legs and score
  const legs = seatsOf.map(s => g.legs[s[0]] ?? 0)
  // A side shares its best seat's place
  const place = placesOf(snapshot)
  const places = seatsOf.map(s => Math.min(...s.map(i => place[i])))

  const darts = seatsOf.map(s => s.reduce((a, i) => a + (g.totalDarts[i] ?? 0), 0))
  // A side's match stats (a team's in a team game); none until the saved game loads
  const sideStats = (g.teams ? detail?.stats.teams : detail?.stats.seats) ?? []
  const values = seatsOf.map((_, i) => sideStats.find(v => v.index === i)?.values ?? {})
  const num = (i: number, key: string) => (Object.hasOwn(values[i], key) ? values[i][key] : null)
  const avg = seatsOf.map((_, i) => num(i, 'average'))

  const competitors = byPlacement(
    seatsOf.map((seats, i): Competitor => ({
      name: g.teams?.[i].name ?? snapshot.players[i].name,
      face: g.teams ? null : who[i].face,
      members: g.teams ? seats.map(s => snapshot.players[s].name) : [],
      seats,
      placement: places[i],
      score: legs[i],
      // A duel's score already says the legs: "83.9 avg · 66 darts" (Win-Duel), else "2 legs · 80.8 avg"
      sub: (seatsOf.length === 2
        ? [avg[i] === null ? null : `${fmtAvg(avg[i])} avg`, plural(darts[i], 'dart')]
        : [plural(legs[i], 'leg'), avg[i] === null ? null : `${fmtAvg(avg[i])} avg`]
      )
        .filter(Boolean)
        .join(' · '),
      cells: [String(legs[i]), fmtAvg(avg[i]), fmtAvg(num(i, 'first9Average'))],
    })),
  )
  const order = competitors.map(c => seatsOf.findIndex(s => s === c.seats))
  const w = order[0]
  const r = order.at(1)

  const legList = detail?.detail.mode === 'x01' ? detail.detail.legs : []
  const sideDarts = (leg: X01Detail['legs'][number], seats: number[]) =>
    leg.visits.filter(v => seats.includes(v.seat)).reduce((a, v) => a + v.darts.length, 0)
  const legs_: WinLeg[] =
    legList.length < 2
      ? []
      : legList.map(leg => {
          if (leg.winner === null) return { n: leg.leg + 1, name: 'No winner', face: null, byWinner: false, text: 'Cut short' }
          const side = sideOf(leg.winner)
          const finish = leg.visits.findLast(v => v.seat === leg.winner)
          return {
            n: leg.leg + 1,
            name: snapshot.players[leg.winner].name,
            face: who[leg.winner].face,
            byWinner: side === winnerSide,
            text: [plural(sideDarts(leg, seatsOf[side]), 'dart'), ...(finish?.darts.map(dartName) ?? [])].join(' · '),
          }
        })

  const last = legList.findLast(l => l.winner !== null)
  const finish = last && last.winner !== null ? last.visits.findLast(v => v.seat === last.winner) : undefined
  const checkout =
    last && last.winner !== null && finish && sideOf(last.winner) === winnerSide
      ? {
          name: snapshot.players[last.winner].name,
          left: finish.scored,
          darts: finish.darts.map(dartName).join(' · '),
          tail: `${legList.length > 1 ? `to take leg ${last.leg + 1}` : 'to win'} in ${plural(sideDarts(last, seatsOf[sideOf(last.winner)]), 'dart')}.`,
        }
      : null

  const stats: StatRow[] =
    r === undefined
      ? []
      : (detail?.stats.rows ?? []).filter(row => !DUEL_LEAVES_OUT.has(row.key)).map(row => duelRow(row, values[w], values[r]))

  const top = competitors.reduce<{ c: Competitor; seat: number; v: number } | null>((acc, c) => {
    for (const seat of c.seats) {
      const v = stat(detail, seat, 'bestCheckout') ?? 0
      if (v > (acc?.v ?? 0)) acc = { c, seat, v }
    }
    return acc
  }, null)
  const played = legs.reduce((a, l) => a + l, 0)
  const second = competitors.at(1)

  return {
    mode: 'x01',
    layout: seatsOf.length > 2 ? 'party' : 'duel',
    competitors,
    kicker: seatsOf.length > 2 && played > 1 ? `Game shot · leg ${played}` : 'Game shot',
    scoreLabel: seatsOf.length === 1 ? plural(darts[0], 'dart') : `Legs · first to ${g.firstTo}`,
    note:
      g.firstTo > 1 && second
        ? `${plural(competitors[0].score, 'leg')} to ${second.name}'s ${second.score} · the rest ranked by legs, then by points left in the last leg`
        : 'The rest ranked by points left',
    checkout,
    legs: legs_,
    stats,
    columns: ['Legs', 'Avg', 'First 9'],
    highlights: top
      ? [
          {
            name: snapshot.players[top.seat].name,
            face: who[top.seat].face,
            label: 'Highest finish',
            text: `Checked out ${top.v}.`,
          },
        ]
      : [],
  }
}

function atcWin(snapshot: Snapshot & { game: AtcGame }): WinView {
  const g = snapshot.game
  const views = snapshot.players.map((_, i) => atcPlayer(g, i))
  const places = placesOf(snapshot)
  const competitors = byPlacement(
    views.map((v, i) =>
      soloCompetitor(snapshot, i, places, {
        score: v.done,
        sub: `${v.done} of ${v.total} · ${plural(v.darts, 'dart')}`,
        cells: [String(v.done), String(v.darts), v.hitRate],
      }),
    ),
  )
  const ranked = competitors.map(c => views[c.seats[0]])
  const w = ranked[0]
  const r = ranked.at(1)
  // Hits per dart, for the hit rate's bar
  const rate = (seat: number) => (g.totalDarts[seat] ? (g.hitCounts[seat] ?? 0) / g.totalDarts[seat] : 0)
  const [ws, rs] = competitors.map(c => c.seats[0])
  return {
    mode: 'atc',
    layout: views.length > 2 ? 'party' : 'duel',
    competitors,
    kicker: 'Game over',
    scoreLabel: views.length === 1 ? plural(w.darts, 'dart') : `Targets · of ${w.total}`,
    note: 'The rest ranked by targets done, then by fewest darts',
    checkout: null,
    legs: [],
    stats:
      r === undefined
        ? []
        : [
            { label: 'Targets done', values: pair(String(w.done), String(r.done)), share: share(w.done, r.done) },
            { label: 'Darts thrown', values: pair(String(w.darts), String(r.darts)), share: share(w.darts, r.darts) },
            { label: 'Hit rate', values: pair(w.hitRate, r.hitRate), share: share(rate(ws), rate(rs)) },
          ],
    columns: ['Targets', 'Darts', 'Hit rate'],
    highlights: [],
  }
}

/** Bars moved (visits that set high or low) for one seat. */
const barsMoved = (g: HiloGame, seat: number) => g.seats[seat].visits.filter(v => v.outcome === 'high' || v.outcome === 'low').length
/** Lives lost to a miss (not to landing between the bars) for one seat. */
const livesLostMiss = (g: HiloGame, seat: number) => g.seats[seat].visits.filter(v => v.outcome === 'miss').length

export function hiloWin(snapshot: Snapshot & { game: HiloGame }): WinView {
  const g = snapshot.game
  const who = whoOf(snapshot)
  const n = snapshot.players.length
  const forfeited = snapshot.seats.map(s => s.forfeited)
  const places = placesOf(snapshot)

  const competitors = byPlacement(
    g.seats.map((s, i) => {
      const livesLeft = `${plural(s.lives, 'life', 'lives')} left`
      return soloCompetitor(snapshot, i, places, {
        score: s.lives,
        sub: places[i] === 1 ? livesLeft : s.out ? `Out in round ${s.outRound}` : forfeited[i] ? 'Forfeited' : livesLeft,
        cells: [String(s.lives), String(barsMoved(g, i)), s.outRound !== null ? String(s.outRound) : '–'],
      })
    }),
  )

  const w = competitors[0].seats[0]
  const r = competitors.at(1)?.seats[0]
  const stats: StatRow[] =
    r === undefined
      ? []
      : [
          {
            label: 'Lives left',
            values: pair(String(g.seats[w].lives), String(g.seats[r].lives)),
            share: share(g.seats[w].lives, g.seats[r].lives),
          },
          {
            label: 'Bars moved',
            values: pair(String(barsMoved(g, w)), String(barsMoved(g, r))),
            share: share(barsMoved(g, w), barsMoved(g, r)),
          },
          {
            label: 'Lives lost to misses',
            values: pair(String(livesLostMiss(g, w)), String(livesLostMiss(g, r))),
            share: share(livesLostMiss(g, w), livesLostMiss(g, r)),
          },
        ]

  // Party highlights: the highest bar set high, and the lowest set low, across every visit
  type Bar = { seat: number; total: number }
  const bars = g.seats.flatMap((s, seat) => s.visits.map(v => ({ seat, ...v })))
  const extreme = (outcome: 'high' | 'low', better: (a: number, b: number) => boolean) =>
    bars.filter(v => v.outcome === outcome).reduce<Bar | null>((acc, v) => (acc === null || better(v.total, acc.total) ? v : acc), null)
  const highest = extreme('high', (a, b) => a > b)
  const lowest = extreme('low', (a, b) => a < b)
  const highlight = (h: Bar, label: string, outcome: 'high' | 'low') => ({
    name: snapshot.players[h.seat].name,
    face: who[h.seat].face,
    label,
    text: `${outcomeText({ total: h.total, outcome })}.`,
  })

  return {
    mode: 'hilo',
    layout: n > 2 ? 'party' : 'duel',
    competitors,
    kicker: 'Last one standing',
    scoreLabel: 'Lives left',
    note: 'The rest ranked by when they went out',
    checkout: null,
    legs: [],
    stats,
    columns: ['Lives', 'Bars moved', 'Out in'],
    highlights: [
      ...(highest ? [highlight(highest, 'Highest bar', 'high')] : []),
      ...(lowest ? [highlight(lowest, 'Lowest bar', 'low')] : []),
    ],
  }
}

const bestRound = (g: ShanghaiGame, seat: number) => Math.max(0, ...g.seats[seat].visits.map(v => v.score))
const shanghaisOf = (g: ShanghaiGame, seat: number) => g.seats[seat].visits.filter(v => v.shanghai).length

export function shanghaiWin(snapshot: Snapshot & { game: ShanghaiGame }): WinView {
  const g = snapshot.game
  const places = placesOf(snapshot)
  const forfeited = snapshot.seats.map(s => s.forfeited)
  const shanghai = g.shanghai

  const competitors = byPlacement(
    g.seats.map((s, i) =>
      soloCompetitor(snapshot, i, places, {
        score: s.score,
        sub: shanghai === i ? `${plural(s.score, 'point')} · Shanghai` : forfeited[i] ? 'Forfeited' : plural(s.score, 'point'),
        cells: [String(s.score), String(bestRound(g, i)), String(shanghaisOf(g, i))],
      }),
    ),
  )
  const w = competitors[0].seats[0]
  const r = competitors.at(1)?.seats[0]
  const stats: StatRow[] =
    r === undefined
      ? []
      : [
          {
            label: 'Points',
            values: pair(String(g.seats[w].score), String(g.seats[r].score)),
            share: share(g.seats[w].score, g.seats[r].score),
          },
          {
            label: 'Best round',
            values: pair(String(bestRound(g, w)), String(bestRound(g, r))),
            share: share(bestRound(g, w), bestRound(g, r)),
          },
          {
            label: 'Shanghais',
            values: pair(String(shanghaisOf(g, w)), String(shanghaisOf(g, r))),
            share: share(shanghaisOf(g, w), shanghaisOf(g, r)),
          },
        ]
  const hit = shanghai === null ? null : g.seats[shanghai].visits.find(v => v.shanghai)
  return {
    mode: 'shanghai',
    layout: snapshot.players.length > 2 ? 'party' : 'duel',
    competitors,
    kicker: shanghai === null ? 'Game over' : 'Shanghai!',
    scoreLabel: 'Points',
    note:
      shanghai === null
        ? 'Most points after the last round'
        : `${snapshot.players[shanghai].name} took it with a single, double and treble`,
    checkout: null,
    legs: [],
    stats,
    columns: ['Points', 'Best round', 'Shanghais'],
    highlights:
      shanghai === null || !hit
        ? []
        : [
            {
              name: snapshot.players[shanghai].name,
              face: whoOf(snapshot)[shanghai].face,
              label: 'Shanghai',
              text: `Single, double and treble of ${targetLabel(hit.target)} in round ${hit.round}.`,
            },
          ],
  }
}

const doublesHit = (g: Bobs27Game, seat: number) => g.seats[seat].visits.reduce((n, v) => n + v.hits, 0)
const bestDelta = (g: Bobs27Game, seat: number) => Math.max(0, ...g.seats[seat].visits.map(v => v.delta))

/** Bob's 27: the highest score after the last round; players who went out rank by how far they got. */
export function bobs27Win(snapshot: Snapshot & { game: Bobs27Game }): WinView {
  const g = snapshot.game
  const places = placesOf(snapshot)
  const forfeited = snapshot.seats.map(s => s.forfeited)
  const reached = (seat: number) => {
    const out = g.seats[seat].out
    return out === null ? 'Every round' : outLabel(out, g.targets)
  }
  const competitors = byPlacement(
    g.seats.map((s, i) =>
      soloCompetitor(snapshot, i, places, {
        score: s.score,
        sub: forfeited[i] ? 'Forfeited' : s.out !== null ? reached(i) : plural(s.score, 'point'),
        cells: [String(s.score), String(doublesHit(g, i)), reached(i)],
      }),
    ),
  )
  const w = competitors[0].seats[0]
  const r = competitors.at(1)?.seats[0]
  // The duel's rows: the winner against the runner-up
  const rows: [string, (seat: number) => number][] = [
    ['Points', i => g.seats[i].score],
    ['Doubles hit', i => doublesHit(g, i)],
    ['Best round', i => bestDelta(g, i)],
  ]
  const stats: StatRow[] =
    r === undefined ? [] : rows.map(([label, of]) => ({ label, values: pair(String(of(w)), String(of(r))), share: share(of(w), of(r)) }))
  const best = g.seats
    .flatMap((s, seat) => s.visits.map(v => ({ seat, ...v })))
    .reduce<{ seat: number; round: number; delta: number; hits: number } | null>(
      (acc, v) => (acc === null || v.delta > acc.delta ? v : acc),
      null,
    )
  const last = bobsTarget(g.targets.at(-1) ?? 20)
  return {
    mode: 'bobs27',
    layout: snapshot.players.length > 2 ? 'party' : 'duel',
    competitors,
    kicker: 'Game over',
    scoreLabel: 'Points',
    note: `Highest score after ${last}; anyone who went below zero ranks by how far they got`,
    checkout: null,
    legs: [],
    stats,
    columns: ['Points', 'Doubles hit', 'Reached'],
    highlights:
      best === null || best.delta <= 0
        ? []
        : [
            {
              name: snapshot.players[best.seat].name,
              face: whoOf(snapshot)[best.seat].face,
              label: 'Best round',
              text: `${deltaText(best.delta)} on ${bobsTarget(g.targets[best.round - 1])}: ${plural(best.hits, 'double')} of three.`,
            },
          ],
  }
}

function minigolfWin(snapshot: Snapshot & { game: MinigolfGame }): WinView {
  const g = snapshot.game
  const aces = (seat: number) => g.scores.filter(row => row[seat] === 1).length
  const places = placesOf(snapshot)
  const competitors = byPlacement(
    snapshot.players.map((_, i) =>
      soloCompetitor(snapshot, i, places, {
        score: g.totals[i],
        sub: `${plural(g.totals[i], 'stroke')} · ${fmtToPar(g.toPar[i])}`,
        cells: [String(g.totals[i]), fmtToPar(g.toPar[i]), String(aces(i))],
      }),
    ),
  )
  const [ws, rs] = competitors.map(c => c.seats[0])
  return {
    mode: 'minigolf',
    layout: competitors.length > 2 ? 'party' : 'duel',
    competitors,
    kicker: 'Round over',
    scoreLabel: `Strokes · ${g.holeCount} ${g.holeCount === 1 ? 'hole' : 'holes'}`,
    note: 'Ranked by total strokes, fewest first',
    checkout: null,
    legs: [],
    stats:
      competitors.length < 2
        ? []
        : [
            { label: 'Strokes', values: pair(String(g.totals[ws]), String(g.totals[rs])), share: share(g.totals[rs], g.totals[ws]) },
            { label: 'To par', values: pair(fmtToPar(g.toPar[ws]), fmtToPar(g.toPar[rs])), share: 0.5 },
            { label: 'Holes in one', values: pair(String(aces(ws)), String(aces(rs))), share: share(aces(ws), aces(rs)) },
          ],
    columns: ['Strokes', 'To par', 'Aces'],
    highlights: [],
  }
}

/** Cricket's win screen: the server's places; the big number is legs once there's a race to win
 *  (firstTo > 1), else points, since a single-leg game has nothing else to show. */
export function cricketWin(snapshot: Snapshot & { game: CricketGame }): WinView {
  const g = snapshot.game
  const who = whoOf(snapshot)
  const seatsOf: number[][] = g.teams ? g.teams.map(t => t.seats) : snapshot.players.map((_, i) => [i])
  const forfeited = seatsOf.map(seats => seats.some(s => snapshot.seats[s]?.forfeited))
  const legs = seatsOf.map(s => g.legs[s[0]] ?? 0)
  const points = seatsOf.map(s => g.points[s[0]] ?? 0)
  const cutthroat = g.config.mode === 'cutthroat'
  // A side shares its best seat's place
  const place = placesOf(snapshot)
  const places = seatsOf.map(s => Math.min(...s.map(i => place[i])))

  const darts = seatsOf.map(s => s.reduce((a, i) => a + (g.dartsThrown[i] ?? 0), 0))
  const marksScored = seatsOf.map(s => s.reduce((a, i) => a + (g.marksScored[i] ?? 0), 0))
  const mpr = seatsOf.map(s => cricketMpr(g, s))

  const competitors = byPlacement(
    seatsOf.map((seats, i): Competitor => ({
      face: g.teams ? null : who[seats[0]].face,
      name: g.teams?.[i].name ?? snapshot.players[seats[0]].name,
      members: g.teams ? seats.map(s => snapshot.players[s].name) : [],
      seats,
      placement: places[i],
      score: g.firstTo > 1 ? legs[i] : points[i],
      sub: forfeited[i] ? 'Forfeited' : `${mpr[i]} MPR · ${plural(darts[i], 'dart')}`,
      cells: [mpr[i], String(points[i]), String(legs[i])],
    })),
  )
  // Side index of the placed 1st/2nd competitors, to pull their raw numbers for the duel stats
  const order = competitors.map(c => seatsOf.findIndex(s => s === c.seats))
  const w = order[0]
  const r = order.at(1)

  return {
    mode: 'cricket',
    layout: seatsOf.length > 2 ? 'party' : 'duel',
    competitors,
    kicker: cutthroat ? 'Cut-throat cricket' : 'Cricket',
    scoreLabel: g.firstTo > 1 ? 'Legs' : 'Points',
    note: 'The rest ranked by legs, then by points',
    checkout: null,
    legs: [],
    stats:
      r === undefined
        ? []
        : [
            { label: 'MPR', values: pair(mpr[w], mpr[r]), share: share(Number(mpr[w]), Number(mpr[r])) },
            {
              // The game's board (and its points) resets every leg: with a race to win, this is
              // only the deciding leg's points, not the match's.
              label: g.firstTo > 1 ? 'Points · last leg' : 'Points',
              values: pair(String(points[w]), String(points[r])),
              share: cutthroat ? share(points[r], points[w]) : share(points[w], points[r]),
            },
            { label: 'Marks', values: pair(String(marksScored[w]), String(marksScored[r])), share: share(marksScored[w], marksScored[r]) },
          ],
    columns: ['MPR', 'Points', 'Legs'],
    highlights: [],
    // The reducer keeps the last leg's board once the match ends, so the final snapshot's own
    // marks/closed are that leg's final marks: no saved game needed, unlike the per-leg table
    // on the details page.
    cricketMarks: { game: g, sides: cricketSides(g, snapshot.players) },
  }
}

/** The win screen once a game has ended (not while its winning visit waits for Finish); null before, or for 121, which has its own summary. */
export function winView(snapshot: Snapshot | null, detail: GameDetail | null): WinView | null {
  if (!snapshot || snapshot.status !== 'finished') return null
  // A forfeit ends the session without the module naming a winner. Status 'finished' with no
  // winner is therefore always a forfeit, and the win screen still shows, with the server's
  // places (the forfeited seat last).
  switch (snapshot.gameId) {
    case 'hilo':
      return hiloWin(snapshot)
    case 'x01':
      return x01Win(snapshot, detail?.detail.mode === 'x01' ? detail : null)
    case 'minigolf':
      return minigolfWin(snapshot)
    case 'atc':
      return atcWin(snapshot)
    // 121 and Catch 40 get their own summary screen (P121Summary, Catch40Summary) in place of WinScreen; see the design spec.
    case 'p121':
    case 'catch40':
      return null
    // A mission gets its own result screen (Missions part 2), a Dungeon run its summary
    case 'mission':
    case 'dungeon':
      return null
    case 'killer':
      return killerWin(snapshot)
    // A forfeit ends Cricket without a winner too: the server's places rank the forfeited side last
    case 'cricket':
      return cricketWin(snapshot)
    case 'shanghai':
      return shanghaiWin(snapshot)
    case 'bobs27':
      return bobs27Win(snapshot)
    default: {
      // A new game id fails to compile here until it says how it wins
      const _unknown: never = snapshot
      return null
    }
  }
}

/** A button at the foot of the win screen (and the achievements screen after it). */
export type WinButton = { label: string; icon?: 'rematch' | 'home' | 'next'; onclick: () => void }

/**
 * Killer (Killer-Result in the shared win screen): the places follow the order players went out, each
 * row says how (or the winner's lives), the big number is the lives a player took; the duel compares
 * lives taken, lives left and the darts it took to become a killer, the party highlights the fastest
 * killer, the most lives taken and the own-number hits.
 */
export function killerWin(snapshot: Snapshot & { game: KillerGame }): WinView {
  const g = snapshot.game
  const places = placesOf(snapshot)
  const names = snapshot.players.map(p => p.name)
  const forfeited = snapshot.seats.map(s => s.forfeited)
  const competitors = byPlacement(
    g.seats.map((s, i) =>
      soloCompetitor(snapshot, i, places, {
        score: s.livesTaken,
        sub: placingLine({ seats: g.seats.map((x, j) => ({ ...x, place: places[j] })) }, i, names, forfeited[i]),
        cells: [String(s.number ?? '—'), String(s.lives), String(s.livesTaken)],
      }),
    ),
  )
  const w = competitors[0].seats[0]
  const r = competitors.at(1)?.seats[0]
  const darts = (seat: number) => g.seats[seat].killerDarts
  const stats: StatRow[] =
    r === undefined
      ? []
      : [
          {
            label: 'Lives taken',
            values: pair(String(g.seats[w].livesTaken), String(g.seats[r].livesTaken)),
            share: share(g.seats[w].livesTaken, g.seats[r].livesTaken),
          },
          {
            label: 'Lives left',
            values: pair(String(g.seats[w].lives), String(g.seats[r].lives)),
            share: share(g.seats[w].lives, g.seats[r].lives),
          },
          {
            label: 'Darts to become a killer',
            values: pair(String(darts(w) ?? '—'), String(darts(r) ?? '—')),
            // Fewer darts is better, and a player who never became a killer has none: the bar leans to the other
            share: duelShare({ better: 'lower' }, darts(w) ?? 0, darts(r) ?? 0),
          },
        ]
  const who = whoOf(snapshot)
  const seats = g.seats.map((s, i) => ({ ...s, i, own: s.taken[i] }))
  const most = seats.reduce((a, b) => (b.livesTaken > a.livesTaken ? b : a))
  const fastest = seats
    .filter(s => s.killerDarts !== null)
    .sort((a, b) => (a.killerDarts ?? 0) - (b.killerDarts ?? 0))
    .at(0)
  const ownest = seats.reduce((a, b) => (b.own > a.own ? b : a))
  const highlight = (seat: number, label: string, text: string) => ({ name: names[seat], face: who[seat].face, label, text })
  const highlights = [
    ...(most.livesTaken > 0 ? [highlight(most.i, 'Most lives taken', `${plural(most.livesTaken, 'life', 'lives')} taken.`)] : []),
    ...(fastest ? [highlight(fastest.i, 'Fastest killer', `A killer after ${plural(fastest.killerDarts ?? 0, 'dart')}.`)] : []),
    ...(ownest.own > 0 ? [highlight(ownest.i, 'Own-number hits', `${plural(ownest.own, 'life', 'lives')} lost to their own number.`)] : []),
  ]
  return {
    mode: 'killer',
    layout: snapshot.players.length > 2 ? 'party' : 'duel',
    competitors,
    kicker: g.winner === null ? 'Game over' : 'Last one standing',
    scoreLabel: 'Lives taken',
    note: winnerLine(g, names),
    checkout: null,
    legs: [],
    stats,
    columns: ['Number', 'Lives', 'Taken'],
    highlights,
  }
}
