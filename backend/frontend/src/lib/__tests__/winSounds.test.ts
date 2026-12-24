import { describe, it, expect, vi } from 'vitest'
import { createWinSounds, uploadClips, winEvent, type WinSounds } from '../caller/winSounds.js'
import type { Snapshot } from '../ws.js'

// Only what winEvent reads: the game, its status and results, its legs
const snap = (o: {
  legs?: number[]
  status?: string
  results?: unknown
  voided?: boolean
  finishPending?: boolean
  gameId?: string
  sessionId?: string
  teams?: unknown
}) =>
  ({
    sessionId: o.sessionId ?? 's',
    gameId: o.gameId ?? 'x01',
    status: o.status ?? 'active',
    results: o.results ?? null,
    voided: o.voided,
    finishPending: o.finishPending ?? false,
    game: { legs: o.legs ?? [0, 0], teams: o.teams },
  }) as unknown as Snapshot

const won = [
  { placement: 1, forfeited: false },
  { placement: 2, forfeited: false },
]

describe('winEvent', () => {
  it('is a leg when the legs played go up while the game runs', () => {
    expect(winEvent(snap({ legs: [0, 0] }), snap({ legs: [1, 0] }))).toBe('leg')
    expect(winEvent(snap({ gameId: 'cricket', legs: [1, 1] }), snap({ gameId: 'cricket', legs: [1, 2] }))).toBe('leg')
    const team = (legs: number) => [{ seats: [0, 1], legs }]
    expect(winEvent(snap({ teams: team(0) }), snap({ teams: team(1) }))).toBe('leg')
  })
  it('is the match when the game finishes with a winner, and only then', () => {
    expect(winEvent(snap({ legs: [1, 0] }), snap({ legs: [2, 0], status: 'finished', results: won }))).toBe('match')
    // A mode without legs has a match win too
    expect(winEvent(snap({ gameId: 'atc' }), snap({ gameId: 'atc', status: 'finished', results: won }))).toBe('match')
  })
  it('is nothing for an abort, a void, a forfeit, a co-op run, a mission or another game', () => {
    expect(winEvent(snap({}), snap({ status: 'aborted' }))).toBeNull()
    expect(winEvent(snap({}), snap({ status: 'finished', results: won, voided: true }))).toBeNull()
    const forfeit = [
      { placement: 1, forfeited: false },
      { placement: 2, forfeited: true },
    ]
    expect(winEvent(snap({}), snap({ status: 'finished', results: forfeit }))).toBeNull()
    expect(winEvent(snap({ gameId: 'dungeon' }), snap({ gameId: 'dungeon', status: 'finished', results: won }))).toBeNull()
    expect(winEvent(snap({ gameId: 'mission' }), snap({ gameId: 'mission', status: 'finished', results: won }))).toBeNull()
    expect(winEvent(snap({ sessionId: 'old' }), snap({ legs: [1, 0] }))).toBeNull()
    expect(winEvent(null, snap({ status: 'finished', results: won }))).toBeNull()
    // An undo taking a leg back
    expect(winEvent(snap({ legs: [1, 0] }), snap({ legs: [0, 0] }))).toBeNull()
  })
})

const sound = { bytes: 1000, updatedAt: '2026-12-14T10:00:00.000Z' }

function setup(uploads: WinSounds | null, on = true) {
  const files = { say: vi.fn(), stop: vi.fn() }
  const builtin = { legWin: vi.fn(), matchWin: vi.fn() }
  const settings = { winSounds: on, winVolume: 0.7 }
  const wins = createWinSounds({ settings: () => settings, uploads: Promise.resolve(uploads), files, builtin })
  return { wins, files, builtin, settings }
}
const flush = () => new Promise(r => setTimeout(r))

