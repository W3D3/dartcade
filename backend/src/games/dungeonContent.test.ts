import { afterEach, describe, expect, it } from 'vitest'
import type { BoardEvent } from '../session/types.js'
import { DEFAULT_CONTENT, resolveContent, type SegmentsDoc } from '../shared/dungeon/content/overrides.js'
import { SEGMENT_ITEMS } from '../shared/dungeon/content/segmentItems.js'
import type { RunState } from '../shared/dungeon/run.js'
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
})
