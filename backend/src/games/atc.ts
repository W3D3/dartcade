import type { GameModule, BoardEvent, Player, Dart, Point } from '../session/types.js'
import type { ConfigFieldMeta, AtcDetail, SeatResult } from '../session/types.js'
import type { AtcView } from '../session/views.js'
import { shuffle, type Rng } from '../session/rng.js'
import { rankSeats } from './ranking.js'
import { atcMatchStats, atcProgress } from './atcProgress.js'
import { nextTargetIndex } from '../shared/atc.js'
import { validateOptions } from './configMeta.js'
import { DARTS_PER_VISIT } from '../shared/darts.js'
import type { BotSpeed } from '../bots/pacing.js'
import { BOT_SPEED_OPTION } from './commonOptions.js'
import { BULL, pointFor } from '../bots/accuracy.js'

// 2: a multiplier walks on to the bull instead of stopping before it (#343), and a reversed or
// shuffled game ending on 20 can be won
const VERSION = 2

export type ATCConfig = {
  throwAgainOnAllHit: boolean
  finishOn: 'twenty' | 'single_bull' | 'bull'
  multiplierAdvances: boolean
  order: 'asc' | 'desc' | 'random'
  botSpeed: BotSpeed
}

export type ATCState = {
  sequence: number[] // ordered list of actual dart targets (1–20, 21=25, 22=bull)
  targets: number[] // current target per player (actual number from sequence)
  currentPlayer: number
  winner: number | null
  cfg: ATCConfig
  playerCount: number
  currentVisitHits: boolean[] // per-dart hit flags for the open visit
  version: number // the module version the game was created with
}

export function buildSequence(cfg: ATCConfig, rng: Rng = Math.random): number[] {
  const nums = Array.from({ length: 20 }, (_, i) => i + 1)
  let ordered: number[]
  if (cfg.order === 'desc') {
    ordered = [...nums].reverse()
  } else if (cfg.order === 'random') {
    ordered = shuffle(nums, rng)
  } else {
    ordered = nums
  }
  if (cfg.finishOn === 'single_bull') return [...ordered, 21]
  if (cfg.finishOn === 'bull') return [...ordered, 22]
  return ordered
}

export function hitsTarget(target: number, dart: Dart): boolean {
  const { number, bed, multiplier } = dart.segment
  if (multiplier === 0) return false
  if (target >= 1 && target <= 20) return number === target
  if (target === 21) return number === 25 || number === 50
  if (target === 22) return number === 50 && bed === 'Double'
  return false
}

/** The target a hit on `current` moves the player to `steps` targets on; a value outside the sequence once they have won. */
export function advanceTarget(s: Pick<ATCState, 'sequence' | 'version'>, current: number, steps: number): number {
  if (s.version === 1) return advanceV1(current, steps, s.sequence)
  const idx = s.sequence.indexOf(current)
  if (idx === -1) return current
  // Won: a number past every target, so never one of them in a reversed or shuffled order
  return s.sequence[nextTargetIndex(s.sequence, idx, steps)] ?? Math.max(...s.sequence) + 1
}

// Version 1 games, replayed as they were played: a multiplier stopped on the number before the bull
function advanceV1(current: number, steps: number, sequence: number[]): number {
  const idx = sequence.indexOf(current)
  if (idx === -1) return current

  const seqTarget = sequence[idx]

  // Bull checkpoints: exactly 1 step, no skipping
  if (seqTarget === 21 || seqTarget === 22) {
    return sequence[idx + 1] ?? seqTarget + 1
  }

  // Find first bull checkpoint after current position
  let bullIdx = -1
  for (let i = idx + 1; i < sequence.length; i++) {
    if (sequence[i] === 21 || sequence[i] === 22) {
      bullIdx = i
      break
    }
  }

  if (bullIdx === -1) {
    // No bull ahead — can advance off the end to win
    const nextIdx = idx + steps
    if (nextIdx >= sequence.length) return sequence[sequence.length - 1] + 1
    return sequence[nextIdx]
  }

  // Bull ahead: can't skip INTO bull via multiplier.
  // If already at the last regular number (idx === bullIdx-1), hit advances to bull.
  const lastRegularIdx = bullIdx - 1
  if (idx === lastRegularIdx) return sequence[bullIdx]

  // Otherwise cap at the last regular number
  const targetIdx = Math.min(idx + steps, lastRegularIdx)
  return sequence[targetIdx]
}

export const configMeta: Record<keyof ATCConfig, ConfigFieldMeta> = {
  finishOn: {
    label: 'Finish on',
    tooltip: 'Which target ends the game after hitting all numbers.',
    options: [
      { value: 'twenty', label: '20' },
      { value: 'single_bull', label: '25' },
      { value: 'bull', label: 'Bull' },
    ],
  },
  order: {
    label: 'Order',
    tooltip: 'The sequence in which numbers must be hit.',
    options: [
      { value: 'asc', label: '1→20' },
      { value: 'desc', label: '20→1' },
      { value: 'random', label: 'Random' },
    ],
  },
  multiplierAdvances: {
    label: 'Multiplier advances',
    tooltip: 'A double or triple on the current target moves 2 or 3 targets on. It never skips the bull: that has to be hit on its own.',
    options: [
      { value: false, label: 'Off' },
      { value: true, label: 'On' },
    ],
  },
  throwAgainOnAllHit: {
    label: 'Throw again on all hit',
    tooltip: 'If all 3 darts hit their target in a visit, the same player throws again.',
    options: [
      { value: false, label: 'Off' },
      { value: true, label: 'On' },
    ],
  },
  botSpeed: BOT_SPEED_OPTION,
}

