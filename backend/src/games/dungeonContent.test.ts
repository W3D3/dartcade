import { afterEach, describe, expect, it } from 'vitest'
import type { BoardEvent } from '../session/types.js'
import { CODE_ENEMIES, DEFAULT_CONTENT, resolveContent, type SegmentsDoc } from '../shared/dungeon/content/overrides.js'
import { ARTIFACTS, offeredIds } from '../shared/dungeon/content/artifacts.js'
import type { ArtifactDef } from '../shared/dungeon/content/artifactRules.js'
import type { EnemyDef } from '../shared/dungeon/content/types.js'
import { SEGMENT_ITEMS } from '../shared/dungeon/content/segmentItems.js'
import type { RunState } from '../shared/dungeon/run.js'
import { enemyScale, scaledHp } from '../shared/dungeon/rules.js'
import { seededRng } from '../shared/rng.js'
import { dungeonModule as game, type DungeonConfig } from './dungeon.js'
import { setDungeonContent } from './dungeonContent.js'

const cfg: DungeonConfig = { difficulty: 'medium', floors: 5 }
const players = [{ name: 'P0' }]
const rune = (value: number): SegmentsDoc => ({
  items: { whetstoneRune: { ...SEGMENT_ITEMS.whetstoneRune, effects: [{ effect: 'base_add', value }] } },
  board: [{ number: 19, item: 'whetstoneRune' }],
})
const dart = (number: number, index: number): BoardEvent => ({
  kind: 'dart.detected',
  data: { visit_id: 'v', index, dart: { segment: { name: '', number, bed: 'Single', multiplier: 1 }, score: number }, source_seq: 1 },
})

// What the engine does with a game: init, then fold its inputs
function play(): RunState {
  let s = game.init(cfg, players, seededRng(7))
  s = game.onUserAction(s, { type: 'dungeon_pick_class', seat: 0, classId: 'brawler' }).state
  s = game.onUserAction(s, { type: 'dungeon_start' }).state
  s = game.onBoardEvent(s, { kind: 'visit.opened', data: {} }).state
  for (const i of [0, 1, 2]) s = game.onBoardEvent(s, dart(19, i)).state
  return game.onBoardEvent(s, { kind: 'takeout.finished', data: {} }).state
}

const runeStep = (s: RunState) => s.trace?.darts[0].steps.find(st => st.source === 'segment' && st.id === 'whetstoneRune')?.value

afterEach(() => setDungeonContent(DEFAULT_CONTENT))

describe('the saved content', () => {
  it('is what a new run plays: the start items are placed and fire', () => {
    setDungeonContent(resolveContent({ segments: rune(30) }))
    const s = play()
    expect(s.items).toEqual([{ number: 19, item: 'whetstoneRune' }])
    expect(s.trace?.darts[0].steps).toContainEqual(expect.objectContaining({ source: 'segment', id: 'whetstoneRune', value: 30 }))
  })

  it('names the run’s items in the view, renamed or new', () => {
    const doc = rune(30)
    doc.items.whetstoneRune.name = 'Grindstone'
    setDungeonContent(resolveContent({ segments: doc }))
    expect(game.view(play(), players).itemNames).toMatchObject({ whetstoneRune: 'Grindstone', stoneWall: 'Stone Wall' })
  })

  it('changes how a stored run replays (a prototyping tool, not replay safe)', () => {
    setDungeonContent(resolveContent({ segments: rune(30) }))
    const before = play()
    setDungeonContent(resolveContent({ segments: rune(150) }))
    // The rune's own step in the first dart, not damage or HP: those depend on the enemies' balance
    expect(runeStep(before)).toBe(30)
    expect(runeStep(play())).toBe(150)
  })

  it("plays an admin's enemies: a new one shows up with its sprite and name, an override its numbers, an intent its animation", () => {
    const imp: EnemyDef = {
      name: 'Imp',
      rarity: 'common',
      hp: 50,
      sprite: 'slime',
      pattern: [{ kind: 'attack', id: 'impBite', name: 'Bite', value: 6, fx: 'boneSlash' }],
      defences: { weak: [], resist: [], immune: [] },
      note: '',
      appears: [{ room: 'fight', from: 1, weight: 10 }],
    }
    setDungeonContent(resolveContent({ enemies: { enemies: { imp, slime: { ...CODE_ENEMIES.slime, hp: 7 } } } }))
    const kinds = new Set<string>()
    for (let seed = 1; seed <= 20; seed++) {
      let s = game.init(cfg, players, seededRng(seed))
      s = game.onUserAction(s, { type: 'dungeon_pick_class', seat: 0, classId: 'brawler' }).state
      s = game.onUserAction(s, { type: 'dungeon_start' }).state
      const view = game.view(s, players)
      for (const e of view.battle?.enemies ?? []) {
        kinds.add(e.kind)
        if (e.kind === 'imp')
          expect(e).toMatchObject({
            name: 'Imp',
            sprite: 'slime',
            maxHp: scaledHp(50, enemyScale(1, 1, cfg.difficulty).hp),
            intent: { name: 'Bite', fx: 'boneSlash' },
          })
        if (e.kind === 'slime') expect(e.maxHp).toBe(scaledHp(7, enemyScale(1, 1, cfg.difficulty).hp))
      }
    }
    expect(kinds).toContain('imp')
  })

  it("plays an admin's artifacts: a granted one is the first hero's from the start (no XP), and the view names it as saved", () => {
    const charm: ArtifactDef = {
      name: 'Lucky Charm',
      rarity: 'rare',
      trigger: 'On each dart',
      sprite: 'pinCushion',
      rules: [{ hook: 'onDart', when: [{ kind: 'dart', n: 1 }], effects: [{ effect: 'base_add', value: 20 }] }],
    }
    setDungeonContent(resolveContent({ artifacts: { artifacts: { charm, tinderbox: { ...ARTIFACTS.tinderbox, name: 'Firestarter' } } } }))
    let s = game.init({ ...cfg, grant: 'charm' }, players, seededRng(3))
    s = game.onUserAction(s, { type: 'dungeon_pick_class', seat: 0, classId: 'brawler' }).state
    s = game.onUserAction(s, { type: 'dungeon_start' }).state
    expect(s.heroes[0].artifacts).toEqual(['ironKnuckles', 'charm'])
    expect(s.dev).toBe(true)
    const view = game.view(s, players)
    expect(view.artifacts.charm).toMatchObject({
      name: 'Lucky Charm',
      rarity: 'rare',
      sprite: 'pinCushion',
      description: 'A dart, when it is your first dart: +20 damage.',
    })
    expect(view.artifacts.ironKnuckles.name).toBe('Iron Knuckles')
  })

  it('never offers a class artifact, and offers a saved new one', () => {
    const charm: ArtifactDef = { name: 'Lucky Charm', rarity: 'common', trigger: 'On each dart', sprite: 'pinCushion', rules: [] }
    const roster = resolveContent({ artifacts: { artifacts: { charm } } }).artifacts
    expect(offeredIds(roster)).toContain('charm')
    expect(offeredIds(roster).some(id => roster[id].rarity === 'class')).toBe(false)
  })
})
