// An enemy in words, for the enemies page: an intent's line, the rounds of its pattern, a one-line
// summary for the diff. Numbers as one hero on floor 1 of `difficulty` sees them (enemyScale, rules.ts).
import { isRhythm } from '$shared/dungeon/content/enemies'
import type { EnemyEntry, Intent } from '$shared/dungeon/content/types'
import { DUNGEON_RULES, attackDamage, enemyScale, type Difficulty } from '$shared/dungeon/rules'

/** What an intent does: "Attack 13, pierces block", "Block 40", "Summons Skeleton at 40% HP, up to 2", "Nothing". */
export function intentText(i: Intent, difficulty: Difficulty = 'medium'): string {
  switch (i.kind) {
    case 'attack':
      return `Attack ${attackDamage(i.value, enemyScale(1, 1, difficulty).power, false, DUNGEON_RULES)}${i.pierce ? ', pierces block' : ''}`
    case 'block':
      return `Block ${i.value}`
    case 'summon':
      return `Summons ${i.enemy} at ${Math.round(i.hp * 100)}% HP, up to ${i.cap}`
    case 'none':
      return 'Nothing'
  }
}

export type PatternRow = { round: string; name: string; does: string }

/** The pattern round by round: a cycle's first `rounds` rounds, or a rhythm's slots (its drawn moves with their odds). */
export function patternRows(e: EnemyEntry, difficulty: Difficulty = 'medium', rounds = 6): PatternRow[] {
  const p = e.pattern
  const row = (round: string, i: Intent) => ({ round, name: i.name, does: intentText(i, difficulty) })
  if (!isRhythm(p)) return Array.from({ length: Math.max(rounds, p.length) }, (_, k) => row(String(k + 1), p[k % p.length]))
  const total = p.moves.reduce((n, m) => n + m.weight, 0)
  const drawn = p.moves.map(m => ({
    round: p.regular === 0 ? '-' : p.regular === 1 ? '1' : `1-${p.regular}`,
    name: `${m.intent.name} (${Math.round((m.weight / total) * 100)}%)`,
    does: intentText(m.intent, difficulty),
  }))
  return [...drawn, row(String(p.regular + 1), p.prep), row(String(p.regular + 2), p.hard), { round: '…', name: 'again', does: '' }]
}

/** One line for the diff: "Slime: 80 HP, Slime Slam (Attack 8)". */
export function enemySummary(e: EnemyEntry): string {
  const p = e.pattern
  const intents = isRhythm(p) ? [...p.moves.map(m => m.intent), p.prep, p.hard] : p
  return `${e.name}: ${e.hp} HP, ${intents.map(i => `${i.name} (${intentText(i)})`).join(', ')}`
}
