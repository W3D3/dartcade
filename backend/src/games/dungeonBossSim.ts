// A Dungeon boss fight played by simulated players, for tuning the boss: a party with their starting
// artifacts, at full HP or worn down (`startHp`, a share of max HP), meets the Warden and throws with a bot's spread for a 3-dart average.
// A test helper; balance numbers come from running it over many seeds.
import { pointFor, throwAt } from '../bots/accuracy.js'
import { seededRng } from '../shared/rng.js'
import { sigmaForAverage } from '../shared/botLevels.js'
import { defencesAt } from '../shared/dungeon/content/enemies.js'
import { hitOf, onSpot, type Hit } from '../shared/dungeon/hit.js'
import { beginRun, devResolveRoom, endVisit, pickClass, startRun, throwDart, type RunState } from '../shared/dungeon/run.js'
import { DEFAULT_CONFIG, DUNGEON_RULES, type Difficulty } from '../shared/dungeon/rules.js'
import { alive } from '../shared/dungeon/state.js'

const CLASSES = ['brawler', 'archer', 'mage', 'guardian'] as const

// The party in the boss room: floor 1's fight is waved through (DEV) and the boss is the only way up
function atBoss(players: number, difficulty: Difficulty, seed: number, startHp: number): RunState {
  let s = startRun({ ...DEFAULT_CONFIG, difficulty }, players, seed)
  for (let seat = 0; seat < players; seat++) s = pickClass(s, seat, CLASSES[seat], null)
  const begun = beginRun(s)
  const heroes = begun.heroes.map(h => ({ ...h, hp: Math.max(1, Math.round(h.maxHp * startHp)) }))
  return devResolveRoom({
    ...begun,
    heroes,
    map: {
      lanes: begun.map.lanes,
      floors: [[{ lane: 2, type: 'fight' }], [{ lane: 1, type: 'boss' }]],
    },
  })
}

// Treble 20, else treble 19 when 20 does nothing, or the bull when the boss is weak there
function aim(s: RunState): string {
  if (s.scene.phase !== 'battle') return 'T20'
  const front = s.scene.battle.enemies.find(alive)
  if (!front) return 'T20'
  const d = defencesAt(front.kind, front.hp, front.maxHp, s.content.enemies)
  const bull: Hit = { number: 25, ring: 'bullseye', score: 50 }
  if (d.weak.some(spot => onSpot(bull, spot))) return 'Bull'
  const t20: Hit = { number: 20, ring: 'treble', score: 60 }
  return d.immune.some(spot => onSpot(t20, spot)) ? 'T19' : 'T20'
}

/** One boss fight: true when the party won it. */
export function bossFight(opts: { players: number; average: number; difficulty?: Difficulty; startHp?: number; seed: number }): boolean {
  const sigma = sigmaForAverage(opts.average)
  const rng = seededRng(opts.seed * 7919 + 1)
  let s = atBoss(opts.players, opts.difficulty ?? 'medium', opts.seed, opts.startHp ?? 1)
  for (let visits = 0; visits < 400 && s.scene.phase === 'battle'; visits++) {
    for (let d = 0; d < DUNGEON_RULES.dartsPerVisit && s.scene.phase === 'battle'; d++) {
      s = throwDart(s, hitOf(throwAt(pointFor(aim(s)), sigma, rng).segment))
    }
    if (s.scene.phase === 'battle') s = endVisit(s)
  }
  return s.scene.phase === 'ended' && s.scene.outcome === 'victory'
}

/** The share of `fights` boss fights the party wins. */
export function winRate(opts: { players: number; average: number; difficulty?: Difficulty; startHp?: number; fights: number }): number {
  let won = 0
  for (let seed = 1; seed <= opts.fights; seed++) if (bossFight({ ...opts, seed })) won++
  return won / opts.fights
}
