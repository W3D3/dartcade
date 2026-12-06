// The enemies' turn after every living hero threw (spec: "Enemy turn"): each living enemy drops the
// block it raised last turn and carries out the intent it showed unless it is stunned (an attack hits
// every living hero, block first unless it pierces; a block raises its own; a summon puts a new enemy
// in front), Burn ticks, Chill wears off, the heroes' block resets (a class may keep part of it) and
// every living enemy plans what it shows for the next round.
import { modifiersOf } from './content/classes.js'
import { ENEMIES, isRhythm, type Roster } from './content/enemies.js'
import type { Intent } from './content/types.js'
import { attackDamage, roundTo, scaledHp, type Rules } from './rules.js'
import { alive, newEnemy, type Enemy, type Hero } from './state.js'
import type { Rng } from '../rng.js'

/**
 * What an enemy of this kind does in `round` (1-based): the next intent of its cycle, or its rhythm's
 * slot, a regular round drawn by weight. `others`: the other living enemies, against a summon's cap.
 */
export function planIntent(kind: string, round: number, others: number, rng: Rng, roster: Roster = ENEMIES): Intent {
  const pattern = roster[kind].pattern
  if (!isRhythm(pattern)) return pattern[(round - 1) % pattern.length]
  const slot = (round - 1) % (pattern.regular + 2)
  if (slot === pattern.regular) return pattern.prep
  if (slot > pattern.regular) return pattern.hard
  const moves = pattern.moves.filter(m => m.intent.kind !== 'summon' || others < m.intent.cap)
  let roll = rng() * moves.reduce((n, m) => n + m.weight, 0)
  return (moves.find(m => (roll -= m.weight) < 0) ?? moves[0]).intent
}

/** Each enemy's intent for `round`, so the screen shows it before the heroes throw (a new fight's enemies have none yet). */
export function planIntents<E extends Omit<Enemy, 'intent'>>(
  enemies: readonly E[],
  round: number,
  rng: Rng,
  roster: Roster = ENEMIES,
): (E & { intent: Intent })[] {
  const others = enemies.filter(alive).length - 1
  return enemies.map(e => ({ ...e, intent: planIntent(e.kind, round, others, rng, roster) }))
}

/** The hard hit a boss's wind-up announces (Gather Power shows the Warden Slam to come); null otherwise. */
export function telegraphOf(enemy: Enemy, roster: Roster = ENEMIES): Intent | null {
  const pattern = roster[enemy.kind].pattern
  return isRhythm(pattern) && enemy.intent.id === pattern.prep.id ? pattern.hard : null
}

// The enemy's HP scaling (party size, floor, difficulty) as a factor of its base HP: its block and summons scale alike
const scaleOf = (enemy: Enemy, roster: Roster): number => enemy.maxHp / roster[enemy.kind].hp

// The block an enemy raises, scaled like its HP and shown to the nearest 5
const enemyBlock = (value: number, enemy: Enemy, roster: Roster): number => roundTo(value * scaleOf(enemy, roster), 5)

/** An intent's number as the screen shows it: an attack's damage per hero (after Chill, before block), a block's amount; null for the rest. */
export function intentValue(intent: Intent, enemy: Enemy, rules: Rules, roster: Roster = ENEMIES): number | null {
  if (intent.kind === 'attack') return attackDamage(intent.value, enemy.power, enemy.chilled, rules)
  if (intent.kind === 'block') return enemyBlock(intent.value, enemy, roster)
  return null
}

/** The intent as the screen shows it: its number, and the hard hit a wind-up announces (unchilled: Chill wears off in the wind-up). */
export function intentView(enemy: Enemy, rules: Rules, roster: Roster = ENEMIES) {
  const { intent } = enemy
  const then = telegraphOf(enemy, roster)
  return {
    kind: intent.kind,
    id: intent.id,
    name: intent.name,
    fx: intent.fx ?? intent.id,
    value: intentValue(intent, enemy, rules, roster),
    pierce: intent.kind === 'attack' && intent.pierce === true,
    then: then && { id: then.id, name: then.name, value: intentValue(then, { ...enemy, chilled: false }, rules, roster) },
  }
}

