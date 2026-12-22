// What the battle and room screens show, worked out from the snapshot: the trace and the enemy turn
// as readable lines, the board spots the open visit's darts lit, and who may choose for a seat.
// The darts pop as they land (lib/dungeon/pop.ts); these lines explain the same trace in words.
import type { DungeonEnemy, DungeonGame, DungeonTrace, DungeonTraceStep } from '$lib/api/game-ws'
import { HALF, R, SEGS, sectorPath, segAngle } from '$shared/board'
import { artifactInfo } from './artifactInfo.svelte'
import { CLASSES, isClassId } from '$shared/dungeon/content/classes'
import { ENEMIES, isEnemyId } from '$shared/dungeon/content/enemies'
import { EVENTS, isEventId, type Outcome } from '$shared/dungeon/content/events'
import { SEGMENT_ITEMS, isSegmentItemId } from '$shared/dungeon/content/segmentItems'
import type { Ring } from '$shared/dungeon/hit'
import { moveClock, STUN_STREAK } from '$shared/dungeon/clock'
import type { Pop } from './pop'
import { termEntry, type Entry } from './glossary'

/** A dart as the log writes it: S19, D20, T5, 25, Bull, Miss. */
export function dartName(number: number, ring: Ring): string {
  switch (ring) {
    case 'single':
      return `S${number}`
    case 'double':
      return `D${number}`
    case 'treble':
      return `T${number}`
    case 'bull':
      return '25'
    case 'bullseye':
      return 'Bull'
    case 'miss':
      return 'Miss'
  }
}

/** A run's segment item names by id (the view's `itemNames`): its content may rename or add items. */
export type ItemNames = Readonly<Record<string, string>>

/** The name of whatever fired a trace step: a segment item, an artifact or a class (an after-visit step names any of them). */
export function contentName(id: string | null, items: ItemNames = {}): string {
  if (id === null) return ''
  if (Object.hasOwn(items, id)) return items[id]
  const artifact = artifactInfo(id)
  if (artifact) return artifact.name
  if (isSegmentItemId(id)) return SEGMENT_ITEMS[id].name
  if (isClassId(id)) return CLASSES[id].name
  if (isEnemyId(id)) return ENEMIES[id].name
  return id
}

const SOURCE_LABEL: Partial<Record<DungeonTraceStep['source'], string>> = { weakness: 'Weak', resist: 'Resists', immune: 'Immune' }

function stepText(step: DungeonTraceStep, target: (uid: string | null) => string, items: ItemNames): string {
  const who = SOURCE_LABEL[step.source] ?? contentName(step.id, items)
  switch (step.effect) {
    case 'base_add':
      return `${who} +${step.value}`
    case 'mult_add':
      return `${who} +${step.value} Mult`
    case 'mult_mul':
      return `${who} x${step.value}`
    case 'block':
      return `${who}: ${step.value} block`
    case 'heal':
      return `${who}: heals ${step.value}`
    case 'gold':
      return `${who}: +${step.value} gold`
    case 'burn':
      return `${who}: ${step.value} Burn on ${target(step.target)}`
    case 'chill':
      return `${who}: Chills ${target(step.target)}`
    case 'damage':
      return `${who}: ${step.value} damage to ${target(step.target)}`
  }
}

/**
 * The visit, one line per dart then one per after-visit effect and the total, as in the
 * Dungeon-Pixel-Battle log: "Lena throws S19. Whetstone Rune +10, Brawler x1.5: 44 damage to Slime."
 */
export function traceLines(
  trace: DungeonTrace,
  thrower: string,
  enemies: readonly Pick<DungeonEnemy, 'uid' | 'name'>[],
  items: ItemNames = {},
): string[] {
  const target = (uid: string | null) => enemies.find(e => e.uid === uid)?.name ?? 'the enemy'
  const darts = trace.darts.map(d => {
    const effects = d.steps.filter(s => s.source !== 'dart').map(s => stepText(s, target, items))
    const hit = d.target === null ? 'nothing is left to hit' : `${d.damage} damage to ${target(d.target)}${d.killed ? ', killed' : ''}`
    return `${thrower} throws ${dartName(d.number, d.ring)}.${effects.length ? ` ${effects.join(', ')}:` : ''} ${hit}.`
  })
  const after = trace.afterVisit.map(s => `After the visit, ${stepText(s, target, items)}.`)
  return [...darts, ...after, `Visit: ${trace.total} damage.`]
}

