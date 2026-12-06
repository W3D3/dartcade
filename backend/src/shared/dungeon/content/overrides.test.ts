import { describe, expect, it } from 'vitest'
import { DEFAULT_CONTENT, checkSegments, issueText, resolveContent, segmentsDiff, type SegmentsDoc } from './overrides.js'
import { SEGMENT_ITEMS, describeItem, itemEntry } from './segmentItems.js'

const rune = { name: 'Sharp Rune', rarity: 'rare', rings: ['treble'], effects: [{ effect: 'burn', value: 15 }] } as const
const issues = (doc: unknown) => checkSegments(doc).issues.map(issueText)

describe('the segments document', () => {
  it('accepts an override, a new item and a board that names them', () => {
    const doc = {
      items: { whetstoneRune: { ...SEGMENT_ITEMS.whetstoneRune, effects: [{ effect: 'base_add', value: 25 }] }, sharpRune: rune },
      board: [
        { number: 25, item: 'sharpRune' },
        { number: 20, item: 'stoneWall' },
      ],
    }
    expect(issues(doc)).toEqual([])
  })

  it.each([
    [
      { items: { x: { ...rune, effects: [{ effect: 'mult_mul', value: 50 }] } }, board: [] },
      'items.x.effects.0.value: mult_mul must be 0 to 10',
    ],
    [{ items: { x: { ...rune, effects: [{ effect: 'explode', value: 1 }] } }, board: [] }, 'items.x.effects.0.effect'],
    [{ items: { x: { ...rune, name: '  ' } }, board: [] }, 'items.x.name: Name it'],
    [{ items: { x: { ...rune, rings: ['double', 'double'] } }, board: [] }, 'items.x.rings: A ring twice'],
    [{ items: { x: { ...rune, rings: ['miss'] } }, board: [] }, 'items.x.rings.0'],
    [{ items: { tinderbox: rune }, board: [] }, 'Another kind of content has this id'],
    [{ items: { 'Bad-id': rune }, board: [] }, 'Letters and digits'],
    [{ items: {}, board: [{ number: 21, item: 'stoneWall' }] }, 'board.0.number: 21 is not on the board'],
    [
      {
        items: {},
        board: [
          { number: 5, item: 'stoneWall' },
          { number: 5, item: 'whetstoneRune' },
        ],
      },
      'board.1.number: 5 holds one item',
    ],
    [{ items: {}, board: [{ number: 5, item: 'nope' }] }, 'board.0.item: No item nope'],
    [{ items: {}, board: [], extra: 1 }, 'extra'],
  ])('refuses %j with "%s"', (doc, message) => expect(issues(doc).join('\n')).toContain(message))
})

describe('resolving the content', () => {
  it('is the code content when nothing is saved', () => expect(resolveContent({ segments: null })).toEqual(DEFAULT_CONTENT))

  it('lays the published items over the code ones by id and keeps the rest', () => {
    const doc: SegmentsDoc = {
      items: {
        stoneWall: { ...SEGMENT_ITEMS.stoneWall, name: 'Wall' },
        sharpRune: { ...rune, rings: [...rune.rings], effects: [...rune.effects] },
      },
      board: [{ number: 3, item: 'sharpRune' }],
    }
    const c = resolveContent({ segments: doc })
    expect(Object.keys(c.items).sort()).toEqual(['sharpRune', 'stoneWall', 'whetstoneRune'])
    expect(c.items.stoneWall.name).toBe('Wall')
    expect(c.items.whetstoneRune).toEqual(SEGMENT_ITEMS.whetstoneRune)
    expect(c.board).toEqual([{ number: 3, item: 'sharpRune' }])
    expect(segmentsDiff(doc)).toEqual({ changed: ['stoneWall'], added: ['sharpRune'], board: true })
  })
})

describe('an item from its data', () => {
  const hit = (ring: 'single' | 'treble' | 'miss') => ({ number: 20, ring, score: 20 })
  const fire = (ring: 'single' | 'treble' | 'miss') =>
    itemEntry({ ...rune, rings: ['treble'], effects: [{ effect: 'burn', value: 15 }] }).hooks.onDart!({
      hit: hit(ring),
      index: 0,
      visit: [hit(ring)],
      previous: null,
      dealt: [],
      target: null,
      others: 0,
      hero: { seat: 0, block: 0, healSegment: null },
    })

  it('fires only on its rings', () => {
    expect(fire('treble')).toEqual([{ effect: 'burn', value: 15 }])
    expect(fire('single')).toEqual([])
    expect(fire('miss')).toEqual([])
  })

  it('reads its text from its parameters', () => {
    expect(describeItem(SEGMENT_ITEMS.whetstoneRune)).toBe('Hits here: +10 damage.')
    expect(
      describeItem({
        ...rune,
        rings: ['double', 'treble'],
        effects: [
          { effect: 'block', value: 5, party: true },
          { effect: 'chill', value: 1 },
        ],
      }),
    ).toBe('Doubles and trebles here: 5 block for the party, Chill.')
  })
})
