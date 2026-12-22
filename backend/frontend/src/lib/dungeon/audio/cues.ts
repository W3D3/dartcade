// The cue map: which sound a game event plays, as pure functions from what the screens already know (the
// pop beats of a visit, the enemies' turn beats, a change of the run's state) to sound ids of registry.ts. The
// players (popPlayer, turnPlayer) and DungeonScene call them at the moment their animation does, so sound and
// picture stay together, and skipping an animation skips its sounds. An effect's sound is by its FxKind
// (`FX_SOUND`), so each enemy attack sounds by its ATTACK_FX effect (a new kind fails the typecheck here).
import type { DungeonGame, DungeonTrace } from '$lib/api/game-ws'
import { artifactInfo } from '../artifactInfo.svelte'
import type { Rarity } from '$shared/dungeon/content/types'
import { sceneOf } from '../view'
import { actionFx } from '../attackFx'
import type { FxKind } from '../fx/effects'
import type { Beat } from '../pop'
import { fxOf } from '../pop'
import type { TurnBeat } from '../enemyTurn'
import { turnAt, turnCues } from '../enemyTurn'
import { MUSIC_SCENE, type Scene, type SfxId, type TrackId } from './registry'

type Log = NonNullable<NonNullable<DungeonGame['battle']>['lastEnemyTurn']>
type Dart = DungeonTrace['darts'][number]
type Ring = Dart['ring']

/** A sound to play: the id and, for a run of ticks, a faster or slower playback. */
export type Cue = { id: SfxId; rate?: number }
const cue = (id: SfxId, rate?: number): Cue => (rate === undefined ? { id } : { id, rate })

export const FX_SOUND: Record<FxKind, SfxId> = {
  hit: 'fx.hit',
  crit: 'fx.crit',
  chill: 'fx.chill',
  burn: 'fx.burn',
  scorch: 'fx.scorch',
  block: 'fx.block',
  slash: 'fx.slash',
  goo: 'fx.goo',
  drain: 'fx.drain',
  shield: 'fx.shield',
  cleave: 'fx.cleave',
  charge: 'fx.charge',
  shockwave: 'fx.shockwave',
  jab: 'fx.jab',
  stone: 'fx.stone',
  bones: 'fx.bones',
  stun: 'clock.stun',
}

const RING_SOUND: Record<Ring, SfxId> = {
  single: 'dart.single',
  double: 'dart.double',
  treble: 'dart.treble',
  bull: 'dart.bull',
  bullseye: 'dart.bull',
  miss: 'dart.miss',
}

/** A dart's sound by where it landed; a miss with no number is off the board. */
export const dartSound = (ring: Ring, number: number): SfxId => (ring === 'miss' && number === 0 ? 'dart.outside' : RING_SOUND[ring])

const ARTIFACT_SOUND: Record<Rarity, SfxId> = {
  common: 'artifact.common',
  uncommon: 'artifact.common',
  rare: 'artifact.rare',
  epic: 'artifact.rare',
  legendary: 'artifact.legendary',
  class: 'artifact.common',
}

/** Damage past this is a big hit: it chimes. */
export const BIG_DAMAGE = 200

type Step = DungeonTrace['afterVisit'][number]

// What a modifier of a dart or the visit's bonus sounds like: a defence by its kind, an artifact by its rarity,
// a number change as a tick (a multiplier thunks), gold and heal as themselves; block, Burn and Chill sound as the
// pixel effect they play (fxOf)
function stepSound(step: Step): Cue | null {
  if (step.source === 'weakness') return cue('hit.weak')
  if (step.source === 'resist') return cue('hit.resist')
  if (step.source === 'immune') return cue('hit.immune')
  const artifact = step.source === 'artifact' && step.id !== null ? artifactInfo(step.id) : null
  if (artifact) return cue(ARTIFACT_SOUND[artifact.rarity])
  switch (step.effect) {
    case 'mult_add':
    case 'mult_mul':
      return cue('pop.thunk')
    case 'base_add':
      return cue('pop.tick')
    case 'gold':
      return cue('coin')
    case 'heal':
      return cue('heal')
    default:
      return null
  }
}

// A dart on a clock enemy (the Clockmaster): the stunning third hit in a row sounds as its stun effect (FX_SOUND), else it ticks the streak up, else the clock hand moved
function clockSounds(clock: Dart['clock']): Cue[] {
  if (!clock) return []
  if (clock.stun) return []
  if (clock.after.streak > clock.before.streak) return [cue('clock.tick', 1 + 0.12 * clock.after.streak)]
  return clock.after.at !== clock.before.at ? [cue('clock.move')] : []
}

