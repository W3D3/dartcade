import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { get } from 'svelte/store'
import { createSessionStore, parseCamera, parseNotice, parseSnapshot } from '../ws.js'
import fixture from './fixtures/x01-snapshot.json'

describe('parseSnapshot', () => {
  it('parses a snapshot the backend sends, typed by game', () => {
    const s = parseSnapshot(fixture)
    expect(s?.gameId).toBe('x01')
    if (s?.gameId === 'x01') expect(s.game.scores).toHaveLength(2)
  })

  it('strips unknown fields from a snapshot', () => {
    const s = parseSnapshot({ ...fixture, extra: 1, game: { ...fixture.game, extra: 2 } })
    expect(s).not.toBeNull()
    expect(s && 'extra' in s).toBe(false)
    expect(s && 'extra' in s.game).toBe(false)
  })

  it('stays silent about messages that are not snapshots', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    for (const m of [null, 'x', 42, {}, { type: 'hello' }]) expect(parseSnapshot(m)).toBeNull()
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('rejects anything else, with a warning for snapshot-like messages', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    for (const m of [null, 'x', 42, {}, { type: 'hello' }, { ...fixture, game: {} }, { ...fixture, gameId: 'cricket' }]) {
      expect(parseSnapshot(m)).toBeNull()
    }
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('parseNotice', () => {
  const notice = { type: 'notice', code: 'not_your_turn', boardId: 'b', throwerName: 'Lena', throwerBoard: "Lena's place" }

  it('parses a not-your-turn notice', () => {
    expect(parseNotice(notice)).toEqual(notice)
  })

  it('takes a thrower who enters darts by hand', () => {
    expect(parseNotice({ ...notice, throwerBoard: null })).toEqual({ ...notice, throwerBoard: null })
  })

  it('parses an unreadable-dart notice', () => {
    const unreadable = { type: 'notice', code: 'unreadable_dart', boardId: 'b' }
    expect(parseNotice(unreadable)).toEqual(unreadable)
  })

  it('ignores anything else, silently', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    for (const m of [null, 'x', { type: 'notice' }, { ...notice, code: 'other' }, { ...notice, throwerName: undefined }, fixture]) {
      expect(parseNotice(m)).toBeNull()
    }
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('parseCamera', () => {
  it('parses a new camera still of a board', () => {
    expect(parseCamera({ type: 'camera', boardId: 'b', cam: 1, version: 7 })).toEqual({ type: 'camera', boardId: 'b', cam: 1, version: 7 })
  })

  it('ignores anything else, silently', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    for (const m of [null, { type: 'camera' }, { type: 'camera', boardId: 'b', cam: 4, version: 1 }, fixture]) {
      expect(parseCamera(m)).toBeNull()
    }
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})

type MockSocket = {
  onopen: (() => void) | null
  onclose: ((e: { code: number }) => void) | null
  onmessage: ((e: { data: string }) => void) | null
  close: () => void
}

function stubWebSocket(): MockSocket[] {
  const sockets: MockSocket[] = []
  vi.stubGlobal(
    'WebSocket',
    class {
      onopen: (() => void) | null = null
      onclose: ((e: { code: number }) => void) | null = null
      onmessage: ((e: { data: string }) => void) | null = null
      onerror = null
      constructor() {
        sockets.push(this)
      }
      close() {
        /* the test closes it */
      }
      send() {
        /* unused */
      }
    },
  )
  return sockets
}

describe('createSessionStore', () => {
  it('says whether the game socket is open', () => {
    const sockets = stubWebSocket()
    vi.useFakeTimers()
    try {
      const store = createSessionStore('s1')
      expect(get(store.connected)).toBe(false)
      sockets[0].onopen?.()
      expect(get(store.connected)).toBe(true)
      sockets[0].onclose?.({ code: 1006 })
      expect(get(store.connected)).toBe(false)
      store.destroy()
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('keeps the newest still version per board and camera', () => {
    const sockets = stubWebSocket()
    vi.useFakeTimers()
    try {
      const store = createSessionStore('s1')
      expect(get(store.cameras)).toEqual({})
      const send = (m: unknown) => sockets[0].onmessage?.({ data: JSON.stringify(m) })
      send({ type: 'camera', boardId: 'b1', cam: 0, version: 5 })
      send({ type: 'camera', boardId: 'b1', cam: 2, version: 6 })
      send({ type: 'camera', boardId: 'b2', cam: 0, version: 7 })
      // A late, older one doesn't win
      send({ type: 'camera', boardId: 'b1', cam: 0, version: 4 })
      expect(get(store.cameras)).toEqual({ 'b1:0': 5, 'b1:2': 6, 'b2:0': 7 })
      // A snapshot leaves them alone
      send(fixture)
      expect(get(store.cameras)).toEqual({ 'b1:0': 5, 'b1:2': 6, 'b2:0': 7 })
      store.destroy()
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('marks the tab stale when a snapshot does not parse', () => {
    const sockets = stubWebSocket()
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const store = createSessionStore('s1')
      const send = (m: unknown) => sockets[0].onmessage?.({ data: JSON.stringify(m) })
      send(fixture)
      send({ type: 'camera', boardId: 'b1', cam: 0, version: 5 })
      expect(get(store.stale)).toBe(false)
      send({ ...fixture, game: {} })
      expect(get(store.stale)).toBe(true)
      // The last good snapshot stays
      expect(get(store.snapshot)?.gameId).toBe('x01')
      store.destroy()
    } finally {
      warn.mockRestore()
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  describe('a dead session (NotFound/Forbidden close)', () => {
    beforeEach(() => {
      vi.stubGlobal('window', { location: { hash: '' } })
    })
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('goes home when the game carried no lobby', () => {
      const sockets = stubWebSocket()
      window.location.hash = '#/session/s1'
      createSessionStore('s1')
      sockets[0].onclose?.({ code: 4404 }) // NotFound
      expect(window.location.hash).toBe('#/')
    })

    it('goes to the lobby when the last snapshot had one (Forbidden too)', () => {
      const sockets = stubWebSocket()
      window.location.hash = '#/session/s1'
      createSessionStore('s1')
      sockets[0].onmessage?.({ data: JSON.stringify({ ...fixture, lobbyId: 'l1' }) })
      sockets[0].onclose?.({ code: 4403 }) // Forbidden
      expect(window.location.hash).toBe('#/lobby')
    })

    it('never overrides a successful Leave or End, which already navigated away', () => {
      const sockets = stubWebSocket()
      window.location.hash = '#/session/s1'
      createSessionStore('s1')
      // The page already left the session route (a successful Leave/End) before this fires
      window.location.hash = '#/boards'
      sockets[0].onclose?.({ code: 4404 }) // NotFound
      expect(window.location.hash).toBe('#/boards')
    })
  })
})