/** What the turn did, for the screen. */
export type EnemyTurnLog = {
  /**
   * What each living enemy did, in order: an attack with its hits, the block it raised, the enemy it
   * summoned (its uid), or an intent that did none of these.
   */
  actions: {
    uid: string
    id: string
    /** The intent id whose animation plays (`Intent.fx`, else its own id). */
    fx: string
    name: string
    hits: { seat: number; blocked: number; damage: number }[]
    block: number
    summoned: string | null
    /** It was stunned and skipped the intent: no hits, block or summon. */
    stunned: boolean
  }[]
  burns: { uid: string; damage: number }[]
  /** Each hero's block before the turn, by seat (the state after it has the round's reset applied). */
  blockBefore: number[]
}

export type EnemyTurnResult = { heroes: Hero[]; enemies: Enemy[]; log: EnemyTurnLog }

/** The enemies act in `round`; `rng` draws what they plan for the next one. */
export function enemyTurn(
  heroesIn: Hero[],
  enemiesIn: Enemy[],
  round: number,
  rules: Rules,
  rng: Rng,
  roster: Roster = ENEMIES,
): EnemyTurnResult {
  const heroes = heroesIn.map(h => ({ ...h }))
  const enemies = enemiesIn.map(e => ({ ...e }))
  const log: EnemyTurnLog = { actions: [], burns: [], blockBefore: heroesIn.map(h => h.block) }

  for (const enemy of enemies.filter(alive)) {
    const shown = enemy.intent
    const action: EnemyTurnLog['actions'][number] = {
      uid: enemy.uid,
      id: shown.id,
      fx: shown.fx ?? shown.id,
      name: shown.name,
      hits: [],
      block: 0,
      summoned: null,
      stunned: enemy.stunned,
    }
    const intent: Intent = enemy.stunned ? { kind: 'none', id: shown.id, name: shown.name } : shown
    enemy.block = 0
    switch (intent.kind) {
      case 'attack': {
        const amount = attackDamage(intent.value, enemy.power, enemy.chilled, rules)
        action.hits = heroes.filter(alive).map(h => {
          const blocked = intent.pierce ? 0 : Math.min(h.block, amount)
          h.block -= blocked
          const damage = Math.min(h.hp, amount - blocked)
          h.hp -= damage
          return { seat: h.seat, blocked, damage }
        })
        break
      }
      case 'block':
        action.block = enemyBlock(intent.value, enemy, roster)
        enemy.block = action.block
        break
      case 'summon': {
        const kind = intent.enemy
        if (!Object.hasOwn(roster, kind) || enemies.filter(alive).length - 1 >= intent.cap) break
        const hp = scaledHp(roster[kind].hp * intent.hp, scaleOf(enemy, roster))
        // Front of the line, so the party's darts meet it first; enemies stay in the line once dead, so the count is a new uid; it plans below
        const uid = `e${enemies.length}`
        enemies.unshift({ ...newEnemy(uid, kind, hp, enemy.power, roster[kind]), intent })
        action.summoned = uid
        break
      }
      case 'none':
        break
    }
    log.actions.push(action)
    enemy.chilled = false
    enemy.stunned = false
    // A stun streak lasts one round
    if (enemy.clock) enemy.clock = { ...enemy.clock, streak: 0 }
  }

  for (const enemy of enemies.filter(e => alive(e) && e.burn > 0)) {
    const damage = Math.min(enemy.hp, enemy.burn)
    enemy.hp -= damage
    log.burns.push({ uid: enemy.uid, damage })
  }

  for (const h of heroes) {
    h.block = Math.floor(h.block * (modifiersOf(h.classId).blockCarry ?? 0))
  }
  return { heroes, enemies: planIntents(enemies, round + 1, rng, roster), log }
}
