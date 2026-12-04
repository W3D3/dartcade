// The enemies' turn as beats the battle screen plays after the last hero's visit: each action winds up
// (the enemy moves), then lands (its effect, the heroes' hits, shake), and Burn ticks last. `turnAt` is
// what the stage shows after the first n beats: the heroes' HP counted back from the state after the
// turn, their block drained from what they had before it (the state after it has the round's reset),
// the enemy acting, the hits landing now, the enemies summoned or blocking only once that action
// landed (the state after the turn already has them). Pure, from the server's log, never recomputed.
import type { DungeonGame } from '$lib/api/game-ws'
import { attackFxOf, type EnemyAnim } from './attackFx'
import type { FxCue } from './fx/effects'

type Log = NonNullable<NonNullable<DungeonGame['battle']>['lastEnemyTurn']>
type Hero = Pick<DungeonGame['heroes'][number], 'seat' | 'hp' | 'block'>

export type TurnBeat = { kind: 'wind'; action: number } | { kind: 'impact'; action: number } | { kind: 'burn'; index: number }

/** How long each beat holds, in ms (an impact also holds its attack's hit-stop). */
export const TURN_MS: Record<TurnBeat['kind'], number> = { wind: 320, impact: 620, burn: 220 }

export const turnBeats = (log: Log): TurnBeat[] => [
  ...log.actions.flatMap((_, action): TurnBeat[] => [
    { kind: 'wind', action },
    { kind: 'impact', action },
  ]),
  ...log.burns.map((_, index): TurnBeat => ({ kind: 'burn', index })),
]

export const holdOf = (beat: TurnBeat, log: Log): number =>
  TURN_MS[beat.kind] + (beat.kind === 'impact' ? attackFxOf(log.actions[beat.action].fx).react.hitStopMs : 0)

export type TurnView = {
  /** Each hero's HP and block as far as the turn played. */
  heroes: Record<number, { hp: number; block: number }>
  /** The enemy moving now and how; `key` restarts its animation. */
  acting: { uid: string; anim: EnemyAnim; key: number } | null
  /** The hits landing now (a number pops over each hero, gone after it). */
  hits: { seat: number; damage: number; blocked: number; key: number }[]
  flinch: number[]
  shake: 0 | 1 | 2 | 3
  /** Enemies summoned by an action still to land: not on the stage yet. */
  hidden: string[]
  /** Enemies whose block is from an action still to land: no block shown yet. */
  unblocked: string[]
  /** The enemy rising now (its summon landed); `key` restarts its animation. */
  rising: { uid: string; key: number } | null
  done: boolean
}

export function turnAt(log: Log, heroes: readonly Hero[], n: number): TurnView {
  const beats = turnBeats(log)
  const shown = beats.slice(0, Math.max(0, n))
  // Damage and block still to land: added back onto the state after the turn
  const pending = new Map<number, { damage: number; blocked: number }>()
  log.actions.forEach((a, i) => {
    if (shown.some(b => b.kind === 'impact' && b.action === i)) return
    for (const h of a.hits) {
      const p = pending.get(h.seat) ?? { damage: 0, blocked: 0 }
      pending.set(h.seat, { damage: p.damage + h.damage, blocked: p.blocked + h.blocked })
    }
  })
  // The last beat holds for its time too: the turn is over one step past it
  const done = n > beats.length
  const taken = (seat: number) =>
    log.actions.reduce((sum, a) => sum + a.hits.reduce((t, h) => t + (h.seat === seat ? h.blocked : 0), 0), 0) -
    (pending.get(seat)?.blocked ?? 0)
  const view = Object.fromEntries(
    heroes.map(h => [
      h.seat,
      { hp: h.hp + (pending.get(h.seat)?.damage ?? 0), block: done ? h.block : (log.blockBefore[h.seat] ?? h.block) - taken(h.seat) },
    ]),
  )
  const landed = (i: number) => done || shown.some(b => b.kind === 'impact' && b.action === i)
  const hidden = log.actions.flatMap((a, i) => (a.summoned && !landed(i) ? [a.summoned] : []))
  const unblocked = log.actions.flatMap((a, i) => (a.block && !landed(i) ? [a.uid] : []))
  const still = { heroes: view, hits: [], flinch: [], shake: 0 as const, hidden, unblocked, rising: null, done }
  const last = shown.at(-1)
  if (!last || last.kind === 'burn' || done) return { ...still, acting: null }
  const action = log.actions[last.action]
  const fx = attackFxOf(action.fx)
  const acting = { uid: action.uid, anim: fx.enemyAnim, key: shown.length }
  if (last.kind === 'wind') return { ...still, acting }
  const hits = action.hits.map(h => ({ ...h, key: shown.length }))
  return {
    ...still,
    acting,
    hits,
    flinch: fx.react.flinch ? hits.filter(h => h.damage + h.blocked > 0).map(h => h.seat) : [],
    shake: fx.react.shake,
    rising: action.summoned ? { uid: action.summoned, key: shown.length } : null,
  }
}

/** The pixel effects a beat plays: an impact's effect on each hero it hits, on the enemy, across the floor or on the enemy it summoned; Burn's tick on its enemy. */
export function turnCues(beat: TurnBeat, log: Log): Omit<FxCue, 'id'>[] {
  if (beat.kind === 'burn') return [{ kind: 'scorch', at: { enemy: log.burns[beat.index].uid } }]
  if (beat.kind === 'wind') return []
  const action = log.actions[beat.action]
  const fx = attackFxOf(action.fx)
  if (fx.at === 'floor') return [{ kind: fx.effect, at: { floor: true } }]
  if (fx.at === 'enemy') return [{ kind: fx.effect, at: { enemy: action.uid } }]
  if (fx.at === 'summoned') return action.summoned ? [{ kind: fx.effect, at: { enemy: action.summoned } }] : []
  return action.hits.map(h => ({ kind: fx.effect, at: { hero: h.seat } }))
}
