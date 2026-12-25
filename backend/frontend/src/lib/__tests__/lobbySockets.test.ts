import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { get } from 'svelte/store'
import { createLobbyStore, createMeStore, parseLobbyMessage, parseMeMessage } from '../lobby/sockets.js'
import { maintenanceNotice } from '../maintenance.js'

// A stand-in for the browser's WebSocket: tests push messages and closes into it
class FakeSocket {
  static opened: FakeSocket[] = []
  onmessage: ((e: { data: unknown }) => void) | null = null
  onclose: ((e: { code: number }) => void) | null = null
  onerror: (() => void) | null = null
  closed = false
  constructor(readonly url: string) {
    FakeSocket.opened.push(this)
  }
  close() {
    this.closed = true
  }
  receive(m: unknown) {
    this.onmessage?.({ data: JSON.stringify(m) })
  }
  drop(code: number) {
    this.onclose?.({ code })
  }
}
const open = (url: string) => new FakeSocket(url) as unknown as WebSocket

const lobby = {
  id: 'l1',
  name: 'Friday darts',
  code: 'K7Q4MD',
  hostUserId: 'chris',
  hostName: null,
  throwOrder: 'lobby',
  access: 'friends',
  nextGame: null,
  currentSessionId: null,
  createdAt: '2026-10-02T19:40:00.000Z',
  people: [],
  invites: [],
  activity: [],
  solo: true,
  nextHostName: null,
}
const meMsg = {
  type: 'me',
  invites: [],
  teamInvites: [],
  guestClaims: [],
  tournamentRequests: [],
  game: null,
  lobby: {
    id: 'l1',
    name: 'Friday darts',
    hostName: 'Christoph',
    peopleCount: 2,
    nextGame: null,
    sessionId: null,
    gameId: null,
    youThrowNext: false,
    leg: null,
    youHost: true,
    solo: false,
    faces: [],
  },
}

