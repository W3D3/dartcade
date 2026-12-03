// Bot-played Dungeon runs on draft content, for the admin content pages' Simulate. The runs fold the
// game's own reducers (shared/dungeon/run.ts); the bot throws like the X01 bots (bots/accuracy.ts):
// a Gaussian spread around its aim, sized for a 3-dart average. It aims at the treble 20 in a fight
// and on a rest, at either half of the board on the map, takes the first treasure and votes the first
// decision of an event.
import { pointFor, throwAt } from '../bots/accuracy.js'
import type { DungeonContent } from '../shared/dungeon/content/overrides.js'
import { ENEMIES } from '../shared/dungeon/content/enemies.js'
import { hitOf } from '../shared/dungeon/hit.js'
import type { Difficulty, DungeonConfig } from '../shared/dungeon/rules.js'
import {
  beginRun,
  endVisit,
  openVisit,
  pickClass,
  pickTreasure,
  startRun,
  throwDart,
  voteEvent,
  type RunState,
} from '../shared/dungeon/run.js'
import { sigmaForAverage } from '../shared/botLevels.js'
import { seededRng, type Rng } from '../shared/rng.js'

export const SIM_LIMITS = { runs: 200, party: 4, logLines: 300 } as const

export type SimInput = {
  content: DungeonContent
  runs: number
  party: number
  difficulty: Difficulty
  floors: DungeonConfig['floors']
  /** The bots' 3-dart average. */
  average: number
  seed: number
}

export type SimResult = {
  runs: number
  victories: number
  /** Means over the runs. */
  cleared: number
  fights: number
  roundsPerFight: number
  damageTaken: number
  /** HP left across the party at the end, victories and defeats alike. */
  hpLeft: number
  /** The first run, visit by visit. */
  log: string[]
}

const CLASSES = ['brawler', 'archer', 'mage', 'guardian'] as const
// A run that has not ended after this many visits is cut off (a fight nobody can win, say)
const MAX_VISITS = 2000

const ringLabel = (r: string, n: number) =>
  r === 'miss' ? 'miss' : r === 'bullseye' ? 'Bull' : r === 'bull' ? '25' : `${r === 'treble' ? 'T' : r === 'double' ? 'D' : 'S'}${n}`

function oneRun(input: SimInput, rng: Rng, log: string[] | null) {
  const sigma = sigmaForAverage(input.average)
  const cfg: DungeonConfig = { difficulty: input.difficulty, floors: input.floors }
  let s: RunState = startRun(cfg, input.party, Math.floor(rng() * 2 ** 32), input.content)
  CLASSES.slice(0, input.party).forEach((c, seat) => (s = pickClass(s, seat, c, null)))
  s = beginRun(s)
  const enemyName = (uid: string | null, st: RunState) => {
    const e = st.scene.phase === 'battle' ? st.scene.battle.enemies.find(x => x.uid === uid) : undefined
    return e ? ENEMIES[e.kind].name : '-'
  }
  let fights = 0
  let rounds = 0
  let damageTaken = 0
  for (let visits = 0; visits < MAX_VISITS && s.scene.phase !== 'ended'; visits++) {
    const scene = s.scene
    if (scene.phase === 'treasure') s = pickTreasure(s, s.turn, 0)
    else if (scene.phase === 'event') s = voteEvent(s, s.turn, 0)
    else {
      const aim = scene.phase === 'map' ? pointFor(rng() < 0.5 ? 'T11' : 'T6') : pointFor('T20')
      const before = s
      s = openVisit(s)
      for (let i = 0; i < 3; i++) s = throwDart(s, hitOf(throwAt(aim, sigma, rng).segment))
      const thrown = s
      s = endVisit(s)
      if (before.scene.phase === 'battle') {
        const round = before.scene.battle.round
        const t = thrown.trace
        if (log && t)
          log.push(
            `F${before.floor} R${round} P${t.seat + 1}: ${t.darts.map(d => `${ringLabel(d.ring, d.number)} ${d.damage}`).join(', ')} = ${t.total} on ${enemyName(t.darts[0]?.target ?? null, before)}`,
          )
        const ended = s.scene.phase !== 'battle' || s.floor !== before.floor
        if (ended) {
          fights++
          rounds += round
        }
        const turn = !ended && s.scene.phase === 'battle' && s.scene.battle.round > round ? s.scene.battle.lastEnemyTurn : null
        // The enemies act inside endVisit, so the HP lost across it is their damage (a defeat's last turn too)
        damageTaken += s.heroes.reduce((n, h) => n + Math.max(0, thrown.heroes[h.seat].hp - h.hp), 0)
        for (const a of turn?.actions ?? []) {
          const hurt = a.hits.reduce((n, h) => n + h.damage, 0)
          log?.push(
            `  ${enemyName(a.uid, s)}: ${a.name}${a.hits.length ? `, ${hurt} damage (${a.hits.reduce((n, h) => n + h.blocked, 0)} blocked)` : ''}`,
          )
        }
      }
    }
  }
  const outcome = s.scene.phase === 'ended' ? s.scene.outcome : null
  log?.push(outcome ? `${outcome === 'victory' ? 'Victory' : 'Defeat'} after ${s.cleared} rooms` : `Cut off after ${MAX_VISITS} visits`)
  return { victory: outcome === 'victory', cleared: s.cleared, fights, rounds, damageTaken, hpLeft: s.heroes.reduce((n, h) => n + h.hp, 0) }
}

export function simulate(input: SimInput): SimResult {
  const rng = seededRng(input.seed)
  const log: string[] = []
  const runs = Array.from({ length: input.runs }, (_, i) => oneRun(input, rng, i === 0 ? log : null))
  const mean = (f: (r: (typeof runs)[number]) => number) => Math.round((runs.reduce((n, r) => n + f(r), 0) / runs.length) * 10) / 10
  const fights = runs.reduce((n, r) => n + r.fights, 0)
  return {
    runs: runs.length,
    victories: runs.filter(r => r.victory).length,
    cleared: mean(r => r.cleared),
    fights: mean(r => r.fights),
    roundsPerFight: fights === 0 ? 0 : Math.round((runs.reduce((n, r) => n + r.rounds, 0) / fights) * 10) / 10,
    damageTaken: mean(r => r.damageTaken),
    hpLeft: mean(r => r.hpLeft),
    log: log.slice(0, SIM_LIMITS.logLines),
  }
}