describe('createWinSounds', () => {
  it('plays the built-in leg and match sounds', async () => {
    const { wins, builtin, files } = setup(null)
    wins.onSnapshot(snap({ legs: [0, 0] }), snap({ legs: [1, 0] }))
    wins.onSnapshot(snap({ legs: [1, 0] }), snap({ legs: [2, 0], status: 'finished', results: won }))
    await flush()
    expect(builtin.legWin).toHaveBeenCalledTimes(1)
    expect(builtin.matchWin).toHaveBeenCalledTimes(1)
    expect(files.say).not.toHaveBeenCalled()
  })
  it("plays the player's upload in place of the built-in one, for its kind only", async () => {
    const { wins, builtin, files } = setup({ leg: null, match: sound })
    wins.onSnapshot(snap({ legs: [0, 0] }), snap({ legs: [1, 0] }))
    wins.onSnapshot(snap({ legs: [1, 0] }), snap({ legs: [2, 0], status: 'finished', results: won }))
    await flush()
    expect(builtin.legWin).toHaveBeenCalledTimes(1)
    expect(builtin.matchWin).not.toHaveBeenCalled()
    expect(files.say).toHaveBeenCalledTimes(1)
    expect(files.say.mock.calls[0][0]).toEqual([['match']])
    expect(await files.say.mock.calls[0][1]).toEqual({ match: ['/api/me/win-sounds/match?v=2026-12-14T10%3A00%3A00.000Z'] })
  })
  it('is silent with the switch off', async () => {
    const { wins, builtin, files } = setup({ leg: sound, match: sound }, false)
    wins.onSnapshot(snap({ legs: [0, 0] }), snap({ legs: [1, 0] }))
    await flush()
    expect(builtin.legWin).not.toHaveBeenCalled()
    expect(files.say).not.toHaveBeenCalled()
  })
  it('is silent while winsounds.enabled is off', async () => {
    const builtin = { legWin: vi.fn(), matchWin: vi.fn() }
    const wins = createWinSounds({
      settings: () => ({ winSounds: true, winVolume: 1 }),
      uploads: Promise.resolve(null),
      files: { say: vi.fn(), stop: vi.fn() },
      builtin,
      enabled: () => false,
    })
    wins.onSnapshot(snap({ legs: [0, 0] }), snap({ legs: [1, 0] }))
    await flush()
    expect(builtin.legWin).not.toHaveBeenCalled()
  })
  it('plays only the match sound for the leg that wins the match, held until Finish', async () => {
    const { wins, builtin } = setup(null)
    // The checkout dart adds the leg while the game waits for Finish; Finish ends it
    const held = snap({ legs: [1, 0], finishPending: true })
    wins.onSnapshot(snap({ legs: [0, 0] }), held)
    wins.onSnapshot(held, snap({ legs: [1, 0], status: 'finished', results: won }))
    await flush()
    expect(builtin.legWin).not.toHaveBeenCalled()
    expect(builtin.matchWin).toHaveBeenCalledTimes(1)
  })
  it('plays a leg undone and won again once', async () => {
    const { wins, builtin } = setup(null)
    wins.onSnapshot(snap({ legs: [0, 0] }), snap({ legs: [1, 0] }))
    wins.onSnapshot(snap({ legs: [1, 0] }), snap({ legs: [0, 0] }))
    wins.onSnapshot(snap({ legs: [0, 0] }), snap({ legs: [1, 0] }))
    wins.onSnapshot(snap({ legs: [1, 0] }), snap({ legs: [1, 1] }))
    await flush()
    expect(builtin.legWin).toHaveBeenCalledTimes(2)
  })
  it('falls back to the built-in sounds when the uploads cannot be read', async () => {
    const builtin = { legWin: vi.fn(), matchWin: vi.fn() }
    const wins = createWinSounds({
      settings: () => ({ winSounds: true, winVolume: 1 }),
      uploads: Promise.reject(new Error('offline')),
      files: { say: vi.fn(), stop: vi.fn() },
      builtin,
    })
    wins.onSnapshot(snap({ legs: [0, 0] }), snap({ legs: [1, 0] }))
    await flush()
    expect(builtin.legWin).toHaveBeenCalledTimes(1)
  })
})

it('uploadClips names a clip per uploaded kind', () => {
  expect(uploadClips(null)).toEqual({})
  expect(uploadClips({ leg: sound, match: null })).toEqual({ leg: ['/api/me/win-sounds/leg?v=2026-12-14T10%3A00%3A00.000Z'] })
})