/** What an enemy's intent does, in words (the intent bubble's tooltip, the boss intro). */
export function intentText(intent: DungeonEnemy['intent']): string {
  switch (intent.kind) {
    case 'attack':
      return `${intent.value} damage to every hero${intent.pierce ? ', ignores block' : ''}`
    case 'block':
      return `Gains ${intent.value} block: your darts break it before they hurt`
    case 'summon':
      return 'Calls a skeleton in front of it: your darts hit it first'
    case 'none':
      return intent.then
        ? `Winds up: ${intent.then.name} next round${intent.then.value === null ? '' : `, ${intent.then.value} damage to every hero`}`
        : 'Does nothing'
  }
}

/** The enemies' last turn: who hit whom, what block took, the block raised, who was summoned, what Burn did. */
export function enemyTurnLines(
  log: NonNullable<NonNullable<DungeonGame['battle']>['lastEnemyTurn']>,
  names: readonly string[],
  enemies: readonly Pick<DungeonEnemy, 'uid' | 'name'>[],
): string[] {
  const nameOf = (uid: string) => enemies.find(e => e.uid === uid)?.name ?? ''
  const actions = log.actions.map(a => {
    const hits = a.hits.map(h => `${names[h.seat] ?? `Hero ${h.seat + 1}`} takes ${h.damage}${h.blocked ? ` (${h.blocked} blocked)` : ''}`)
    const raised = a.block ? `: ${a.block} block` : ''
    const summoned = a.summoned ? `: a ${nameOf(a.summoned)} steps in front` : ''
    if (a.stunned) return `${nameOf(a.uid)} is stunned and skips ${a.name}.`
    return `${nameOf(a.uid)} uses ${a.name}${hits.length ? `: ${hits.join(', ')}` : ''}${raised}${summoned}.`
  })
  const burns = log.burns.map(b => `${nameOf(b.uid)} burns for ${b.damage}.`)
  return [...actions, ...burns]
}

const circle = (r: number) => `M${-r} 0 A${r} ${r} 0 1 0 ${r} 0 A${r} ${r} 0 1 0 ${-r} 0Z`

/** The board area a dart lit, in board units (r = 1 at the outer double wire): a single lights both single beds. */
export function litPath(number: number, ring: Ring): string | null {
  if (ring === 'miss') return null
  if (ring === 'bullseye') return circle(R.bull50)
  if (ring === 'bull') return circle(R.bull25)
  const i = SEGS.indexOf(number)
  if (i < 0) return null
  const a = segAngle(i)
  const wedge = (r1: number, r2: number) => sectorPath(r1, r2, a + HALF, a - HALF)
  if (ring === 'treble') return wedge(R.si, R.tr)
  if (ring === 'double') return wedge(R.so, R.db)
  return `${wedge(R.bull25, R.si)} ${wedge(R.tr, R.so)}`
}

/** Each number holding segment items once, shaded on the board, with the items' names for its label. */
export function itemShades(
  items: readonly { number: number; item: string }[],
  names: ItemNames = {},
): { number: number; d: string; label: string }[] {
  const byNumber = new Map<number, string[]>()
  for (const p of items) byNumber.set(p.number, [...(byNumber.get(p.number) ?? []), contentName(p.item, names)])
  return [...byNumber].flatMap(([number, held]) => {
    const d = itemPath(number)
    return d ? [{ number, d, label: `${held.join(', ')} on ${number}` }] : []
  })
}

/** The board area a segment item sits on: its whole number, outer bull to double wire (the bull's disc for 25). */
function itemPath(number: number): string | null {
  if (number === 25) return circle(R.bull25)
  const i = SEGS.indexOf(number)
  if (i < 0) return null
  const a = segAngle(i)
  return sectorPath(R.bull25, R.db, a + HALF, a - HALF)
}

/** An event's outcome or a fight's gold while no room has been cleared since (the map after it, or the boss walked into straight after). */
export const fresh = <T extends { cleared: number }>(news: T | null, game: Pick<DungeonGame, 'cleared'>): T | null =>
  news?.cleared === game.cleared ? news : null

/** What the last event did: the decision taken, the items placed, the artifacts found. */
export function eventOutcomeLines(last: NonNullable<DungeonGame['lastEvent']>, names: readonly string[], items: ItemNames = {}): string[] {
  const decision = isEventId(last.id) ? EVENTS[last.id].decisions.at(last.decision)?.label : null
  return [
    `The party chose: ${decision ?? `option ${last.decision + 1}`}.`,
    ...last.items.map(p => `${contentName(p.item, items)} is now on ${p.number}.`),
    ...last.artifacts.map(a => `${names[a.seat] ?? `Hero ${a.seat + 1}`} found ${contentName(a.artifact)}.`),
  ]
}