beforeEach(() => {
  FakeSocket.opened = []
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('parsing', () => {
  it('takes lobby snapshots and the closed message; drops the rest quietly', () => {
    expect(parseLobbyMessage({ type: 'lobby', lobby })?.type).toBe('lobby')
    expect(parseLobbyMessage({ type: 'lobby_closed', lobbyId: 'l1' })).toEqual({ type: 'lobby_closed', lobbyId: 'l1' })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(parseLobbyMessage({ type: 'hello' })).toBeNull()
    expect(warn).not.toHaveBeenCalled()
    expect(parseLobbyMessage({ type: 'lobby', lobby: { id: 1 } })).toBeNull()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('takes the per-user message', () => {
    const parsed = parseMeMessage(meMsg)
    expect(parsed?.type === 'me' && parsed.lobby?.youHost).toBe(true)
    expect(parseMeMessage({ type: 'me', invites: 'x' })).toBeNull()
  })

  it('takes the friends message too', () => {
    const friendsMsg = {
      type: 'friends',
      friends: [
        {
          id: 'lena',
          name: 'Lena',
          friendsSince: '2026-10-04T10:00:00.000Z',
          status: { kind: 'online' },
          inYourLobby: false,
          invited: false,
          avatar: { kind: 'none' },
        },
      ],
      incoming: [],
      outgoing: [],
    }
    expect(parseMeMessage(friendsMsg)?.type).toBe('friends')
    expect(parseMeMessage({ type: 'friends', friends: 'x' })).toBeNull()
  })
})

describe('createLobbyStore', () => {
  it('opens the lobby socket and keeps the latest snapshot', () => {
    const s = createLobbyStore('l1', open)
    expect(FakeSocket.opened[0].url).toBe('/ws/lobby?lobbyId=l1')
    FakeSocket.opened[0].receive({ type: 'lobby', lobby })
    expect(get(s.lobby)?.name).toBe('Friday darts')
    s.destroy()
  })

  it('reconnects after a dropped connection', () => {
    const s = createLobbyStore('l1', open)
    FakeSocket.opened[0].drop(1006)
    vi.advanceTimersByTime(600)
    expect(FakeSocket.opened).toHaveLength(2)
    s.destroy()
  })

  it('stops on 4403/4404: you left or were removed, or the lobby closed', () => {
    const a = createLobbyStore('l1', open)
    FakeSocket.opened[0].drop(4403)
    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.opened).toHaveLength(1)
    expect(get(a.ended)).toBe('left')
    const b = createLobbyStore('l1', open)
    FakeSocket.opened[1].drop(4404)
    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.opened).toHaveLength(2)
    expect(get(b.ended)).toBe('closed')
  })

  it('a lobby_closed message ends it too, and stops the socket', () => {
    const s = createLobbyStore('l1', open)
    FakeSocket.opened[0].receive({ type: 'lobby_closed', lobbyId: 'l1' })
    expect(get(s.ended)).toBe('closed')
    expect(FakeSocket.opened[0].closed).toBe(true)
  })
})

describe('createMeStore', () => {
  it('starts on demand, keeps the latest message, stops for good', () => {
    const m = createMeStore(open)
    expect(FakeSocket.opened).toHaveLength(0)
    m.start()
    m.start()
    expect(FakeSocket.opened).toHaveLength(1)
    expect(FakeSocket.opened[0].url).toBe('/ws/me')
    FakeSocket.opened[0].receive(meMsg)
    expect(get(m)?.lobby?.name).toBe('Friday darts')
    m.stop()
    expect(get(m)).toBeNull()
    FakeSocket.opened[0].drop(1006)
    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.opened).toHaveLength(1)
  })

  it('keeps why your ranked search or match ended (matchmaking.ended), and forgets it when stopped', () => {
    const m = createMeStore(open)
    m.start()
    const ended = { type: 'matchmaking.ended', reason: 'left', by: { userId: 'lena', name: 'Lena' }, sessionId: null }
    FakeSocket.opened[0].receive(ended)
    expect(get(m.matchmakingEnded)).toEqual(ended)
    m.stop()
    expect(get(m.matchmakingEnded)).toBeNull()
  })

  it('puts a pushed maintenance notice in its store, and takes it down on null', () => {
    const m = createMeStore(open)
    m.start()
    const notice = { message: 'Down at 2', tone: 'warning', updatedAt: '2026-12-26T00:00:00.000Z' }
    FakeSocket.opened[0].receive({ type: 'maintenance', notice })
    expect(get(maintenanceNotice)).toEqual(notice)
    FakeSocket.opened[0].receive({ type: 'maintenance', notice: null })
    expect(get(maintenanceNotice)).toBeNull()
    m.stop()
  })

  it('carries the running game from /ws/me, live (#69)', () => {
    const m = createMeStore(open)
    m.start()
    FakeSocket.opened[0].receive({
      ...meMsg,
      game: { sessionId: 's1', gameId: 'x01', lobbyName: 'Friday darts', players: ['Christoph', 'Lena'] },
    })
    expect(get(m)?.game).toEqual({ sessionId: 's1', gameId: 'x01', lobbyName: 'Friday darts', players: ['Christoph', 'Lena'] })
    FakeSocket.opened[0].receive({ ...meMsg, game: null })
    expect(get(m)?.game).toBeNull()
  })

  it('gives up when signed out (4401), sends you to sign in, and starts again after signing back in', () => {
    const m = createMeStore(open)
    m.start()
    expect(m.running()).toBe(true)
    const location = { hash: '#/' }
    vi.stubGlobal('window', { location })
    FakeSocket.opened[0].drop(4401)
    expect(location.hash).toBe('#/login')
    vi.unstubAllGlobals()
    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.opened).toHaveLength(1)
    expect(m.running()).toBe(false)
    m.start()
    expect(FakeSocket.opened).toHaveLength(2)
    expect(m.running()).toBe(true)
  })

  it('keeps the friends list next to the rest, whichever comes first', () => {
    const s = createMeStore(open)
    s.start()
    FakeSocket.opened[0].receive(meMsg)
    expect(get(s)?.friends).toBeNull()
    FakeSocket.opened[0].receive({
      type: 'friends',
      friends: [],
      incoming: [
        { id: 'f1', from: { id: 'max', name: 'Max', avatar: { kind: 'none' } }, mutualFriends: 1, createdAt: '2026-10-04T10:00:00.000Z' },
      ],
      outgoing: [],
    })
    expect(get(s)?.friends?.incoming).toHaveLength(1)
    FakeSocket.opened[0].receive(meMsg)
    expect(get(s)?.friends?.incoming).toHaveLength(1)
    expect(get(s)?.lobby?.youHost).toBe(true)
    s.stop()
  })

  it('a friends message before the me message starts the state with an empty rest', () => {
    const s = createMeStore(open)
    s.start()
    FakeSocket.opened[0].receive({ type: 'friends', friends: [], incoming: [], outgoing: [] })
    expect(get(s)).toEqual({
      invites: [],
      teamInvites: [],
      guestClaims: [],
      tournamentRequests: [],
      lobby: null,
      game: null,
      friends: { friends: [], incoming: [], outgoing: [] },
      matchmaking: null,
    })
    s.stop()
  })

  it('keeps the ranked search next to the rest', () => {
    const s = createMeStore(open)
    s.start()
    const search = {
      mode: '1v1',
      firstTo: 2,
      since: '2026-10-15T20:00:00.000Z',
      range: 75,
      rating: null,
      hostUserId: 'chris',
      players: ['Christoph'],
      searching: 3,
    }
    FakeSocket.opened[0].receive({ type: 'matchmaking', search, match: null, pausedUntil: null })
    FakeSocket.opened[0].receive(meMsg)
    expect(get(s)?.matchmaking).toEqual({ search, match: null, pausedUntil: null })
    expect(get(s)?.lobby?.youHost).toBe(true)
    s.stop()
  })

  it('stop() cancels a pending reconnect, so a restart leaves one socket', () => {
    const m = createMeStore(open)
    m.start()
    FakeSocket.opened[0].drop(1006)
    m.stop()
    m.start()
    expect(FakeSocket.opened).toHaveLength(2)
    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.opened).toHaveLength(2)
  })
})