/** The sounds of one beat of a visit, played as the beat starts. */
export function beatSounds(beat: Beat, trace: DungeonTrace): Cue[] {
  const fx = fxOf(beat, trace)
  const fxCue = fx ? [cue(FX_SOUND[fx.kind])] : []
  switch (beat.kind) {
    case 'pop': {
      const d = trace.darts[beat.dart]
      return [cue(dartSound(d.ring, d.number))]
    }
    case 'chip': {
      const s = stepSound(beat.step)
      return [...(s ? [s] : []), ...fxCue]
    }
    case 'land': {
      const d = trace.darts[beat.dart]
      return [...fxCue, ...clockSounds(d.clock), ...(d.killed ? [cue('kill')] : d.damage > BIG_DAMAGE ? [cue('pop.chime')] : [])]
    }
    case 'extra':
    case 'bonus': {
      const s = stepSound(beat.step)
      return [...(s ? [s] : []), ...fxCue]
    }
  }
}

/** The sounds of one beat of the enemies' turn: an enemy winding up shows its move, an impact sounds as its attack's effect. */
export function turnSounds(beat: TurnBeat, log: Log): Cue[] {
  if (beat.kind === 'wind') return actionFx(log.actions[beat.action]).kind === 'self' ? [] : [cue('telegraph')]
  return turnCues(beat, log).map(c => cue(FX_SOUND[c.kind]))
}

/** A hero knocked out by this beat of the enemies' turn (HP above 0 before it, 0 after, as the stage shows it). */
export function downSounds(log: Log, heroes: Parameters<typeof turnAt>[1], n: number): Cue[] {
  const before = turnAt(log, heroes, n).heroes
  const after = turnAt(log, heroes, n + 1).heroes
  return Object.keys(after).some(seat => before[Number(seat)].hp > 0 && after[Number(seat)].hp <= 0) ? [cue('hero.down')] : []
}

/** The music a run's screen plays. */
export function sceneOfGame(game: Pick<DungeonGame, 'phase' | 'battle' | 'outcome' | 'shop'>): Scene {
  const key = sceneOf(game)
  switch (key) {
    case 'party':
    case 'summary':
      return 'menu'
    case 'place':
      return 'event'
    case 'treasure':
      return game.shop ? 'shop' : 'treasure'
    case 'battle':
      return game.battle?.room === 'elite' ? 'elite' : 'battle'
    default:
      return key
  }
}
export const trackOfGame = (game: Parameters<typeof sceneOfGame>[0]): TrackId => MUSIC_SCENE[sceneOfGame(game)]

type Change = Pick<
  DungeonGame,
  'phase' | 'battle' | 'outcome' | 'shop' | 'floor' | 'votes' | 'event' | 'lastEvent' | 'taken' | 'placing' | 'lastHeal' | 'lastReward'
>

const count = (xs: readonly unknown[] | null | undefined) => xs?.filter(x => x !== null).length ?? 0
const took = (g: Change) => g.taken?.flat().length ?? 0
const placed = (g: Change) => (g.placing?.placed ? 1 : 0)
const eventKey = (e: Change['lastEvent']) => (e ? `${e.id}:${e.decision}` : '')
const healKey = (h: Change['lastHeal']) => (h ? `${h.seat}:${h.amount}` : '')

/** The sounds of the run moving on: a room entered, a vote cast, a pick taken, an item placed, the run over. */
export function changeSounds(prev: Change, next: Change): Cue[] {
  const out: Cue[] = []
  if (next.phase !== prev.phase || (next.outcome !== prev.outcome && next.outcome)) {
    if (next.outcome === 'victory' && prev.outcome !== 'victory') out.push(cue('run.win'))
    else if (next.outcome === 'defeat' && prev.outcome !== 'defeat') out.push(cue('run.lose'))
    else if (next.phase === 'map') out.push(cue('floor.change'))
    else if (next.phase === 'battle') out.push(cue(next.battle?.room === 'boss' ? 'boss.intro' : 'room.enter'))
    else if (next.phase === 'rest') out.push(cue('rest'))
    else if (next.phase === 'treasure' || next.phase === 'event') out.push(cue('room.enter'))
  }
  if (count(next.votes) > count(prev.votes) || count(next.event?.votes) > count(prev.event?.votes)) out.push(cue('vote.cast'))
  if (next.lastEvent && eventKey(next.lastEvent) !== eventKey(prev.lastEvent)) out.push(cue('event.choose'))
  if (took(next) > took(prev)) out.push(cue(next.shop ? 'shop.buy' : 'treasure.pick'))
  if (placed(next) > placed(prev)) out.push(cue('item.place'))
  if (next.lastHeal && healKey(next.lastHeal) !== healKey(prev.lastHeal)) out.push(cue('heal'))
  if (next.lastReward && next.lastReward.cleared !== prev.lastReward?.cleared) out.push(cue('coin'))
  return out
}
