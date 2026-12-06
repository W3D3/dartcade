// Checks the balance targets of docs/superpowers/specs/2026-12-06-dungeon-balance-overhaul-design.md
// (npm run balance:targets): each cell's measured win rate against its band, with best-aim bots on the
// code's content. RUNS sets the runs per class mix (default 200).
import { CLASS_IDS, type ClassId } from '../shared/dungeon/content/classes.js'
import { ENCOUNTERS, type BattleRoom, type Encounter } from '../shared/dungeon/content/rooms.js'
import { DEFAULT_CONTENT } from '../shared/dungeon/content/overrides.js'
import type { Difficulty, DungeonConfig } from '../shared/dungeon/rules.js'
import { seededRng } from '../shared/rng.js'
import { playFight, playRun } from './simulate.js'

const N = Number(process.env.RUNS ?? 200)

function mixes(size: number, from: readonly ClassId[] = CLASS_IDS): ClassId[][] {
  if (size === 0) return [[]]
  return from.flatMap((c, i) => mixes(size - 1, from.slice(i + 1)).map(m => [c, ...m]))
}

/** The win rate (0 to 100) of each mix, `N` runs each. */
function winRates(parties: ClassId[][], difficulty: Difficulty, average: number, floors: DungeonConfig['floors'] = 9): number[] {
  return parties.map(classes => {
    const rng = seededRng(classes.length * 1000 + average * 7 + floors)
    const input = { content: DEFAULT_CONTENT, party: classes.length, difficulty, floors, average, classes }
    let won = 0
    for (let i = 0; i < N; i++) if (playRun(input, rng).victory) won++
    return (100 * won) / N
  })
}

const mean = (xs: number[]) => xs.reduce((n, x) => n + x, 0) / xs.length
const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs)
const solo = CLASS_IDS.map(c => [c])
const parties = [...mixes(2), ...mixes(3), ...mixes(4)]

type Check = { cell: string; value: number; band: [number, number] }
const checks: Check[] = []
const check = (cell: string, value: number, band: [number, number]) => {
  checks.push({ cell, value, band })
  const ok = value >= band[0] && value <= band[1]
  console.log(`${ok ? 'PASS' : 'MISS'} | ${cell} | ${value.toFixed(1)} | ${band[0]}-${band[1]}`)
}

const soloRates = (d: Difficulty, avg: number) => {
  const r = winRates(solo, d, avg)
  console.log(`     solo ${d} ${avg}: ${CLASS_IDS.map((c, i) => `${c} ${r[i].toFixed(0)}`).join(', ')}`)
  return r
}

const easy40 = soloRates('easy', 40)
check('Easy, solo, average 40, weakest class', Math.min(...easy40), [80, 95])
check('Easy, solo, average 40, strongest class', Math.max(...easy40), [80, 98])
const medium40 = soloRates('medium', 40)
check('Medium, solo, average 40, weakest class', Math.min(...medium40), [30, 100])
const medium60 = soloRates('medium', 60)
check('Medium, solo, average 60, class spread', spread(medium60), [0, 15])
check(
  'Medium, parties of 2-4, averages 50 and 60',
  mean([...winRates(parties, 'medium', 50), ...winRates(parties, 'medium', 60)]),
  [55, 70],
)
const hard60 = soloRates('hard', 60)
check('Hard, solo, average 60', mean(hard60), [35, 45])
check('Hard, solo, average 60, class spread', spread(hard60), [0, 15])
const hard4 = mean(winRates(mixes(4), 'hard', 60))
check('Hard, 4 heroes, average 60', hard4, [35, 55])
check('Hard, average 60, 4 heroes against 1', hard4 - mean(hard60), [-25, 25])
check('Expert, solo and parties, average 70', mean([...winRates(solo, 'expert', 70), ...winRates(parties, 'expert', 70)]), [15, 25])
check('Expert, solo and parties, average 85', mean([...winRates(solo, 'expert', 85), ...winRates(parties, 'expert', 85)]), [40, 100])
check('Hard, solo, average 60, 5 floors over 9', mean(winRates(solo, 'hard', 60, 5)) - mean(hard60), [0, 100])

// HP a fresh solo hero loses to each encounter of a room on `floor`, Medium, average 60, mean over the classes
function cost(room: BattleRoom, floor: number): { encounter: Encounter; hp: number }[] {
  const pool = ENCOUNTERS[room].filter(b => floor >= b.from).at(-1)?.pool ?? []
  return pool.map(encounter => {
    const rng = seededRng(floor * 31 + encounter.length)
    const hp = CLASS_IDS.map(c => {
      const input = { content: DEFAULT_CONTENT, party: 1, difficulty: 'medium' as const, floors: 9 as const, average: 60, classes: [c] }
      return mean(Array.from({ length: N }, () => playFight(input, room, encounter, floor, rng).hpLost))
    })
    return { encounter, hp: mean(hp) }
  })
}
const fights = cost('fight', 7)
const elites = cost('elite', 7)
const boss = cost('boss', 9)
for (const [room, rows] of [
  ['fight', fights],
  ['elite', elites],
  ['boss', boss],
] as const)
  for (const r of rows) console.log(`     ${room} ${r.encounter.join(' + ')}: ${r.hp.toFixed(1)} HP`)
const most = (rows: { hp: number }[]) => Math.max(...rows.map(r => r.hp))
const least = (rows: { hp: number }[]) => Math.min(...rows.map(r => r.hp))
check('Tiers, floor 7: cheapest elite over dearest fight (HP)', least(elites) - most(fights), [0, 1000])
check('Tiers: the boss over the dearest elite (HP)', least(boss) - most(elites), [0, 1000])

const missed = checks.filter(c => c.value < c.band[0] || c.value > c.band[1]).length
console.log(`\n${checks.length - missed} of ${checks.length} targets met`)