/** Targets each player has completed (the winner: all of them). */
// Who throws after the open visit: the same player again when all three darts hit and the
// config allows a throw again, else the next seat.
function nextSeat(s: ATCState): number {
  const hits = s.currentVisitHits
  const stay = s.cfg.throwAgainOnAllHit && hits.length >= DARTS_PER_VISIT && hits.every(Boolean)
  return stay ? s.currentPlayer : (s.currentPlayer + 1) % s.playerCount
}

export function hitCounts(s: ATCState): number[] {
  return s.targets.map(t => {
    const idx = s.sequence.indexOf(t)
    return idx === -1 ? s.sequence.length : idx
  })
}

export const atcModule: GameModule<ATCState, ATCConfig, AtcView, 'atc', AtcDetail> = {
  id: 'atc',
  version: VERSION,
  defaultConfig: { throwAgainOnAllHit: false, finishOn: 'single_bull', multiplierAdvances: false, order: 'asc', botSpeed: 'normal' },
  configMeta,

  // Configs come from the client: each field must be one of its options; missing plays its default
  validate(cfg: ATCConfig): string | null {
    return validateOptions(cfg, configMeta, { allowMissing: true })
  },

  init(cfg: ATCConfig, players: Player[], rng?: Rng, version = VERSION): ATCState {
    const sequence = buildSequence(cfg, rng)
    return {
      sequence,
      targets: players.map(() => sequence[0]),
      currentPlayer: 0,
      winner: null,
      cfg,
      playerCount: players.length,
      currentVisitHits: [],
      version,
    }
  },

  getCurrentPlayer(s: ATCState): number {
    return s.currentPlayer
  },

  onBoardEvent(s: ATCState, e: BoardEvent) {
    switch (e.kind) {
      case 'visit.opened':
        return { state: { ...s, currentVisitHits: [] } }

      case 'dart.detected': {
        const data = e.data
        const prev = s.targets[s.currentPlayer]
        const steps = s.cfg.multiplierAdvances ? data.dart.segment.multiplier : 1
        const hit = hitsTarget(prev, data.dart)
        const currentVisitHits = [...s.currentVisitHits, hit]
        if (!hit) return { state: { ...s, currentVisitHits } }
        const next = advanceTarget(s, prev, steps)
        const targets = s.targets.map((t, i) => (i === s.currentPlayer ? next : t))
        const winner = !s.sequence.includes(next) ? s.currentPlayer : s.winner
        return { state: { ...s, targets, winner, currentVisitHits } }
      }

      // A Reset ends the visit like a takeout: no turn change after the win
      case 'takeout.finished':
      case 'visit.cleared': {
        if (s.winner !== null) return { state: s }
        return { state: { ...s, currentPlayer: nextSeat(s), currentVisitHits: [] } }
      }

      default:
        return { state: s }
    }
  },

  onUserAction(s: ATCState) {
    return { state: s }
  },

  view(s: ATCState): AtcView {
    return {
      targets: s.targets,
      sequence: s.sequence,
      currentPlayer: s.currentPlayer,
      nextPlayer: s.winner === null ? nextSeat(s) : null,
      winner: s.winner,
      cfg: {
        throwAgainOnAllHit: s.cfg.throwAgainOnAllHit,
        finishOn: s.cfg.finishOn,
        multiplierAdvances: s.cfg.multiplierAdvances,
        order: s.cfg.order,
      },
      currentVisitHits: s.currentVisitHits,
      hitCounts: hitCounts(s),
    }
  },

  // The number's treble: it lies across the middle of the segment, where the segment is widest,
  // so it is the likeliest dart to land on the number at all, and a hit there moves on further
  // when a multiplier advances. Both bull targets aim at the centre (the 25 ring surrounds it).
  botTarget(s: ATCState, seat: number, dartsThrown: number): Point | 'takeout' {
    if (dartsThrown >= DARTS_PER_VISIT || s.winner !== null) return 'takeout'
    const target = s.targets[seat]
    return target > 20 ? BULL : pointFor(`T${target}`)
  },

  summarize(s: ATCState, { totalDarts }): SeatResult[] {
    const hits = hitCounts(s)
    const placements = rankSeats(s.playerCount, s.winner, (a, b) => hits[b] - hits[a] || (totalDarts[a] ?? 0) - (totalDarts[b] ?? 0))
    return placements.map((placement, i) => {
      const darts = totalDarts[i] ?? 0
      // Only a player who completed the whole sequence "finished"
      const finished = hits[i] === s.sequence.length
      return { placement, stats: { dartsThrown: darts, targetsHit: hits[i], ...(finished && { dartsToFinish: darts }) } }
    })
  },

  detail(visits, final): AtcDetail {
    return {
      mode: 'atc',
      sequence: final.sequence,
      visits: visits.map(v => ({
        visit: v.visit,
        seat: v.seat,
        committedAt: v.committedAt,
        darts: v.darts,
        hits: v.end.currentVisitHits.filter(Boolean).length,
        targetBefore: v.start.targets[v.seat],
        targetAfter: v.end.targets[v.seat],
      })),
      progress: atcProgress(visits, final),
    }
  },

  matchStats: atcMatchStats,
}
