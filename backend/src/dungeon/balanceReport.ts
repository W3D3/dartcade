// Prints the class balance table (npm run balance:dungeon): solo runs per class and skill, mixed parties.
import { DEFAULT_CONTENT } from '../shared/dungeon/content/overrides.js'
import { isClassId, type ClassId } from '../shared/dungeon/content/classes.js'
import { FLOOR_COUNTS } from '../shared/dungeon/rules.js'
import { seededRng } from '../shared/rng.js'
import { playRun, type RunStats } from './simulate.js'

const N = Number(process.env.RUNS ?? 300)
const FLOORS = FLOOR_COUNTS.filter(f => (process.env.FLOORS ?? '9').split(',').includes(String(f)))
const AVERAGES = (process.env.AVERAGES ?? '40,50,60,70,85').split(',').map(Number)
const CLASSES = (process.env.CLASSES ?? 'brawler,archer,mage,guardian,healer').split(',').filter(isClassId)
const PARTIES: ClassId[][] = [
  ['brawler', 'archer'],
  ['mage', 'guardian'],
  ['healer', 'brawler'],
  ['archer', 'mage', 'guardian'],
  ['healer', 'archer', 'mage'],
  ['brawler', 'archer', 'mage', 'guardian'],
  ['healer', 'brawler', 'archer', 'mage'],
]

function runs(classes: ClassId[], average: number, floors: (typeof FLOOR_COUNTS)[number]): RunStats[] {
  const rng = seededRng(1000 + average * 7 + floors)
  const input = { content: DEFAULT_CONTENT, party: classes.length, difficulty: 'medium' as const, floors, average, classes }
  return Array.from({ length: N }, () => playRun(input, rng))
}

// Of the runs that reached the boss, the share that beat it
const boss = (r: RunStats[], floors: number) => {
  const reached = r.filter(x => x.floor === floors)
  return reached.length ? `${Math.round((100 * reached.filter(x => x.victory).length) / reached.length)}%` : '-'
}
const pct = (r: RunStats[]) => `${Math.round((100 * r.filter(x => x.victory).length) / r.length)}%`
const mean = (r: RunStats[], f: (x: RunStats) => number) => (r.reduce((n, x) => n + f(x), 0) / r.length).toFixed(1)

for (const floors of process.env.SOLO === 'off' ? [] : FLOORS) {
  console.log(`\n## Solo, ${floors} floors, Medium, ${N} runs: win rate / floor reached / damage taken / boss beaten once reached`)
  console.log(`| avg | ${CLASSES.join(' | ')} |`)
  const perEnemy: Partial<Record<string, Partial<Record<string, { visits: number; dealt: number }>>>> = {}
  for (const avg of AVERAGES) {
    const cells = CLASSES.map(c => {
      const r = runs([c], avg, floors)
      if (avg === 60)
        for (const x of r)
          for (const [kind, v] of Object.entries(x.visits[0])) {
            const t = ((perEnemy[c] ??= {})[kind] ??= { visits: 0, dealt: 0 })
            t.visits += v.visits
            t.dealt += v.dealt
          }
      const heal = c === 'healer' ? `, healed ${mean(r, x => x.healed[0])}` : ''
      return `${pct(r)} / ${mean(r, x => x.floor)} / ${mean(r, x => x.damageTaken)} / boss ${boss(r, floors)}${heal}`
    })
    console.log(`| ${avg} | ${cells.join(' | ')} |`)
  }
  const kinds = [...new Set(Object.values(perEnemy).flatMap(e => Object.keys(e ?? {})))]
  console.log(`\nDamage per visit at 60 (solo, ${floors} floors)\n| class | ${kinds.join(' | ')} |`)
  for (const c of CLASSES)
    console.log(
      `| ${c} | ${kinds
        .map(k => {
          const v = perEnemy[c]?.[k]
          return v ? (v.dealt / v.visits).toFixed(1) : '-'
        })
        .join(' | ')} |`,
    )
}

for (const floors of process.env.PARTIES === 'off' ? [] : FLOORS) {
  console.log(`\n## Parties, ${floors} floors, Medium, ${N} runs: win rate (boss beaten once reached) at 50 / 60 / 70`)
  for (const p of PARTIES)
    console.log(
      `| ${p.join(' + ')} | ${[50, 60, 70]
        .map(a => {
          const r = runs(p, a, floors)
          return `${pct(r)} (boss ${boss(r, floors)})`
        })
        .join(' | ')} |`,
    )
}
