import { describe, it, expect } from 'vitest'
import { getGameView } from '../gameViews/index.js'
import { ADMIN_TOOLS } from '../admin/tools.js'

describe('getGameView', () => {
  it('Dungeon reads Dungeons & Darts, D&D where space is tight', () => {
    expect(getGameView('dungeon')).toMatchObject({ title: 'Dungeons & Darts', shortTitle: 'D&D' })
    expect(ADMIN_TOOLS.find(t => t.href === '/admin/dungeon')?.title).toBe('Dungeons & Darts playground')
  })

  it('an unknown game has a plain title and no meta line', () => {
    const view = getGameView('soccer')
    const snapshot = { type: 'snapshot', sessionId: 's', gameId: 'soccer', boardId: null, players: [], game: {}, bmStatus: null } as any
    expect(view.title).toBe('Game')
    expect(view.meta(snapshot)).toBe('')
  })

  it("Cricket's title and meta line", () => {
    const view = getGameView('cricket')
    const game = { config: { mode: 'standard', firstTo: 3 }, round: 2 } as any
    const snapshot = { type: 'snapshot', sessionId: 's', gameId: 'cricket', boardId: null, players: [{}, {}], game, bmStatus: null } as any
    expect(view.title).toBe('Cricket')
    expect(view.meta(snapshot)).toBe('2 players · Standard · First to 3 · Round 2')
  })
})