/** What the last won fight gave besides gold, as one line each (the gold has its own). */
export function fightRewardLines(reward: NonNullable<DungeonGame['lastReward']>, items: ItemNames = {}): string[] {
  return [
    ...(reward.artifact ? ['Elite reward: an artifact for every hero.'] : []),
    ...(reward.item ? [`Segment item found: ${contentName(reward.item, items)}.`] : []),
  ]
}

/** What an event decision does, as a line under its title. */
export function outcomeText(outcomes: readonly Outcome[], items: ItemNames = {}): string {
  if (outcomes.length === 0) return 'Nothing happens.'
  return outcomes
    .map(o => {
      switch (o.kind) {
        case 'gold':
          return `${o.value >= 0 ? 'Gain' : 'Lose'} ${Math.abs(o.value)} gold.`
        case 'hp':
          return `Every hero ${o.value >= 0 ? 'heals' : 'loses'} ${Math.abs(o.value)} HP.`
        case 'artifact':
          return 'Every hero finds a random artifact.'
        case 'item':
          return `${contentName(o.item, items)} goes on the number your next dart hits.`
      }
    })
    .join(' ')
}

/** Whether this viewer may make a seat's choice (treasure pick, event vote): the host, or whoever controls the seat. */
export const choosesFor = (seat: number, o: { mySeats: readonly number[]; host: boolean; viewOnly: boolean }): boolean =>
  !o.viewOnly && (o.host || o.mySeats.includes(seat))

/** A spot list as text: "doubles", "7, 3", "bull". */
export const spotsText = (spots: DungeonEnemy['weak']): string =>
  spots
    .map(s =>
      'number' in s
        ? String(s.number)
        : s.ring === 'treble'
          ? 'trebles'
          : s.ring === 'double'
            ? 'doubles'
            : s.ring === 'single'
              ? 'singles'
              : s.ring,
    )
    .join(', ')

/** A spot list as a chip's short value: "D", "T", "7·3", "B". */
export const spotsShort = (spots: DungeonEnemy['weak']): string =>
  spots
    .map(s => ('number' in s ? String(s.number) : s.ring === 'bullseye' || s.ring === 'bull' ? 'B' : s.ring.charAt(0).toUpperCase()))
    .join('·')

export type StatusKind = 'weak' | 'resist' | 'immune' | 'chill' | 'burn' | 'clock' | 'stun'

/** An enemy's defences and statuses as the plate's icon chips: a short value and the glossary's words for the tooltip. */
export function enemyChips(e: DungeonEnemy): { kind: StatusKind; value: string; entry: Entry; pips?: number }[] {
  return [
    ...(e.clock
      ? [
          {
            kind: 'clock' as const,
            value: String(e.clock.at),
            pips: e.clock.streak,
            entry: termEntry('clock', { value: e.clock.at, left: STUN_STREAK - e.clock.streak }),
          },
        ]
      : []),
    ...(e.stunned ? [{ kind: 'stun' as const, value: '', entry: termEntry('stunned', { next: e.intent.name }) }] : []),
    ...(e.weak.length
      ? [{ kind: 'weak' as const, value: spotsShort(e.weak), entry: termEntry('weak', { spots: spotsText(e.weak) }) }]
      : []),
    ...(e.immune.length
      ? [{ kind: 'immune' as const, value: spotsShort(e.immune), entry: termEntry('immune', { spots: spotsText(e.immune) }) }]
      : []),
    ...(e.resist.length
      ? [{ kind: 'resist' as const, value: spotsShort(e.resist), entry: termEntry('resist', { spots: spotsText(e.resist) }) }]
      : []),
    ...(e.chilled ? [{ kind: 'chill' as const, value: '', entry: termEntry('chill') }] : []),
    ...(e.burn ? [{ kind: 'burn' as const, value: String(e.burn), entry: termEntry('burn', { value: e.burn }) }] : []),
  ]
}

/** The battle as the pop has played the visit so far (stagedEnemy for each enemy). */
export const stagedBattle = <B extends { enemies: DungeonEnemy[] }>(battle: B, pop: Pick<Pop, 'clocks' | 'stuns'> | null): B => ({
  ...battle,
  enemies: battle.enemies.map(e => stagedEnemy(e, pop)),
})

/** The enemy as the pop has played the visit so far: its clock (with the board marks it moves) and its stun. */
export function stagedEnemy(e: DungeonEnemy, pop: Pick<Pop, 'clocks' | 'stuns'> | null): DungeonEnemy {
  const clock = pop?.clocks[e.uid]
  const stunned = pop?.stuns[e.uid] ?? e.stunned
  if (!clock || !e.clock) return stunned === e.stunned ? e : { ...e, stunned }
  return { ...e, ...moveClock(e, clock), clock, stunned }
}
