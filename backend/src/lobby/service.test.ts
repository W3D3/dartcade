import { missionModule } from '../games/mission.js'
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { sql, type Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { setupFlags } from '../flags/index.js'
import { insertBoard } from '../db/queries.js'
import { boardInOpenLobby } from '../db/lobbies.js'
import { SessionEngine, type EngineStore } from '../session/engine.js'
import { setAccountCleanup, runAccountCleanup, cleanUpAccount } from '../auth/cleanup.js'
import { applyBan } from '../auth/ban.js'
import { LobbyHub } from './hub.js'
import { LobbyService } from './service.js'
import { DEFAULT_AVATAR_FINISH } from '../shared/avatarFinishes.js'
import { insertUsers } from '../test/fixtures.js'

const defaultAvatar = { kind: 'preset' as const, foreground: DEFAULT_AVATAR_FINISH, background: DEFAULT_AVATAR_FINISH }

const makeStore = () =>
  ({
    insertSession: vi.fn().mockResolvedValue(undefined),
    getActiveSessions: vi.fn().mockResolvedValue([]),
    getSessionEvents: vi.fn().mockResolvedValue([]),
    appendEvent: vi.fn().mockResolvedValue(undefined),
    insertDarts: vi.fn().mockResolvedValue(undefined),
    deleteDarts: vi.fn().mockResolvedValue(undefined),
    finishSession: vi.fn().mockResolvedValue(undefined),
    abortSession: vi.fn().mockResolvedValue(undefined),
    getAvatars: vi.fn().mockResolvedValue(new Map()),
    getBoardOwners: vi.fn().mockResolvedValue(new Map()),
  }) satisfies EngineStore
const sock = () => ({ readyState: 1, send: vi.fn(), close: vi.fn() }) as any
// The last lobby or me message (a /ws/me socket also gets the friends list when it opens)
const lastMsg = (ws: { send: { mock: { calls: unknown[][] } } }) =>
  ws.send.mock.calls
    .map(c => JSON.parse(String(c[0])))
    .filter(m => m.type !== 'friends')
    .at(-1)
const friendsMsg = { type: 'friends' as const, friends: [], incoming: [], outgoing: [] }
describe.skipIf(!process.env.TEST_DATABASE_URL)('LobbyService', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  let engineStore: ReturnType<typeof makeStore>
  let engine: SessionEngine
  let hub: LobbyHub
  let lobbies: LobbyService
  const online = new Set<string>()

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('lobby_service_test'))
    await insertUsers(db, [
      { id: 'chris', name: 'Christoph' },
      { id: 'lena', name: 'Lena' },
      { id: 'max', name: 'Max' },
      { id: 'sam', name: 'Sam' },
    ])
    await insertBoard(db, { id: 'living', owner_user_id: 'chris', name: 'Living room', token_hash: 'h-living' })
    await insertBoard(db, { id: 'lenas', owner_user_id: 'lena', name: "Lena's place", token_hash: 'h-lenas' })
    await insertBoard(db, { id: 'garage', owner_user_id: 'chris', name: 'Garage', token_hash: 'h-garage' })
  })
  afterAll(async () => {
    await close()
  })

  beforeEach(async () => {
    await db.deleteFrom('lobby_activity').execute()
    await db.deleteFrom('lobby_invites').execute()
    await db.deleteFrom('lobby_people').execute()
    await db.deleteFrom('lobbies').execute()
    await db.deleteFrom('friendships').execute()
    await db
      .updateTable('user')
      .set({ preferences: sql`'{}'::jsonb` })
      .execute()
    online.clear()
    for (const b of ['living', 'lenas', 'garage']) online.add(b)
    engineStore = makeStore()
    hub = new LobbyHub()
    engine = new SessionEngine(
      engineStore,
      vi.fn(),
      undefined,
      undefined,
      e => lobbies.onGameEnded(e),
      e => lobbies.onGameStarted(e),
    )
    lobbies = new LobbyService({ db, engine, hub, isBoardOnline: b => online.has(b) })
  })

  const befriend = (a: string, b: string) =>
    db
      .insertInto('friendships')
      .values({ id: `${a}-${b}`, requester_id: a, addressee_id: b, status: 'accepted' })
      .execute()

  it('a failed /ws/me push is logged; the change stands and friends are still told', async () => {
    const statusChanged = vi.fn()
    const warn = vi.fn()
    lobbies = new LobbyService({ db, engine, hub, isBoardOnline: b => online.has(b), onStatusChange: statusChanged, warn })
    const { id } = await lobbies.create('chris')
    const pushMe = vi.spyOn(lobbies, 'pushMe').mockRejectedValue(new Error('boom'))
    await lobbies.update('chris', id, { access: 'invite' })
    expect((await lobbies.view(id))?.access).toBe('invite')
    expect(statusChanged).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledWith('/ws/me push failed', expect.objectContaining({ userId: 'chris', err: new Error('boom') }))
    statusChanged.mockClear()
    await lobbies.close('chris', id)
    expect(await lobbies.view(id)).toBeNull()
    expect(statusChanged).toHaveBeenLastCalledWith(['chris'])
    pushMe.mockRestore()
  })

  it('tells friends whose status changed: joins, leaves, closes, access changes', async () => {
    const statusChanged = vi.fn()
    lobbies = new LobbyService({ db, engine, hub, isBoardOnline: b => online.has(b), onStatusChange: statusChanged })
    const { id, code } = await lobbies.create('chris')
    expect(statusChanged).toHaveBeenLastCalledWith(['chris'])
    await lobbies.join('lena', id, code)
    expect(statusChanged).toHaveBeenLastCalledWith(expect.arrayContaining(['chris', 'lena']))
    await lobbies.update('chris', id, { access: 'invite' })
    expect(statusChanged).toHaveBeenLastCalledWith(expect.arrayContaining(['chris', 'lena']))
    await lobbies.leave('lena', id)
    expect(statusChanged).toHaveBeenLastCalledWith(expect.arrayContaining(['lena']))
    await lobbies.close('chris', id)
    expect(statusChanged).toHaveBeenLastCalledWith(['chris'])
  })

  it("doesn't rebuild friends' lists for a change they don't see: ready, the next game", async () => {
    const statusChanged = vi.fn()
    lobbies = new LobbyService({ db, engine, hub, isBoardOnline: b => online.has(b), onStatusChange: statusChanged })
    const { id, code } = await lobbies.create('chris')
    await lobbies.join('lena', id, code)
    const lena = (await lobbies.view(id))?.people.find(p => p.userId === 'lena')
    statusChanged.mockClear()
    await lobbies.updatePerson('lena', id, lena!.id, { ready: true })
    await lobbies.update('chris', id, { throwOrder: 'random' })
    expect((await lobbies.view(id))?.people.find(p => p.userId === 'lena')?.ready).toBe(true)
    expect(statusChanged).not.toHaveBeenCalled()
  })

  it('notes in the history (and so in the lobby chat) who got ready and what the game changed to', async () => {
    const { id, code } = await lobbies.create('chris')
    await lobbies.join('lena', id, code)
    const lena = (await lobbies.view(id))?.people.find(p => p.userId === 'lena')
    await lobbies.updatePerson('lena', id, lena!.id, { ready: true })
    // Ready again is no news; not ready isn't either
    await lobbies.updatePerson('lena', id, lena!.id, { ready: true })
    await lobbies.updatePerson('lena', id, lena!.id, { ready: false })
    await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { startScore: 301 } } })
    const activity = (await lobbies.view(id))?.activity ?? []
    expect(activity.slice(0, 2).map(a => [a.kind, a.actorUserId, a.data])).toMatchObject([
      ['game_changed', 'chris', { name: 'Christoph', gameId: 'x01', config: { startScore: 301 } }],
      ['ready', 'lena', { name: 'Lena', userId: 'lena' }],
    ])
    expect(activity.filter(a => a.kind === 'ready')).toHaveLength(1)
  })

  describe('create, join, leave', () => {
    it('keeps the default name within the 48 characters a rename allows', async () => {
      await insertUsers(db, [{ id: 'long', name: 'Bartholomew Maximilian von Hohenzollern-Sigmaringen' }])
      const { name } = await lobbies.create('long')
      expect(name.length).toBeLessThanOrEqual(48)
      expect(name.endsWith("'s lobby")).toBe(true)
    })

    it('opens a lobby with you as host on your usual board', async () => {
      const ref = await lobbies.create('chris')
      expect(ref).toEqual({ id: expect.any(String), name: "Christoph's lobby", code: expect.stringMatching(/^[A-Z2-9]{6}$/) })
      const lobby = await lobbies.view(ref.id)
      expect(lobby?.hostUserId).toBe('chris')
      expect(lobby?.people).toMatchObject([{ userId: 'chris', name: 'Christoph', boardId: 'living', ready: false, plays: true }])
      expect(lobby?.activity.map(a => a.kind)).toEqual(['opened'])
      expect(await lobbies.current('chris')).toEqual(ref)
    })

    it('seats you at your default board while it is online and yours to use, else your usual one', async () => {
      const prefer = (userId: string, defaultBoard: string) =>
        db
          .updateTable('user')
          .set({ preferences: sql`${JSON.stringify({ defaultBoard })}::jsonb` })
          .where('id', '=', userId)
          .execute()
      await prefer('chris', 'garage')
      await prefer('lena', 'garage') // Christoph's, not shared with her
      online.delete('garage')
      const offline = await lobbies.create('chris')
      expect((await lobbies.view(offline.id))?.people[0]?.boardId).toBe('living')
      await lobbies.close('chris', offline.id)

      online.add('garage')
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      expect((await lobbies.view(id))?.people.map(p => [p.userId, p.boardId])).toEqual([
        ['chris', 'garage'],
        ['lena', 'lenas'],
      ])
    })

    it('refuses a second lobby, even when two creates race', async () => {
      const results = await Promise.allSettled([lobbies.create('chris'), lobbies.create('chris')])
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
      const failed = results.find(r => r.status === 'rejected')
      expect(failed?.status === 'rejected' ? failed.reason : null).toMatchObject({ statusCode: 409, body: { code: 'in_lobby' } })
      expect(await db.selectFrom('lobbies').select('id').where('closed_at', 'is', null).execute()).toHaveLength(1)
    })

    it("joins by code as people type it, on the joiner's usual board; Manual without boards", async () => {
      const { id, code } = await lobbies.create('chris')
      expect(await lobbies.join('lena', id, `${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`)).toMatchObject({ id })
      await lobbies.join('max', id, code)
      await lobbies.join('max', id, code) // twice is fine
      const lobby = await lobbies.view(id)
      expect(lobby?.people.map(p => [p.name, p.boardName, p.ready])).toEqual([
        ['Christoph', 'Living room', false],
        ['Lena', "Lena's place", false],
        ['Max', null, false],
      ])
      expect(lobby?.activity.map(a => a.kind)).toEqual(['joined', 'joined', 'opened'])
    })

    it("a QR join sits at the host's board while it's online and free; a typed code or link doesn't", async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code, true)
      expect((await lobbies.view(id))?.people.find(p => p.userId === 'lena')).toMatchObject({ boardId: 'living', boardMovedBy: null })
      await lobbies.join('max', id, code)
      expect((await lobbies.view(id))?.people.find(p => p.userId === 'max')?.boardId).toBeNull()
    })

    it("a QR join falls back to the usual board when the host's board is offline, in another game or the host is on Manual", async () => {
      const qrJoin = async (setUp: (lobbyId: string, hostRow: string) => Promise<void>) => {
        const { id, code } = await lobbies.create('chris')
        await setUp(id, (await lobbies.view(id))?.people[0]?.id ?? '')
        await lobbies.join('lena', id, code, true)
        const boardId = (await lobbies.view(id))?.people.find(p => p.userId === 'lena')?.boardId
        await lobbies.close('chris', id)
        return boardId
      }
      online.delete('living')
      expect(await qrJoin(async () => {})).toBe('lenas')
      online.add('living')
      expect(await qrJoin((lobbyId, hostRow) => lobbies.updatePerson('chris', lobbyId, hostRow, { boardId: null }))).toBe('lenas')
      await engine.create('sam', 'living', 'atc', {}, [{ name: 'Sam' }])
      expect(await qrJoin(async () => {})).toBe('lenas')
    })

    it('refuses a wrong code, a joiner who is in another (non-solo) lobby, and a closed lobby', async () => {
      const a = await lobbies.create('chris')
      const b = await lobbies.create('lena')
      await lobbies.join('sam', b.id, b.code) // lena isn't solo in b, so joining a doesn't just close it
      await expect(lobbies.join('max', a.id, a.code === 'ZZZZZZ' ? 'YYYYYY' : 'ZZZZZZ')).rejects.toMatchObject({ statusCode: 404 })
      await expect(lobbies.join('lena', a.id, a.code)).rejects.toMatchObject({ statusCode: 409, body: { code: 'in_lobby', lobbyId: b.id } })
      await lobbies.close('chris', a.id)
      await expect(lobbies.join('max', a.id, a.code)).rejects.toMatchObject({ statusCode: 404 })
      expect(await lobbies.preview(a.code)).toBeNull()
    })

    it('previews a lobby for the join page', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      expect(await lobbies.preview(code.toLowerCase())).toEqual({
        id,
        name: "Christoph's lobby",
        host: { userId: 'chris', name: 'Christoph', guest: false, bot: null, avatar: defaultAvatar },
        peopleCount: 2,
        faces: [
          { userId: 'chris', name: 'Christoph', guest: false, bot: null, avatar: defaultAvatar },
          { userId: 'lena', name: 'Lena', guest: false, bot: null, avatar: defaultAvatar },
        ],
        nextGame: null,
        boardNames: ['Living room', "Lena's place"],
      })
    })

    it('hands the host role to the member who has been there longest when the host leaves', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await lobbies.join('max', id, code)
      await lobbies.leave('chris', id)
      const lobby = await lobbies.view(id)
      expect(lobby?.hostUserId).toBe('lena')
      expect(lobby?.activity.map(a => [a.kind, a.data.name])).toEqual([
        ['host_changed', 'Lena'],
        ['left', 'Christoph'],
        ['joined', 'Max'],
        ['joined', 'Lena'],
        ['opened', 'Christoph'],
      ])
      expect(await lobbies.current('chris')).toBeNull()
      await expect(lobbies.leave('chris', id)).rejects.toMatchObject({ statusCode: 404 })
    })

    it('a member who renames their account shows the new name, and the next game seats it', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { startScore: 101 } } })
      const ws = sock()
      hub.addLobbySocket(id, ws, 'chris')
      await lobbies.renamed('chris', 'Chris')
      expect(lastMsg(ws).lobby).toMatchObject({ name: "Christoph's lobby", people: [{ name: 'Chris' }, { name: 'Lena' }] })
      expect(await lobbies.preview(code)).toMatchObject({ host: { name: 'Chris' } })
      const { sessionId } = await lobbies.start('chris', id, true)
      expect(engine.getSession(sessionId)?.seats.map(s => s.name)).toEqual(['Chris', 'Lena'])
    })

    it('starts a mission the missions API prepared for everyone who plays (host only)', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      const mission = missionModule.defaultConfig
      await expect(lobbies.startGame('lena', id, { gameId: 'mission', config: mission }, true)).rejects.toMatchObject({ statusCode: 403 })
      const { sessionId } = await lobbies.startGame('chris', id, { gameId: 'mission', config: mission }, true)
      const session = engine.getSession(sessionId)
      expect(session?.seats.map(s => s.name)).toEqual(['Christoph', 'Lena'])
      expect(session?.lobbyId).toBe(id)
      await engine.deleteSession(sessionId, 'chris')
    })

    it("shows a member's new avatar in the lobby and on everyone's lobby indicator", async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      const ws = sock()
      hub.addLobbySocket(id, ws, 'chris')
      const me = sock()
      hub.addMeSocket('lena', me, await lobbies.meMessage('lena'), friendsMsg)
      await db
        .updateTable('user')
        .set({ avatar_kind: 'preset', avatar_preset: 'chalk', avatar_background: 'neon' })
        .where('id', '=', 'chris')
        .execute()
      await lobbies.profileChanged('chris')
      const chalkOnNeon = { kind: 'preset', foreground: 'chalk', background: 'neon' }
      expect(lastMsg(ws).lobby.people[0]).toMatchObject({ name: 'Christoph', avatar: chalkOnNeon })
      expect(lastMsg(me).lobby.faces[0]).toMatchObject({ name: 'Christoph', avatar: chalkOnNeon })
      // Back to the default, for the tests after this one
      await db
        .updateTable('user')
        .set({ avatar_kind: 'preset', avatar_preset: 'classic', avatar_background: 'classic' })
        .where('id', '=', 'chris')
        .execute()
    })

    it('closes when the last member leaves', async () => {
      const { id } = await lobbies.create('chris')
      await lobbies.leave('chris', id)
      const row = await db.selectFrom('lobbies').select('closed_at').where('id', '=', id).executeTakeFirstOrThrow()
      expect(row.closed_at).toBeInstanceOf(Date)
      expect(await lobbies.view(id)).toBeNull()
    })

    it('the host closes the lobby: people and feed go, open sockets are told and closed', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      const ws = sock()
      hub.addLobbySocket(id, ws, 'lena')
      await expect(lobbies.close('lena', id)).rejects.toMatchObject({ statusCode: 403 })
      await lobbies.close('chris', id)
      expect(lastMsg(ws)).toEqual({ type: 'lobby_closed', lobbyId: id })
      expect(ws.close).toHaveBeenCalledWith(4404, 'lobby closed')
      expect(await db.selectFrom('lobby_people').selectAll().where('lobby_id', '=', id).execute()).toEqual([])
      expect(await lobbies.current('lena')).toBeNull()
    })

    it('a host whose account is gone hands over on the next change', async () => {
      const { id, code } = await lobbies.create('sam')
      await lobbies.join('lena', id, code)
      await db.deleteFrom('user').where('id', '=', 'sam').execute()
      await lobbies.update('lena', id, { name: 'Ours now' })
      expect(await lobbies.view(id)).toMatchObject({ hostUserId: 'lena', name: 'Ours now' })
      await insertUsers(db, [{ id: 'sam', name: 'Sam' }])
    })
  })

  describe('idle close', () => {
    const later = (minutes: number) => new Date(Date.now() + minutes * 60 * 1000)

    it('closes a lobby with one real user (guests and bots do not count) after 10 minutes, not 9', async () => {
      const { id } = await lobbies.create('chris')
      await lobbies.addGuest('chris', id, { name: 'Guest 1' })
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      await lobbies.addGuest('chris', id, { name: 'Bot', bot: { level: 3 } })
      expect(await lobbies.closeIdleLobbies(later(9))).toEqual([])
      expect(await lobbies.view(id)).not.toBeNull()
      expect(await lobbies.closeIdleLobbies(later(11))).toEqual([id])
      expect(await lobbies.view(id)).toBeNull()
    })

    it('closes a lobby with two accounts after 20 minutes without activity, not 19', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      expect(await lobbies.closeIdleLobbies(later(11))).toEqual([])
      expect(await lobbies.closeIdleLobbies(later(19))).toEqual([])
      expect(await lobbies.view(id)).not.toBeNull()
      expect(await lobbies.closeIdleLobbies(later(21))).toEqual([id])
      expect(await lobbies.view(id)).toBeNull()
    })

    it('a change that leaves no feed line (a rename) restarts the clock', async () => {
      const { id } = await lobbies.create('chris')
      const old = new Date(Date.now() - 60 * 60 * 1000)
      await sql`UPDATE lobby_activity SET at = ${old}`.execute(db)
      await sql`UPDATE lobbies SET created_at = ${old} WHERE id = ${id}`.execute(db)
      await lobbies.update('chris', id, { name: 'Still here' })
      expect(await lobbies.closeIdleLobbies(later(5))).toEqual([])
      expect(await lobbies.closeIdleLobbies(later(11))).toEqual([id])
    })

    it('a member with the lobby open is waiting in it: not idle until the socket closes', async () => {
      const { id } = await lobbies.create('chris')
      const online = new Set(['chris'])
      vi.spyOn(hub, 'online').mockReturnValue(online)
      expect(await lobbies.closeIdleLobbies(later(60))).toEqual([])
      online.clear()
      await lobbies.refreshPresence(id)
      expect(await lobbies.closeIdleLobbies(later(5))).toEqual([])
      expect(await lobbies.closeIdleLobbies(later(11))).toEqual([id])
    })

    it('tells each member on /ws/me how long it waited, and not the lobby sockets', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      const idle = vi.spyOn(hub, 'sendIdleClosed')
      await lobbies.closeIdleLobbies(later(21))
      expect(idle.mock.calls.sort()).toEqual([
        ['chris', 20],
        ['lena', 20],
      ])
    })

    it('a lobby closed by its host is no idle close', async () => {
      const { id } = await lobbies.create('chris')
      const idle = vi.spyOn(hub, 'sendIdleClosed')
      await lobbies.close('chris', id)
      expect(idle).not.toHaveBeenCalled()
    })

    describe('a running game', () => {
      let lobbyId: string
      let sessionId: string
      beforeEach(async () => {
        lobbyId = (await lobbies.create('max')).id
        await lobbies.update('max', lobbyId, { nextGame: { gameId: 'x01', config: { startScore: 101 } } })
        sessionId = (await lobbies.start('max', lobbyId, false)).sessionId
      })

      it('stays open while it had an event within the limit, wherever the lobby page is', async () => {
        vi.spyOn(hub, 'online').mockReturnValue(new Set())
        expect(await lobbies.closeIdleLobbies(later(9))).toEqual([])
        expect(engine.getLobbySession(lobbyId)).toBeDefined()
        await sql`INSERT INTO game_sessions (id, game_id, config, status) VALUES (${sessionId}, 'x01', '{}', 'active')`.execute(db)
        await sql`INSERT INTO game_session_events (session_id, seq, source, kind, data, created_at)
          VALUES (${sessionId}, 9999, 'user', 'dart', '{}', ${later(8)})`.execute(db)
        expect(await lobbies.closeIdleLobbies(later(17))).toEqual([])
      })

      it('is aborted and its lobby closed once nothing happened for the limit', async () => {
        vi.spyOn(hub, 'online').mockReturnValue(new Set(['max']))
        expect(await lobbies.closeIdleLobbies(later(11))).toEqual([lobbyId])
        expect(engine.getLobbySession(lobbyId)).toBeUndefined()
        expect(await lobbies.view(lobbyId)).toBeNull()
      })

      it('uses the 20 minutes of a lobby with several users', async () => {
        await db
          .insertInto('lobby_people')
          .values({
            id: 'lena-row',
            lobby_id: lobbyId,
            user_id: 'lena',
            added_by_user_id: 'lena',
            name: 'Lena',
            board_id: null,
            position: 1,
          })
          .execute()
        expect(await lobbies.closeIdleLobbies(later(15))).toEqual([])
        expect(await lobbies.closeIdleLobbies(later(21))).toEqual([lobbyId])
      })
    })

    it('re-checks inside the queue: a lobby someone joined meanwhile stays open', async () => {
      const { id } = await lobbies.create('chris')
      // Hold the lobby's queue so the sweep's query runs while the lobby is still solo, then
      // someone joins (a row written straight away) before its close gets its turn
      let release!: () => void
      const gate = new Promise<void>(resolve => (release = resolve))
      const held = (lobbies as any).enqueue(id, () => gate) as Promise<void>
      const sweep = lobbies.closeIdleLobbies(later(11))
      await db
        .insertInto('lobby_people')
        .values({ id: 'lena-row', lobby_id: id, user_id: 'lena', added_by_user_id: 'lena', name: 'Lena', board_id: null, position: 1 })
        .execute()
      release()
      await held
      expect(await sweep).toEqual([])
      const row = await db.selectFrom('lobbies').select('closed_at').where('id', '=', id).executeTakeFirstOrThrow()
      expect(row.closed_at).toBeNull()
    })
  })

  describe('joining as a friend', () => {
    it('new lobbies are private; a friend of the host joins one open to friends without a code', async () => {
      await befriend('chris', 'lena')
      const { id } = await lobbies.create('chris')
      expect((await lobbies.view(id))?.access).toBe('invite')
      await expect(lobbies.join('lena', id)).rejects.toMatchObject({ statusCode: 403 })
      await lobbies.update('chris', id, { access: 'friends' })
      expect(await lobbies.join('lena', id)).toMatchObject({ id })
      expect((await lobbies.view(id))?.people.map(p => p.name)).toEqual(['Christoph', 'Lena'])
    })

    it('anyone else needs the code (403); a wrong code is still 404', async () => {
      const { id, code } = await lobbies.create('chris')
      await expect(lobbies.join('max', id)).rejects.toMatchObject({ statusCode: 403 })
      await expect(lobbies.join('max', id, 'ZZZZZZ' === code ? 'YYYYYY' : 'ZZZZZZ')).rejects.toMatchObject({ statusCode: 404 })
      await lobbies.join('max', id, code)
    })

    it("a removed friend, or a lobby switched to Invite only, can't be joined without a code", async () => {
      await befriend('chris', 'lena')
      await befriend('chris', 'max')
      const { id, code } = await lobbies.create('chris')
      await lobbies.update('chris', id, { access: 'invite' })
      await expect(lobbies.join('lena', id)).rejects.toMatchObject({ statusCode: 403 })
      await lobbies.join('lena', id, code) // the code works under both
      await lobbies.update('chris', id, { access: 'friends' })
      await db.deleteFrom('friendships').where('id', '=', 'chris-max').execute()
      await expect(lobbies.join('max', id)).rejects.toMatchObject({ statusCode: 403 })
      await lobbies.close('chris', id)
      await expect(lobbies.join('lena', id)).rejects.toMatchObject({ statusCode: 404 })
    })

    it('only the host changes who can join; members see it', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await expect(lobbies.update('lena', id, { access: 'invite' })).rejects.toMatchObject({ statusCode: 403 })
      const ws = sock()
      hub.addLobbySocket(id, ws, 'lena')
      await lobbies.update('chris', id, { access: 'invite' })
      expect(lastMsg(ws).lobby.access).toBe('invite')
    })
  })

  describe('joining another lobby closes your solo one', () => {
    it('closes your lobby (with your guest) when you join another by code', async () => {
      const admin = await lobbies.create('chris')
      const luke = await lobbies.create('lena')
      await lobbies.addGuest('lena', luke.id, { name: 'Guest 1' })
      const me = sock()
      hub.addMeSocket('lena', me, await lobbies.meMessage('lena'), friendsMsg)

      await expect(lobbies.join('lena', admin.id, admin.code)).resolves.toMatchObject({ id: admin.id })

      expect(await lobbies.view(admin.id)).toMatchObject({ people: [{ name: 'Christoph' }, { name: 'Lena' }] })
      const row = await db.selectFrom('lobbies').select('closed_at').where('id', '=', luke.id).executeTakeFirstOrThrow()
      expect(row.closed_at).toBeInstanceOf(Date)
      expect(await lobbies.view(luke.id)).toBeNull()
      expect(await db.selectFrom('lobby_people').selectAll().where('lobby_id', '=', luke.id).execute()).toEqual([])
      expect(lastMsg(me).lobby).toMatchObject({ id: admin.id })
    })

    it('closes your lobby when you join another by accepting an invite', async () => {
      const admin = await lobbies.create('chris')
      const luke = await lobbies.create('lena')
      const { id: inviteId } = await lobbies.invite('chris', admin.id, 'lena')

      await expect(lobbies.acceptInvite('lena', inviteId)).resolves.toMatchObject({ id: admin.id })

      expect(await lobbies.view(admin.id)).toMatchObject({ people: [{ name: 'Christoph' }, { name: 'Lena' }] })
      const row = await db.selectFrom('lobbies').select('closed_at').where('id', '=', luke.id).executeTakeFirstOrThrow()
      expect(row.closed_at).toBeInstanceOf(Date)
    })

    it('leaves your lobby open when someone else is still in it', async () => {
      const admin = await lobbies.create('chris')
      const luke = await lobbies.create('lena')
      await lobbies.join('max', luke.id, luke.code)

      await expect(lobbies.join('lena', admin.id, admin.code)).rejects.toMatchObject({
        statusCode: 409,
        body: { code: 'in_lobby', lobbyId: luke.id },
      })

      expect(await lobbies.view(luke.id)).toMatchObject({ people: [{ name: 'Lena' }, { name: 'Max' }] })
      expect(await lobbies.view(admin.id)).toMatchObject({ people: [{ name: 'Christoph' }] })
    })

    it('refuses joining while your game is running, before closing anything', async () => {
      const admin = await lobbies.create('chris')
      const luke = await lobbies.create('lena')
      await lobbies.update('lena', luke.id, { nextGame: { gameId: 'x01', config: {} } })
      const { sessionId } = await lobbies.start('lena', luke.id, true)

      await expect(lobbies.join('lena', admin.id, admin.code)).rejects.toMatchObject({
        statusCode: 409,
        body: { code: 'active_session', error: 'You already have a game running', sessionId },
      })

      expect(await lobbies.view(luke.id)).not.toBeNull()
      expect(engine.getLobbySession(luke.id)?.id).toBe(sessionId)
      expect(await lobbies.view(admin.id)).toMatchObject({ people: [{ name: 'Christoph' }] })
    })

    it("two solo users joining each other's lobby at the same instant never strand a membership in a closed lobby", async () => {
      const l = await lobbies.create('lena')
      const t = await lobbies.create('max')

      await Promise.allSettled([lobbies.join('lena', t.id, t.code), lobbies.join('max', l.id, l.code)])

      // Whatever the race resolved to, nobody's lobby_people row points at a closed lobby
      // (the bug this guards against: such a row is permanent, since getOpenLobbyIdOfUser
      // ignores closed_at and nothing else ever cleans it up).
      const rows = await db
        .selectFrom('lobby_people as p')
        .innerJoin('lobbies as lb', 'lb.id', 'p.lobby_id')
        .select(['p.user_id', 'lb.closed_at'])
        .where('p.user_id', 'in', ['lena', 'max'])
        .execute()
      for (const row of rows) expect(row.closed_at).toBeNull()

      // And either way, both can still get back into a lobby afterwards
      for (const userId of ['lena', 'max']) {
        if ((await lobbies.current(userId)) === null) await expect(lobbies.create(userId)).resolves.toBeDefined()
      }
    })

    it('never closes a lobby out from under whoever is actually alone in it now', async () => {
      // closeOwnSoloLobbyFirst reads the joiner's own lobby, then enqueues the close on
      // it — a plain read, outside that lobby's queue. If the joiner stops being a member
      // of it before the enqueued close runs (removed, or left some other way), the lobby
      // can still be solo by then, just with someone else alone in it: closing must check
      // for both, not just "solo", or it would close the wrong person's lobby out from
      // under them. That specific gap can't be reproduced by racing real calls (the
      // read that discovers the stale "own" lobby id happens before the removal we'd use
      // to make it stale), so this calls the two private steps directly with the exact
      // state the gap leaves behind: `other.id` is solo (down to just Christoph) by the
      // time the close runs, but 'lena' — who it would run for — isn't in it any more.
      const other = await lobbies.create('chris')
      await lobbies.join('lena', other.id, other.code)
      const lenaPerson = (await lobbies.view(other.id))?.people.find(p => p.name === 'Lena')
      await lobbies.removePerson('chris', other.id, lenaPerson?.id ?? '')
      expect(await lobbies.view(other.id)).toMatchObject({ people: [{ name: 'Christoph' }] }) // solo now, just not lena's

      await expect(lobbies['closeIfSoloAndIdle'](other.id, 'lena')).resolves.toBe(false)

      expect(await lobbies.view(other.id)).toMatchObject({ people: [{ name: 'Christoph' }] })
      const row = await db.selectFrom('lobbies').select('closed_at').where('id', '=', other.id).executeTakeFirstOrThrow()
      expect(row.closed_at).toBeNull()
    })
  })

  describe('settings', () => {
    it('the host renames, sets the throw order and next game, and regenerates the code', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.update('chris', id, {
        name: ' Friday darts ',
        throwOrder: 'random',
        nextGame: { gameId: 'x01', config: { startScore: 301 } },
        regenerateCode: true,
      })
      const lobby = await lobbies.view(id)
      expect(lobby).toMatchObject({ name: 'Friday darts', throwOrder: 'random', nextGame: { gameId: 'x01', config: { startScore: 301 } } })
      expect(lobby?.code).not.toBe(code)
      expect(await lobbies.preview(code)).toBeNull()
      expect(await lobbies.preview(lobby?.code ?? '')).toMatchObject({ id })
    })

    it('refuses members, an empty name and unknown games', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await expect(lobbies.update('lena', id, { throwOrder: 'random' })).rejects.toMatchObject({ statusCode: 403 })
      await expect(lobbies.update('chris', id, { name: '  ' })).rejects.toMatchObject({ statusCode: 400 })
      await expect(lobbies.update('chris', id, { nextGame: { gameId: 'nope', config: {} } })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('bull off: turning it on in the game settings turns the throw order to bulloff', async () => {
      const { id } = await lobbies.create('chris')
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { startScore: 501, bullOff: 'pdc' } } })
      expect(await lobbies.view(id)).toMatchObject({ throwOrder: 'bulloff', nextGame: { config: { bullOff: 'pdc' } } })
    })

    it('bull off: turning it off in the game settings while the throw order is bulloff reverts to the lobby order', async () => {
      const { id } = await lobbies.create('chris')
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { bullOff: 'wdc' } } })
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { bullOff: 'off' } } })
      expect(await lobbies.view(id)).toMatchObject({ throwOrder: 'lobby', nextGame: { config: { bullOff: 'off' } } })
    })

    it('bull off: picking the lobby or random throw order turns it off in the game settings', async () => {
      const { id } = await lobbies.create('chris')
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { bullOff: 'pdc' } } })
      await lobbies.update('chris', id, { throwOrder: 'random' })
      expect(await lobbies.view(id)).toMatchObject({ throwOrder: 'random', nextGame: { config: { bullOff: 'off' } } })
    })

    it('bull off: picking the bulloff throw order turns it on (wdc) when the game settings have it off', async () => {
      const { id } = await lobbies.create('chris')
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      await lobbies.update('chris', id, { throwOrder: 'bulloff' })
      expect(await lobbies.view(id)).toMatchObject({ throwOrder: 'bulloff', nextGame: { config: { bullOff: 'wdc' } } })
    })

    it('bull off: a game without one refuses the bulloff throw order', async () => {
      const { id } = await lobbies.create('chris')
      await lobbies.update('chris', id, { nextGame: { gameId: 'atc', config: {} } })
      await expect(lobbies.update('chris', id, { throwOrder: 'bulloff' })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('bull off: an explicit throw order in the same patch wins over a conflicting bull off setting (turning it on)', async () => {
      const { id } = await lobbies.create('chris')
      await lobbies.update('chris', id, { throwOrder: 'bulloff', nextGame: { gameId: 'x01', config: { bullOff: 'off' } } })
      expect(await lobbies.view(id)).toMatchObject({ throwOrder: 'bulloff', nextGame: { config: { bullOff: 'wdc' } } })
    })

    it('bull off: an explicit throw order in the same patch wins over a conflicting bull off setting (turning it off)', async () => {
      const { id } = await lobbies.create('chris')
      await lobbies.update('chris', id, { throwOrder: 'lobby', nextGame: { gameId: 'x01', config: { bullOff: 'pdc' } } })
      expect(await lobbies.view(id)).toMatchObject({ throwOrder: 'lobby', nextGame: { config: { bullOff: 'off' } } })
    })

    it('bull off: switching the next game to one without a bull off reverts the throw order to lobby', async () => {
      const { id } = await lobbies.create('chris')
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { bullOff: 'wdc' } } })
      expect((await lobbies.view(id))?.throwOrder).toBe('bulloff')
      await lobbies.update('chris', id, { nextGame: { gameId: 'atc', config: {} } })
      expect(await lobbies.view(id)).toMatchObject({ throwOrder: 'lobby', nextGame: { gameId: 'atc' } })
    })
  })

  describe('teams', () => {
    let id: string
    let code: string
    const teamsX01 = { gameId: 'x01', config: { format: 'teams' } }
    const teamsOf = async () => Object.fromEntries((await lobbies.view(id))?.people.map(p => [p.name, p.team]) ?? [])
    const personId = async (name: string) => {
      const p = (await lobbies.view(id))?.people.find(x => x.name === name)
      if (!p) throw new Error(`${name} is not in the lobby`)
      return p.id
    }

    beforeEach(async () => {
      ;({ id, code } = await lobbies.create('chris'))
      await lobbies.join('lena', id, code)
      await lobbies.join('max', id, code)
    })

    it('a team game splits the people who play 50/50 in lobby order; singles assigns nobody', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { format: 'singles' } } })
      expect(await teamsOf()).toEqual({ Christoph: null, Lena: null, Max: null })
      const ws = sock()
      hub.addLobbySocket(id, ws, 'lena')
      await lobbies.update('chris', id, { nextGame: teamsX01 })
      expect(await teamsOf()).toEqual({ Christoph: 'A', Lena: 'B', Max: 'A' })
      // The push already carries them
      expect(lastMsg(ws).lobby.people.map((p: { team: string }) => p.team)).toEqual(['A', 'B', 'A'])
    })

    it("newcomers go to the smaller team; someone sitting out keeps their team and isn't counted", async () => {
      await lobbies.update('chris', id, { nextGame: teamsX01 })
      await lobbies.addGuest('chris', id, { name: 'Pia' })
      expect((await teamsOf()).Pia).toBe('B')
      await lobbies.updatePerson('chris', id, await personId('Max'), { plays: false })
      // A: Christoph; B: Lena, Pia (Max sits out, still A)
      await lobbies.join('sam', id, code)
      expect(await teamsOf()).toEqual({ Christoph: 'A', Lena: 'B', Max: 'A', Pia: 'B', Sam: 'A' })
      // Max back in: A 2, B 2 counts a tie, but he keeps his team
      await lobbies.updatePerson('max', id, await personId('Max'), { plays: true })
      expect((await teamsOf()).Max).toBe('A')
    })

    it('someone back in from sitting out without a team gets the smaller one', async () => {
      await lobbies.updatePerson('chris', id, await personId('Max'), { plays: false })
      await lobbies.update('chris', id, { nextGame: teamsX01 })
      expect(await teamsOf()).toEqual({ Christoph: 'A', Lena: 'B', Max: null })
      await lobbies.addGuest('lena', id, { name: 'Pia' })
      await lobbies.updatePerson('max', id, await personId('Max'), { plays: true })
      expect(await teamsOf()).toEqual({ Christoph: 'A', Lena: 'B', Max: 'B', Pia: 'A' })
    })

    it('the host gives a handicap in X01 singles; the game plays it per seat', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { startScore: 501 } } })
      const lena = await personId('Lena')
      await expect(lobbies.updatePerson('lena', id, lena, { handicap: { startScore: 301 } })).rejects.toMatchObject({ statusCode: 403 })
      await lobbies.updatePerson('chris', id, lena, { handicap: { startScore: 301, inMode: 'double' } })
      expect((await lobbies.view(id))?.people.map(p => p.handicap)).toEqual([null, { startScore: 301, inMode: 'double' }, null])
      const { sessionId } = await lobbies.start('chris', id, true)
      expect(engine.getSnapshot(sessionId)?.game).toMatchObject({
        scores: [501, 301, 501],
        config: { handicaps: [null, { startScore: 301, inMode: 'double' }, null] },
      })
    })

    it('a handicap: cleared by null or {}, refused outside X01 singles, off without the flag', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      const lena = await personId('Lena')
      await lobbies.updatePerson('chris', id, lena, { handicap: { outMode: 'straight' } })
      await lobbies.updatePerson('chris', id, lena, { handicap: {} })
      expect((await lobbies.view(id))?.people[1].handicap).toBeNull()
      await lobbies.update('chris', id, { nextGame: teamsX01 })
      await expect(lobbies.updatePerson('chris', id, lena, { handicap: { startScore: 301 } })).rejects.toMatchObject({ statusCode: 400 })
      await lobbies.updatePerson('chris', id, lena, { handicap: null })
      const off = new LobbyService({ db, engine, hub, isBoardOnline: () => true, handicapsAvailable: () => Promise.resolve(false) })
      await off.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      await expect(off.updatePerson('chris', id, lena, { handicap: { startScore: 301 } })).rejects.toMatchObject({ statusCode: 403 })
    })

    it("the host moves people between teams and shuffles; members can't", async () => {
      await lobbies.update('chris', id, { nextGame: teamsX01 })
      await lobbies.updatePerson('chris', id, await personId('Max'), { team: 'B' })
      expect(await teamsOf()).toEqual({ Christoph: 'A', Lena: 'B', Max: 'B' })
      await expect(lobbies.updatePerson('lena', id, await personId('Lena'), { team: 'A' })).rejects.toMatchObject({ statusCode: 403 })
      await expect(lobbies.shuffleTeams('lena', id)).rejects.toMatchObject({ statusCode: 403 })
      await lobbies.addGuest('chris', id, { name: 'Pia' })
      await lobbies.addGuest('chris', id, { name: 'Quinn' })
      await lobbies.updatePerson('chris', id, await personId('Max'), { plays: false })
      for (let i = 0; i < 5; i++) {
        await lobbies.shuffleTeams('chris', id)
        const people = (await lobbies.view(id))?.people ?? []
        const playing = people.filter(p => p.plays)
        expect(playing.filter(p => p.team === 'A')).toHaveLength(2)
        expect(playing.filter(p => p.team === 'B')).toHaveLength(2)
        expect(people.find(p => p.name === 'Max')?.team).toBe('B')
      }
    })

    it('a shuffle needs a team game', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      await expect(lobbies.shuffleTeams('chris', id)).rejects.toMatchObject({ statusCode: 400 })
    })

    it('switching to singles or to a game without teams keeps the teams (ignored)', async () => {
      await lobbies.update('chris', id, { nextGame: teamsX01 })
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { format: 'singles' } } })
      expect(await teamsOf()).toEqual({ Christoph: 'A', Lena: 'B', Max: 'A' })
      await lobbies.update('chris', id, { nextGame: { gameId: 'atc', config: { format: 'teams' } } })
      await lobbies.addGuest('chris', id, { name: 'Pia' })
      expect(await teamsOf()).toEqual({ Christoph: 'A', Lena: 'B', Max: 'A', Pia: null })
    })

    it('starts a team game: seats alternate between the teams, the config carries them', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { format: 'teams', startScore: 101 } } })
      await lobbies.updatePerson('chris', id, await personId('Lena'), { team: 'A' })
      await lobbies.updatePerson('chris', id, await personId('Christoph'), { team: 'B' })
      // A: Lena, Max; B: Christoph
      const { sessionId } = await lobbies.start('chris', id, true)
      expect(engine.getSession(sessionId)?.seats.map(s => s.name)).toEqual(['Lena', 'Christoph', 'Max'])
      expect(engineStore.insertSession).toHaveBeenCalledWith(
        expect.objectContaining({ config: expect.objectContaining({ format: 'teams', teams: [0, 1, 0] }) }),
      )
    })

    it('refuses to start with an empty team', async () => {
      await lobbies.update('chris', id, { nextGame: teamsX01 })
      await lobbies.updatePerson('chris', id, await personId('Lena'), { team: 'A' })
      await expect(lobbies.start('chris', id, true)).rejects.toMatchObject({ statusCode: 400, body: { error: 'Both teams need a player' } })
    })

    it('a team win names every winner in the lobby history', async () => {
      await lobbies.update('chris', id, { nextGame: teamsX01 })
      // A: Christoph, Max; B: Lena
      const { sessionId } = await lobbies.start('chris', id, true)
      await engine.onUserAction(sessionId, 'lena', { type: 'forfeit' })
      await lobbies.whenIdle(id)
      expect((await lobbies.view(id))?.activity[0]).toMatchObject({
        kind: 'game_played',
        data: { sessionId, gameId: 'x01', winnerName: 'Christoph & Max' },
      })
    })

    it('after a game everyone is back in: whoever sat out without a team gets one', async () => {
      await lobbies.updatePerson('chris', id, await personId('Max'), { plays: false })
      await lobbies.update('chris', id, { nextGame: teamsX01 })
      const { sessionId } = await lobbies.start('chris', id, true)
      await engine.deleteSession(sessionId, 'chris')
      await lobbies.whenIdle(id)
      expect(await teamsOf()).toEqual({ Christoph: 'A', Lena: 'B', Max: 'A' })
    })
  })

  describe('pushes', () => {
    it('pushes every change to the lobby sockets, with presence', async () => {
      const { id, code } = await lobbies.create('chris')
      const ws = sock()
      hub.addLobbySocket(id, ws, 'chris')
      await lobbies.refreshPresence(id)
      expect(lastMsg(ws).lobby.people[0].presence).toBe('online')
      await lobbies.join('lena', id, code)
      expect(lastMsg(ws).lobby.people.map((p: { presence: string }) => p.presence)).toEqual(['online', 'away'])
    })

    it('pushes /ws/me to members, only when it changed', async () => {
      const me = sock()
      hub.addMeSocket('lena', me, await lobbies.meMessage('lena'), friendsMsg)
      expect(lastMsg(me)).toEqual({
        type: 'me',
        invites: [],
        teamInvites: [],
        guestClaims: [],
        tournamentRequests: [],
        lobby: null,
        game: null,
      })
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      expect(lastMsg(me).lobby).toMatchObject({ id, name: "Christoph's lobby", peopleCount: 2, sessionId: null, youThrowNext: false })
      const sent = me.send.mock.calls.length
      await lobbies.pushMe('lena')
      expect(me.send.mock.calls.length).toBe(sent)
      await lobbies.leave('lena', id)
      expect(lastMsg(me).lobby).toBeNull()
    })

    it('tells the sockets who may open a lobby', async () => {
      const { id } = await lobbies.create('chris')
      expect(await lobbies.lobbyAccess(id, 'chris')).toBe('ok')
      expect(await lobbies.lobbyAccess(id, 'lena')).toBe('forbidden')
      expect(await lobbies.lobbyAccess('nope', 'chris')).toBe('not_found')
      expect(await lobbies.isMember(id, 'chris')).toBe(true)
      expect(await lobbies.isMember(id, 'lena')).toBe(false)
    })
  })

  describe('people', () => {
    let id: string
    const person = async (name: string) => {
      const p = (await lobbies.view(id))?.people.find(x => x.name === name)
      if (!p) throw new Error(`${name} is not in the lobby`)
      return p
    }

    beforeEach(async () => {
      const lobby = await lobbies.create('chris')
      id = lobby.id
      await lobbies.join('lena', id, lobby.code)
      await lobbies.join('max', id, lobby.code)
    })

    it("adds a guest at the adder's board; the guest's ready follows the adder's", async () => {
      const { id: guestId } = await lobbies.addGuest('lena', id, { name: '  Guest 1 ' })
      // Lena isn't ready yet, so neither is her new guest
      expect(await person('Guest 1')).toMatchObject({
        id: guestId,
        userId: null,
        addedByUserId: 'lena',
        boardId: 'lenas',
        ready: false,
        plays: true,
      })
      expect((await lobbies.view(id))?.activity[0]).toMatchObject({ kind: 'guest_added', actorUserId: 'lena', data: { name: 'Guest 1' } })
      await lobbies.updatePerson('lena', id, (await person('Lena')).id, { ready: true })
      expect(await person('Guest 1')).toMatchObject({ ready: true })
    })

    it("puts a guest on Manual or on one of the adder's own boards only", async () => {
      await lobbies.addGuest('chris', id, { name: 'Pia', boardId: null })
      await lobbies.addGuest('chris', id, { name: 'Tom', boardId: 'garage' })
      expect(await person('Pia')).toMatchObject({ boardId: null })
      expect(await person('Tom')).toMatchObject({ boardId: 'garage', boardMovedBy: null })
      await expect(lobbies.addGuest('chris', id, { name: 'Ann', boardId: 'lenas' })).rejects.toMatchObject({ statusCode: 403 })
      await expect(lobbies.addGuest('chris', id, { name: ' ' })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('adds a bot: no board, always ready, a given level, normal speed unless given', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      const { id: botId } = await lobbies.addGuest('chris', id, { name: 'Bot Lvl 4', bot: { level: 4 } })
      expect(await person('Bot Lvl 4')).toMatchObject({
        id: botId,
        userId: null,
        boardId: null,
        ready: true,
        bot: { level: 4, speed: 'normal' },
      })
      await lobbies.addGuest('chris', id, { name: 'Quick', bot: { level: 9, speed: 'fast' } })
      expect(await person('Quick')).toMatchObject({ bot: { level: 9, speed: 'fast' } })
    })

    it("edits a bot's level and speed: the host or whoever added it, renaming a bot still named by its level", async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      await lobbies.addGuest('lena', id, { name: 'Bot Level 5', bot: { level: 5 } })
      await lobbies.addGuest('chris', id, { name: 'Bot Level 12', bot: { level: 12 } })
      const lenasBot = (await person('Bot Level 5')).id
      await lobbies.updatePerson('lena', id, lenasBot, { bot: { level: 12, speed: 'slow' } })
      expect(await person('Bot Level 12 (2)')).toMatchObject({ id: lenasBot, bot: { level: 12, speed: 'slow' } })
      // The host may too; a speed alone keeps the name
      await lobbies.updatePerson('chris', id, lenasBot, { bot: { level: 12, speed: 'fast' } })
      expect(await person('Bot Level 12 (2)')).toMatchObject({ bot: { level: 12, speed: 'fast' } })
      // Max neither hosts nor added it; a person who isn't a bot has no level
      await expect(lobbies.updatePerson('max', id, lenasBot, { bot: { level: 3, speed: 'fast' } })).rejects.toMatchObject({
        statusCode: 403,
      })
      await expect(lobbies.updatePerson('chris', id, (await person('Max')).id, { bot: { level: 3, speed: 'fast' } })).rejects.toMatchObject(
        {
          statusCode: 400,
        },
      )
    })

    it('keeps the name someone gave a bot when its level changes', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      await lobbies.addGuest('chris', id, { name: 'Robo', bot: { level: 5 } })
      await lobbies.updatePerson('chris', id, (await person('Robo')).id, { bot: { level: 18, speed: 'normal' } })
      expect(await person('Robo')).toMatchObject({ bot: { level: 18, speed: 'normal' } })
    })

    it('numbers bots that share a level', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      await lobbies.addGuest('chris', id, { name: 'Bot Lvl 5', bot: { level: 5 } })
      await lobbies.addGuest('chris', id, { name: 'Bot Lvl 5', bot: { level: 5 } })
      await lobbies.addGuest('chris', id, { name: 'Bot Lvl 5', bot: { level: 5 } })
      expect(await person('Bot Lvl 5')).toMatchObject({ bot: { level: 5 } })
      expect(await person('Bot Lvl 5 (2)')).toMatchObject({ bot: { level: 5 } })
      expect(await person('Bot Lvl 5 (3)')).toMatchObject({ bot: { level: 5 } })
    })

    it('ignores a boardId passed alongside bot: a bot never has a board', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      await lobbies.addGuest('chris', id, { name: 'Bot Lvl 1', boardId: 'living', bot: { level: 1 } })
      expect(await person('Bot Lvl 1')).toMatchObject({ boardId: null })
    })

    it('rejects a bot in a game without botTarget (Dungeons & Darts)', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'dungeon', config: {} } })
      await expect(lobbies.addGuest('chris', id, { name: 'Bot Lvl 5', bot: { level: 5 } })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('rejects a bot when no game is picked yet', async () => {
      await expect(lobbies.addGuest('chris', id, { name: 'Bot Lvl 5', bot: { level: 5 } })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('kicks the bots when switching to a game without bot support', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      await lobbies.addGuest('chris', id, { name: 'Bot Lvl 5', bot: { level: 5 } })
      await lobbies.update('chris', id, { nextGame: { gameId: 'dungeon', config: {} } })
      expect((await lobbies.view(id))?.nextGame).toMatchObject({ gameId: 'dungeon' })
      expect((await lobbies.view(id))?.people.some(p => p.bot !== null)).toBe(false)
    })

    it('still allows switching between X01 configs (or to no game) while a bot is seated', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      await lobbies.addGuest('chris', id, { name: 'Bot Lvl 5', bot: { level: 5 } })
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { startScore: 301 } } })
      expect((await lobbies.view(id))?.nextGame).toMatchObject({ gameId: 'x01', config: { startScore: 301 } })
      await lobbies.update('chris', id, { nextGame: null })
      expect((await lobbies.view(id))?.nextGame).toBeNull()
    })

    it('rejects moving a board onto a bot: a bot never has a board, even moved in later', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      const { id: botId } = await lobbies.addGuest('chris', id, { name: 'Bot Lvl 5', bot: { level: 5 } })
      await expect(lobbies.updatePerson('chris', id, botId, { boardId: 'garage' })).rejects.toMatchObject({ statusCode: 403 })
      expect(await person('Bot Lvl 5')).toMatchObject({ boardId: null })
    })

    it('anyone gives a person on Manual one of their own boards, marked as moved', async () => {
      await lobbies.updatePerson('chris', id, (await person('Max')).id, { boardId: 'garage' })
      expect(await person('Max')).toMatchObject({ boardId: 'garage', boardName: 'Garage', boardMovedBy: 'chris' })
      expect((await lobbies.view(id))?.activity[0]).toMatchObject({
        kind: 'board_moved',
        actorUserId: 'chris',
        data: { name: 'Max', fromBoardName: null, toBoardName: 'Garage' },
      })
    })

    it("after that only the person, or the board's owner taking it back", async () => {
      const max = await person('Max')
      await lobbies.updatePerson('chris', id, max.id, { boardId: 'garage' })
      await expect(lobbies.updatePerson('lena', id, max.id, { boardId: 'lenas' })).rejects.toMatchObject({ statusCode: 403 })
      await expect(lobbies.updatePerson('lena', id, max.id, { boardId: null })).rejects.toMatchObject({ statusCode: 403 })
      await lobbies.updatePerson('chris', id, max.id, { boardId: null })
      expect(await person('Max')).toMatchObject({ boardId: null, boardMovedBy: null })
      // On Manual again: anyone may give theirs
      await lobbies.updatePerson('lena', id, max.id, { boardId: 'lenas' })
      expect(await person('Max')).toMatchObject({ boardId: 'lenas', boardMovedBy: 'lena' })
      await lobbies.updatePerson('max', id, max.id, { boardId: null })
      expect(await person('Max')).toMatchObject({ boardId: null })
    })

    it('the host puts anyone on one of their own boards, even someone who picked their own', async () => {
      await lobbies.updatePerson('chris', id, (await person('Lena')).id, { boardId: 'living' })
      expect(await person('Lena')).toMatchObject({ boardId: 'living', boardMovedBy: 'chris' })
      // Not someone else's board, though
      await expect(lobbies.updatePerson('chris', id, (await person('Max')).id, { boardId: 'lenas' })).rejects.toMatchObject({
        statusCode: 403,
      })
    })

    it('you pick a board the lobby shares for yourself, not one nobody sits at', async () => {
      await lobbies.updatePerson('max', id, (await person('Max')).id, { boardId: 'living' })
      expect(await person('Max')).toMatchObject({ boardId: 'living', boardMovedBy: null })
      await lobbies.updatePerson('lena', id, (await person('Lena')).id, { boardId: 'living' })
      expect(await person('Lena')).toMatchObject({ boardId: 'living' })
      // Chris's garage is his, but nobody plays there
      await expect(lobbies.updatePerson('max', id, (await person('Max')).id, { boardId: 'garage' })).rejects.toMatchObject({
        statusCode: 403,
      })
    })

    it('a friend Chris shared his garage with gives it out, until he unshares it', async () => {
      // The only test here that needs a flag on: a provider for the rest of the file changes nothing else
      await setupFlags(new Set(['boards.sharing.enabled']))
      const lena = async () => (await person('Lena')).id
      await expect(lobbies.updatePerson('lena', id, await lena(), { boardId: 'garage' })).rejects.toMatchObject({ statusCode: 403 })
      await befriend('chris', 'lena')
      await db.insertInto('board_shares').values({ board_id: 'garage', user_id: 'lena' }).execute()
      await lobbies.updatePerson('lena', id, await lena(), { boardId: 'garage' })
      expect(await person('Lena')).toMatchObject({ boardId: 'garage' })
      await db.deleteFrom('board_shares').execute()
      await lobbies.updatePerson('lena', id, await lena(), { boardId: null })
      await expect(lobbies.updatePerson('lena', id, (await person('Max')).id, { boardId: 'garage' })).rejects.toMatchObject({
        statusCode: 403,
      })
    })

    it('refuses a board that is in another game', async () => {
      await engine.create('chris', 'garage', 'atc', {}, [{ name: 'Christoph' }])
      await expect(lobbies.updatePerson('chris', id, (await person('Max')).id, { boardId: 'garage' })).rejects.toMatchObject({
        statusCode: 409,
        body: { code: 'board_busy' },
      })
    })

    it('ready: only the person, not even the host; plays: the person or the host', async () => {
      const lena = await person('Lena')
      await expect(lobbies.updatePerson('chris', id, lena.id, { ready: true })).rejects.toMatchObject({ statusCode: 403 })
      await lobbies.updatePerson('lena', id, lena.id, { ready: true })
      await lobbies.updatePerson('chris', id, lena.id, { plays: false })
      await expect(lobbies.updatePerson('max', id, lena.id, { plays: true })).rejects.toMatchObject({ statusCode: 403 })
      expect(await person('Lena')).toMatchObject({ ready: true, plays: false })
    })

    it('ready on a guest row is refused: even the adder sets it on their own row instead', async () => {
      await lobbies.addGuest('lena', id, { name: 'Guest 1' })
      const guestId = (await person('Guest 1')).id
      await expect(lobbies.updatePerson('lena', id, guestId, { ready: true })).rejects.toMatchObject({ statusCode: 403 })
      await expect(lobbies.updatePerson('chris', id, guestId, { ready: true })).rejects.toMatchObject({ statusCode: 403 })
      expect(await person('Guest 1')).toMatchObject({ ready: false })
      await lobbies.updatePerson('lena', id, (await person('Lena')).id, { ready: true })
      expect(await person('Guest 1')).toMatchObject({ ready: true })
    })

    it('writes nothing when one field of a change is refused', async () => {
      const lena = await person('Lena')
      await expect(lobbies.updatePerson('lena', id, lena.id, { ready: true, position: 0 })).rejects.toMatchObject({ statusCode: 403 })
      expect(await person('Lena')).toMatchObject({ ready: false })
    })

    it('the host reorders people', async () => {
      await lobbies.updatePerson('chris', id, (await person('Max')).id, { position: 0 })
      expect((await lobbies.view(id))?.people.map(p => p.name)).toEqual(['Max', 'Christoph', 'Lena'])
    })

    it('the host removes a member with their guests; a member removes only their own guests', async () => {
      await lobbies.addGuest('lena', id, { name: 'Guest 1' })
      await expect(lobbies.removePerson('max', id, (await person('Guest 1')).id)).rejects.toMatchObject({ statusCode: 403 })
      const lenaWs = sock()
      hub.addLobbySocket(id, lenaWs, 'lena')
      await lobbies.removePerson('chris', id, (await person('Lena')).id)
      expect((await lobbies.view(id))?.people.map(p => p.name)).toEqual(['Christoph', 'Max'])
      expect(lenaWs.close).toHaveBeenCalledWith(4403, 'removed from the lobby')
      await lobbies.addGuest('max', id, { name: 'Pia' })
      await lobbies.removePerson('max', id, (await person('Pia')).id)
      expect((await lobbies.view(id))?.activity.slice(0, 1)).toMatchObject([{ kind: 'removed', actorUserId: 'max', data: { name: 'Pia' } }])
    })

    it('a member who leaves takes their boards along: people on them go to Manual', async () => {
      const max = await person('Max')
      await lobbies.updatePerson('lena', id, max.id, { boardId: 'lenas' })
      await lobbies.leave('lena', id)
      expect(await person('Max')).toMatchObject({ boardId: null, boardMovedBy: null })
    })
  })

  describe('invites', () => {
    it('a member invites an account; the invitee sees it live and accepts into the lobby', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      const me = sock()
      hub.addMeSocket('max', me, await lobbies.meMessage('max'), friendsMsg)
      const { id: inviteId } = await lobbies.invite('lena', id, 'max')
      expect(lastMsg(me).invites).toEqual([
        {
          id: inviteId,
          lobbyId: id,
          lobbyName: "Christoph's lobby",
          inviter: { userId: 'lena', name: 'Lena', guest: false, avatar: defaultAvatar },
          createdAt: expect.any(String),
          host: { userId: 'chris', name: 'Christoph', guest: false, bot: null, avatar: defaultAvatar },
          peopleCount: 2,
          faces: [
            { userId: 'chris', name: 'Christoph', guest: false, bot: null, avatar: defaultAvatar },
            { userId: 'lena', name: 'Lena', guest: false, bot: null, avatar: defaultAvatar },
          ],
          nextGame: null,
          boardNames: ['Living room', "Lena's place"],
        },
      ])
      expect((await lobbies.view(id))?.invites).toMatchObject([{ userId: 'max', name: 'Max', invitedByUserId: 'lena' }])
      expect(await lobbies.listInvites('max')).toHaveLength(1)

      expect(await lobbies.acceptInvite('max', inviteId)).toMatchObject({ id })
      const lobby = await lobbies.view(id)
      expect(lobby?.invites).toEqual([])
      expect(lobby?.people.map(p => p.name)).toEqual(['Christoph', 'Lena', 'Max'])
      expect(lastMsg(me)).toMatchObject({ invites: [], lobby: { id } })
    })

    it('refuses inviting yourself, a member, someone invited already, or an unknown account', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await lobbies.invite('chris', id, 'max')
      await expect(lobbies.invite('chris', id, 'chris')).rejects.toMatchObject({ statusCode: 400 })
      await expect(lobbies.invite('chris', id, 'lena')).rejects.toMatchObject({ statusCode: 409, body: { code: 'already_member' } })
      await expect(lobbies.invite('lena', id, 'max')).rejects.toMatchObject({ statusCode: 409, body: { code: 'already_invited' } })
      await expect(lobbies.invite('chris', id, 'nobody')).rejects.toMatchObject({ statusCode: 404 })
      await expect(lobbies.invite('sam', id, 'max')).rejects.toMatchObject({ statusCode: 404 })
    })

    it('declines; only the invitee answers', async () => {
      const { id } = await lobbies.create('chris')
      const { id: inviteId } = await lobbies.invite('chris', id, 'max')
      await expect(lobbies.declineInvite('lena', inviteId)).rejects.toMatchObject({ statusCode: 404 })
      await expect(lobbies.acceptInvite('lena', inviteId)).rejects.toMatchObject({ statusCode: 404 })
      await lobbies.declineInvite('max', inviteId)
      expect(await lobbies.listInvites('max')).toEqual([])
      expect((await lobbies.view(id))?.invites).toEqual([])
      await expect(lobbies.acceptInvite('max', inviteId)).rejects.toMatchObject({ statusCode: 404 })
    })

    it('accepting while in another (non-solo) lobby asks to leave it first, and the invite stays', async () => {
      const { id } = await lobbies.create('chris')
      const { id: inviteId } = await lobbies.invite('chris', id, 'lena')
      const own = await lobbies.create('lena')
      await lobbies.join('max', own.id, own.code) // lena isn't solo in her own lobby, so accepting doesn't just close it
      await expect(lobbies.acceptInvite('lena', inviteId)).rejects.toMatchObject({
        statusCode: 409,
        body: { code: 'in_lobby', lobbyId: own.id },
      })
      expect(await lobbies.listInvites('lena')).toHaveLength(1)
    })

    it('accepting while your game is running is refused before anything closes; the invite stays', async () => {
      const { id } = await lobbies.create('chris')
      const { id: inviteId } = await lobbies.invite('chris', id, 'lena')
      const own = await lobbies.create('lena')
      await lobbies.update('lena', own.id, { nextGame: { gameId: 'x01', config: {} } })
      const { sessionId } = await lobbies.start('lena', own.id, true)

      await expect(lobbies.acceptInvite('lena', inviteId)).rejects.toMatchObject({
        statusCode: 409,
        body: { code: 'active_session', error: 'You already have a game running', sessionId },
      })
      expect(await lobbies.view(own.id)).not.toBeNull()
      expect(engine.getLobbySession(own.id)?.id).toBe(sessionId)
      expect((await lobbies.view(id))?.people.map(p => p.name)).toEqual(['Christoph'])
      expect(await lobbies.listInvites('lena')).toHaveLength(1)
    })

    it('refuses joining while you play a game outside any lobby', async () => {
      const { id, code } = await lobbies.create('chris')
      const { sessionId } = await engine.create('lena', null, 'atc', {}, [{ name: 'Lena' }])
      await expect(lobbies.join('lena', id, code)).rejects.toMatchObject({ statusCode: 409, body: { code: 'active_session', sessionId } })
      expect((await lobbies.view(id))?.people.map(p => p.name)).toEqual(['Christoph'])
    })

    it("a closed lobby's invites expire; joining by code accepts a pending invite", async () => {
      const a = await lobbies.create('chris')
      const { id: expiring } = await lobbies.invite('chris', a.id, 'max')
      await lobbies.close('chris', a.id)
      expect(await lobbies.listInvites('max')).toEqual([])
      await expect(lobbies.acceptInvite('max', expiring)).rejects.toMatchObject({ statusCode: 404 })

      const b = await lobbies.create('lena')
      await lobbies.invite('lena', b.id, 'max')
      await lobbies.join('max', b.id, b.code)
      expect(await lobbies.listInvites('max')).toEqual([])
    })
  })

  it('a board shared with a lobby goes back to Manual once the share ends, before the next game starts', async () => {
    await setupFlags(new Set(['boards.sharing.enabled']))
    await befriend('chris', 'sam')
    await db.insertInto('board_shares').values({ board_id: 'garage', user_id: 'sam' }).execute()
    const { id } = await lobbies.create('sam')
    await lobbies.update('sam', id, { nextGame: { gameId: 'x01', config: { startScore: 101 } } })
    const sam = async () => {
      const p = (await lobbies.view(id))?.people.find(x => x.userId === 'sam')
      if (!p) throw new Error('Sam is not in the lobby')
      return p
    }
    await lobbies.updatePerson('sam', id, (await sam()).id, { boardId: 'garage' })
    expect(await sam()).toMatchObject({ boardId: 'garage' })

    // Chris revokes (or unfriends, or blocks): nothing in Sam's lobby may use the garage any more
    await db.deleteFrom('board_shares').execute()
    const { sessionId } = await lobbies.start('sam', id, true)
    expect(engine.getSession(sessionId)?.seats.map(s => s.boardId)).toEqual([null])
    expect(await sam()).toMatchObject({ boardId: null })
  })

  describe('games', () => {
    let id: string
    let code: string
    const person = async (name: string) => {
      const p = (await lobbies.view(id))?.people.find(x => x.name === name)
      if (!p) throw new Error(`${name} is not in the lobby`)
      return p
    }
    const setReady = async (userId: string, name: string) => {
      await lobbies.updatePerson(userId, id, (await person(name)).id, { ready: true })
    }

    beforeEach(async () => {
      ;({ id, code } = await lobbies.create('chris'))
      await lobbies.join('lena', id, code)
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { startScore: 101 } } })
    })

    it("asks the host to confirm when people aren't ready, then starts with the roster as seats", async () => {
      await setReady('chris', 'Christoph')
      await expect(lobbies.start('chris', id, false)).rejects.toMatchObject({
        statusCode: 409,
        body: { code: 'not_ready', notReady: [{ name: 'Lena' }] },
      })
      const { sessionId } = await lobbies.start('chris', id, true)
      const session = engine.getSession(sessionId)
      expect(session).toMatchObject({ ownerUserId: 'chris', lobbyId: id, lobbyName: "Christoph's lobby", boardId: null })
      expect(session?.seats).toEqual([
        { name: 'Christoph', userId: 'chris', controllerUserId: 'chris', boardId: 'living', boardName: 'Living room', bot: null },
        { name: 'Lena', userId: 'lena', controllerUserId: 'lena', boardId: 'lenas', boardName: "Lena's place", bot: null },
      ])
      expect(engineStore.insertSession).toHaveBeenCalledWith(
        expect.objectContaining({ lobby_id: id, config: expect.objectContaining({ startScore: 101, bullOff: 'off' }) }),
      )
      expect((await lobbies.view(id))?.currentSessionId).toBe(sessionId)
    })

    it('pressing Start makes the host ready, persisted even while they still need to confirm', async () => {
      // Neither chris nor lena is ready; chris is the starter, so only Lena blocks it
      await expect(lobbies.start('chris', id, false)).rejects.toMatchObject({
        statusCode: 409,
        body: { code: 'not_ready', notReady: [{ name: 'Lena' }] },
      })
      expect(await person('Christoph')).toMatchObject({ ready: true })
      expect(await person('Lena')).toMatchObject({ ready: false })
      const { sessionId } = await lobbies.start('chris', id, true)
      expect(engine.getSession(sessionId)).toBeDefined()
    })

    it('refuses a game mode that is off for the host: picking it, and starting it once it went off', async () => {
      let minigolfOn = false
      lobbies = new LobbyService({
        db,
        engine,
        hub,
        isBoardOnline: b => online.has(b),
        gameAvailable: (_u, g) => Promise.resolve(g !== 'minigolf' || minigolfOn),
      })
      const solo = await lobbies.create('max')
      const minigolf = { nextGame: { gameId: 'minigolf', config: { course: 'test' } } }
      await expect(lobbies.update('max', solo.id, minigolf)).rejects.toMatchObject({ statusCode: 409, body: { code: 'game_unavailable' } })
      // Picked while it was on (say the host was an admin then), started once it's off
      minigolfOn = true
      await lobbies.update('max', solo.id, minigolf)
      minigolfOn = false
      await expect(lobbies.start('max', solo.id, true)).rejects.toMatchObject({ statusCode: 409, body: { code: 'game_unavailable' } })
      // Other modes are unaffected
      await lobbies.update('max', solo.id, { nextGame: { gameId: 'x01', config: { startScore: 101 } } })
      await expect(lobbies.start('max', solo.id, true)).resolves.toHaveProperty('sessionId')
    })

    it('a solo lobby starts without being ready, and the game carries the lobby name', async () => {
      const solo = await lobbies.create('max')
      await lobbies.update('max', solo.id, { nextGame: { gameId: 'x01', config: { startScore: 101 } } })
      await lobbies.addGuest('max', solo.id, { name: 'Guest 1' })
      const { sessionId } = await lobbies.start('max', solo.id, false)
      expect(engine.getSession(sessionId)).toMatchObject({ lobbyId: solo.id, lobbyName: "Max's lobby" })
    })

    it("refuses, as a normal start problem, a Minigolf course that can't be played", async () => {
      const solo = await lobbies.create('max')
      await lobbies.update('max', solo.id, { nextGame: { gameId: 'minigolf', config: { course: 'deleted-course' } } })
      await expect(lobbies.start('max', solo.id, false)).rejects.toMatchObject({ statusCode: 400 })
      expect(engine.getSessionByUser('max')).toBeUndefined()
    })

    it('seats a guest with their adder as controller, and leaves out who sits out', async () => {
      await lobbies.join('max', id, code)
      await lobbies.addGuest('lena', id, { name: 'Guest 1' })
      await lobbies.updatePerson('chris', id, (await person('Max')).id, { plays: false })
      const { sessionId } = await lobbies.start('chris', id, true)
      expect(engine.getSession(sessionId)?.seats.map(s => [s.name, s.controllerUserId, s.boardId])).toEqual([
        ['Christoph', 'chris', 'living'],
        ['Lena', 'lena', 'lenas'],
        ['Guest 1', 'lena', 'lenas'],
      ])
    })

    it('refuses members, no game set, a second start, and closing during a game', async () => {
      await expect(lobbies.start('lena', id, true)).rejects.toMatchObject({ statusCode: 403 })
      await lobbies.update('chris', id, { nextGame: null })
      await expect(lobbies.start('chris', id, true)).rejects.toMatchObject({ statusCode: 400 })
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      const { sessionId } = await lobbies.start('chris', id, true)
      await expect(lobbies.start('chris', id, true)).rejects.toMatchObject({ statusCode: 409, body: { code: 'game_running', sessionId } })
      await expect(lobbies.close('chris', id)).rejects.toMatchObject({ statusCode: 409, body: { code: 'game_running' } })
    })

    it('without force an offline board is answered first, even though nobody is ready either', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      online.delete('lenas')
      await expect(lobbies.start('chris', id, false)).rejects.toMatchObject({
        statusCode: 409,
        body: { code: 'board_offline', offlineBoards: ["Lena's place"] },
      })
    })

    it('force gets past an offline board and people not ready at once: the offline seat keeps its board', async () => {
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      online.delete('lenas')
      // Neither chris nor lena is ready, and lena's board is offline; force covers both
      const { sessionId } = await lobbies.start('chris', id, true)
      const session = engine.getSession(sessionId)
      expect(session?.seats).toEqual([
        { name: 'Christoph', userId: 'chris', controllerUserId: 'chris', boardId: 'living', boardName: 'Living room', bot: null },
        { name: 'Lena', userId: 'lena', controllerUserId: 'lena', boardId: 'lenas', boardName: "Lena's place", bot: null },
      ])
    })

    it('one game per person: someone already in a game blocks the start, by name', async () => {
      await engine.create('lena', null, 'atc', {}, [{ name: 'Lena' }])
      await expect(lobbies.start('chris', id, true)).rejects.toMatchObject({
        statusCode: 409,
        body: { code: 'active_session', error: 'Lena already has a game running' },
      })
    })

    it('after the game: everyone back in, members not ready, guests follow their (now not-ready) adder, a game_played line', async () => {
      await lobbies.join('max', id, code)
      await lobbies.addGuest('lena', id, { name: 'Guest 1' })
      await lobbies.updatePerson('chris', id, (await person('Max')).id, { plays: false })
      await setReady('chris', 'Christoph')
      const { sessionId } = await lobbies.start('chris', id, true)
      // Lena gives up her seat and her guest's: Christoph wins
      await engine.onUserAction(sessionId, 'lena', { type: 'forfeit' })
      await lobbies.whenIdle(id)
      const lobby = await lobbies.view(id)
      expect(lobby?.currentSessionId).toBeNull()
      // Guest 1 follows Lena: not ready, same as every reset member
      expect(lobby?.people.map(p => [p.name, p.plays, p.ready])).toEqual([
        ['Christoph', true, false],
        ['Lena', true, false],
        ['Max', true, false],
        ['Guest 1', true, false],
      ])
      expect(lobby?.activity[0]).toMatchObject({
        kind: 'game_played',
        actorUserId: null,
        data: {
          sessionId,
          gameId: 'x01',
          winnerName: 'Christoph',
          players: [
            { name: 'Christoph', placement: 1, forfeited: false },
            { name: 'Lena', forfeited: true },
            { name: 'Guest 1', forfeited: true },
          ],
        },
      })
    })

    it('a rematch keeps the line-up: whoever sat out the last game sits out again, the same seats (#196)', async () => {
      await lobbies.join('max', id, code)
      await lobbies.addGuest('lena', id, { name: 'Guest 1' })
      await lobbies.updatePerson('chris', id, (await person('Max')).id, { plays: false })
      const first = await lobbies.start('chris', id, true)
      const seats = engine.getSession(first.sessionId)?.seats
      await engine.onUserAction(first.sessionId, 'lena', { type: 'forfeit' })
      await lobbies.whenIdle(id)
      await engine.deleteSession(first.sessionId, 'chris')
      await lobbies.rematch('chris', id)
      expect((await person('Max')).plays).toBe(false)
      const second = await lobbies.start('chris', id, true)
      expect(engine.getSession(second.sessionId)?.seats).toEqual(seats)
    })

    it('a rematch is refused while a game runs, and for members', async () => {
      const { sessionId } = await lobbies.start('chris', id, true)
      await expect(lobbies.rematch('chris', id)).rejects.toMatchObject({ statusCode: 409, body: { code: 'game_running', sessionId } })
      await expect(lobbies.rematch('lena', id)).rejects.toMatchObject({ statusCode: 403 })
    })

    it('an abort resets the lobby too and names who aborted', async () => {
      const { sessionId } = await lobbies.start('chris', id, true)
      await engine.deleteSession(sessionId, 'chris')
      await lobbies.whenIdle(id)
      expect((await lobbies.view(id))?.activity[0]).toMatchObject({
        kind: 'game_aborted',
        actorUserId: 'chris',
        data: { sessionId, gameId: 'x01' },
      })
    })

    it("throw order: a bull off turns the game's bull off on", async () => {
      await lobbies.update('chris', id, { throwOrder: 'bulloff' })
      await lobbies.start('chris', id, true)
      expect(engineStore.insertSession).toHaveBeenLastCalledWith(
        expect.objectContaining({ config: expect.objectContaining({ bullOff: 'wdc' }) }),
      )
    })

    it('a host who leaves mid-game stays host (and can abort) until the game ends; then the role passes on', async () => {
      const { sessionId } = await lobbies.start('chris', id, true)
      await lobbies.leave('chris', id)
      expect((await lobbies.view(id))?.hostUserId).toBe('chris')
      expect(engine.getSession(sessionId)?.status).toBe('active')
      await engine.deleteSession(sessionId, 'chris')
      await lobbies.whenIdle(id)
      expect((await lobbies.view(id))?.hostUserId).toBe('lena')
    })

    it('a host who left recovers on the next change even if the game-end hook was lost (server died)', async () => {
      const { sessionId } = await lobbies.start('chris', id, true)
      await lobbies.leave('chris', id)
      // The game ends but the lobby never hears of it, as when the server dies right then
      const hook = vi.spyOn(lobbies, 'onGameEnded').mockImplementation(() => Promise.resolve())
      await engine.deleteSession(sessionId, 'chris')
      hook.mockRestore()
      expect((await lobbies.view(id))?.hostUserId).toBe('chris')
      // Lena changes something: the role passes on first, so the host-only change works
      await lobbies.update('lena', id, { name: "Lena's lobby" })
      expect(await lobbies.view(id)).toMatchObject({ hostUserId: 'lena', name: "Lena's lobby" })
    })

    it('at start-up, a lobby everyone left during a game closes even if the game-end hook was lost', async () => {
      const { sessionId } = await lobbies.start('chris', id, true)
      await lobbies.leave('chris', id)
      await lobbies.leave('lena', id)
      const hook = vi.spyOn(lobbies, 'onGameEnded').mockImplementation(() => Promise.resolve())
      await engine.deleteSession(sessionId, 'chris')
      hook.mockRestore()
      expect(await lobbies.view(id)).not.toBeNull()
      await lobbies.settleAll()
      expect(await lobbies.view(id)).toBeNull()
    })

    it('at start-up, a lobby whose game ended unheard gets the after-game reset; one mid-game keeps its people as they are', async () => {
      await lobbies.join('max', id, code)
      await lobbies.updatePerson('chris', id, (await person('Max')).id, { plays: false })
      await setReady('chris', 'Christoph')
      await setReady('lena', 'Lena')
      const { sessionId } = await lobbies.start('chris', id, true)
      const asBefore = [
        ['Christoph', true, true],
        ['Lena', true, true],
        ['Max', false, false],
      ]
      const people = async () => (await lobbies.view(id))?.people.map(p => [p.name, p.plays, p.ready])
      await lobbies.settleAll()
      expect(await people()).toEqual(asBefore)
      const hook = vi.spyOn(lobbies, 'onGameEnded').mockImplementation(() => Promise.resolve())
      await engine.deleteSession(sessionId, 'chris')
      hook.mockRestore()
      expect(await people()).toEqual(asBefore)
      await lobbies.settleAll()
      expect(await people()).toEqual([
        ['Christoph', true, false],
        ['Lena', true, false],
        ['Max', true, false],
      ])
    })

    it('a lobby everyone left during a game closes when the game ends', async () => {
      const { sessionId } = await lobbies.start('chris', id, true)
      await lobbies.leave('chris', id)
      await lobbies.leave('lena', id)
      expect((await lobbies.view(id))?.people).toEqual([])
      await engine.deleteSession(sessionId, 'chris')
      await lobbies.whenIdle(id)
      expect(await lobbies.view(id)).toBeNull()
      const row = await db.selectFrom('lobbies').select('closed_at').where('id', '=', id).executeTakeFirstOrThrow()
      expect(row.closed_at).toBeInstanceOf(Date)
    })
  })

  describe('boards going away or offline', () => {
    it('a deleted board sends everyone on it to Manual, live', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('max', id, code)
      const max = (await lobbies.view(id))?.people.find(p => p.name === 'Max')
      await lobbies.updatePerson('chris', id, max?.id ?? '', { boardId: 'garage' })
      const ws = sock()
      hub.addLobbySocket(id, ws, 'max')
      await lobbies.releaseBoard('garage')
      expect(lastMsg(ws).lobby.people[1]).toMatchObject({ name: 'Max', boardId: null, boardMovedBy: null })
    })

    it('reports boards picked, dropped and freed by a closing lobby, for the lights (#291)', async () => {
      const boardsChanged = vi.fn()
      lobbies = new LobbyService({ db, engine, hub, isBoardOnline: b => online.has(b), onBoardsChanged: boardsChanged })
      const { id, code } = await lobbies.create('chris')
      expect(boardsChanged).toHaveBeenLastCalledWith(['living'])
      expect(await boardInOpenLobby(db, 'living')).toBe(true)
      await lobbies.join('max', id, code)
      const max = (await lobbies.view(id))?.people.find(p => p.name === 'Max')
      await lobbies.updatePerson('chris', id, max?.id ?? '', { boardId: 'garage' })
      expect(boardsChanged).toHaveBeenLastCalledWith(['garage'])
      await lobbies.updatePerson('chris', id, max?.id ?? '', { boardId: null })
      expect(boardsChanged).toHaveBeenLastCalledWith(['garage'])
      await lobbies.close('chris', id)
      expect(boardsChanged).toHaveBeenLastCalledWith(['living'])
      expect(await boardInOpenLobby(db, 'living')).toBe(false)
    })

    it('pushes a lobby when one of its boards goes on- or offline', async () => {
      const { id } = await lobbies.create('chris')
      const ws = sock()
      hub.addLobbySocket(id, ws, 'chris')
      await lobbies.refreshPresence(id)
      online.delete('living')
      lobbies.onBoardPresence('living')
      expect(lastMsg(ws).lobby.people[0].boardOnline).toBe(false)
      const sent = ws.send.mock.calls.length
      lobbies.onBoardPresence('lenas')
      expect(ws.send.mock.calls.length).toBe(sent)
    })
  })

  describe('the lobby indicator during a game', () => {
    it('tells members whose turn it is as the game goes on', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      const me = sock()
      hub.addMeSocket('lena', me, await lobbies.meMessage('lena'), friendsMsg)
      const { sessionId } = await lobbies.start('chris', id, true)
      expect(lastMsg(me).lobby).toMatchObject({ sessionId, gameId: 'x01', youThrowNext: false, leg: 0 })
      // Christoph throws one dart by hand and takes out: Lena is up
      await engine.onUserAction(sessionId, 'chris', {
        type: 'add_dart',
        segment: { name: 'S1', number: 1, bed: 'SingleOuter', multiplier: 1 },
      })
      await engine.onUserAction(sessionId, 'chris', { type: 'takeout' })
      await lobbies.onSessionPush(sessionId)
      expect(lastMsg(me).lobby.youThrowNext).toBe(true)
    })
  })

  describe('the lobby summary names its host', () => {
    it("carries the host's name on /ws/me, null only once their account is gone", async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      expect((await lobbies.meMessage('lena')).lobby).toMatchObject({ hostName: 'Christoph' })
    })
  })

  describe('the server pushes your running game on /ws/me (#69)', () => {
    it('on start, every seated account gets `game` (with the players); on end, every one gets `game: null`', async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      const chrisWs = sock()
      const lenaWs = sock()
      hub.addMeSocket('chris', chrisWs, await lobbies.meMessage('chris'), friendsMsg)
      hub.addMeSocket('lena', lenaWs, await lobbies.meMessage('lena'), friendsMsg)
      const { sessionId } = await lobbies.start('chris', id, true)
      expect(lastMsg(chrisWs).game).toEqual({ sessionId, gameId: 'x01', lobbyName: "Christoph's lobby", players: ['Christoph', 'Lena'] })
      expect(lastMsg(lenaWs).game).toEqual({ sessionId, gameId: 'x01', lobbyName: "Christoph's lobby", players: ['Christoph', 'Lena'] })

      await engine.onUserAction(sessionId, 'lena', { type: 'forfeit' })
      expect(lastMsg(chrisWs).game).toBeNull()
      expect(lastMsg(lenaWs).game).toBeNull()
      // The lobby's own reset (game_played activity, etc.) is enqueued, not awaited by
      // onGameEnded (see its comment) — wait for it so it doesn't outlive this test
      await lobbies.whenIdle(id)
    })

    it('pushes `game` for a game started outside any lobby too, and null once it is aborted', async () => {
      const me = sock()
      hub.addMeSocket('sam', me, await lobbies.meMessage('sam'), friendsMsg)
      const { sessionId } = await engine.create('sam', null, 'atc', {}, [{ name: 'Sam' }])
      expect(lastMsg(me).game).toEqual({ sessionId, gameId: 'atc', lobbyName: null, players: ['Sam'] })

      await engine.deleteSession(sessionId, 'sam')
      expect(lastMsg(me).game).toBeNull()
    })

    it("pushes both of a user's open /ws/me sockets", async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      const phoneWs = sock()
      const laptopWs = sock()
      hub.addMeSocket('lena', phoneWs, await lobbies.meMessage('lena'), friendsMsg)
      hub.addMeSocket('lena', laptopWs, await lobbies.meMessage('lena'), friendsMsg)
      const { sessionId } = await lobbies.start('chris', id, true)
      expect(lastMsg(phoneWs).game).toEqual({ sessionId, gameId: 'x01', lobbyName: "Christoph's lobby", players: ['Christoph', 'Lena'] })
      expect(lastMsg(laptopWs).game).toEqual({ sessionId, gameId: 'x01', lobbyName: "Christoph's lobby", players: ['Christoph', 'Lena'] })
    })

    it("a lobby member who isn't seated in the game gets no `game`", async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await lobbies.join('max', id, code)
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: {} } })
      const lobby = await lobbies.view(id)
      const maxId = lobby?.people.find(p => p.name === 'Max')?.id
      if (maxId) await lobbies.updatePerson('chris', id, maxId, { plays: false })
      const maxWs = sock()
      hub.addMeSocket('max', maxWs, await lobbies.meMessage('max'), friendsMsg)
      await lobbies.start('chris', id, true)
      expect(lastMsg(maxWs).game).toBeNull()
    })
  })

  describe('account cleanup', () => {
    // The real cleanUpAccount, against this file's real lobbies/engine — exactly index.ts's wiring
    function wireCleanup() {
      setAccountCleanup(userId => cleanUpAccount({ engine, lobbies }, userId))
    }

    it("a ban closes the player's sockets, takes them out of the lobby and forfeits their game", async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { startScore: 101 } } })
      const { sessionId } = await lobbies.start('chris', id, true)
      const chrisLobby = sock()
      const chrisMe = sock()
      const lenaLobby = sock()
      hub.addLobbySocket(id, chrisLobby, 'chris')
      hub.addLobbySocket(id, lenaLobby, 'lena')
      hub.addMeSocket('chris', chrisMe, await lobbies.meMessage('chris'), friendsMsg)
      const goOffline = vi.fn()

      await applyBan({ engine, lobbies, closeSockets: (u, c, r) => hub.closeUser(u, c, r), goOffline }, 'chris')
      await lobbies.whenIdle(id)

      expect(chrisLobby.close).toHaveBeenCalledWith(4401, 'banned')
      expect(chrisMe.close).toHaveBeenCalledWith(4401, 'banned')
      expect(lenaLobby.close).not.toHaveBeenCalled()
      expect(goOffline).toHaveBeenCalledWith('chris')
      expect(await lobbies.current('chris')).toBeNull()
      expect((await lobbies.view(id))?.hostUserId).toBe('lena')
      expect(engine.getSession(sessionId)?.forfeited).toEqual([0])
    })

    it("a playing host's cleanup leaves the lobby and forfeits their game: the other member becomes host, lobby stays open", async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { startScore: 101 } } })
      const { sessionId } = await lobbies.start('chris', id, true)

      wireCleanup()
      await runAccountCleanup('chris')
      await lobbies.whenIdle(id)

      const lobby = await lobbies.view(id)
      expect(lobby).not.toBeNull()
      expect(lobby?.hostUserId).toBe('lena')
      expect(engine.getSession(sessionId)?.forfeited).toEqual([0])
    })

    it("a non-playing host's cleanup leaves the lobby but leaves the others' game alone; it keeps running on a null owner and the lobby gets a host again once it ends", async () => {
      const { id, code } = await lobbies.create('chris')
      await lobbies.join('lena', id, code)
      await lobbies.join('max', id, code)
      const chrisId = (await lobbies.view(id))?.people.find(p => p.name === 'Christoph')?.id
      if (!chrisId) throw new Error('chris is not in the lobby')
      await lobbies.updatePerson('chris', id, chrisId, { plays: false })
      await lobbies.update('chris', id, { nextGame: { gameId: 'x01', config: { startScore: 101 } } })
      const { sessionId } = await lobbies.start('chris', id, true)
      // Chris hosts (and runs) the game without a seat of his own: found only via ownerUserId
      expect(engine.getSession(sessionId)?.ownerUserId).toBe('chris')
      expect(
        engine
          .getSession(sessionId)
          ?.seats.map(s => s.name)
          .sort(),
      ).toEqual(['Lena', 'Max'])

      wireCleanup()
      await runAccountCleanup('chris')
      await lobbies.whenIdle(id)

      // Chris left the lobby, but his cleanup never touched the game: no live seat to forfeit
      expect(await lobbies.current('chris')).toBeNull()
      expect(engine.getSession(sessionId)?.status).toBe('active')
      expect(engine.getSession(sessionId)?.forfeited).toEqual([])

      // better-auth removes the user row only after beforeDelete (this cleanup) returns; simulate
      // that here and check the two real ON DELETE SET NULL FKs it trips (006_game_history.sql,
      // 009_lobbies.sql) don't break anything already running
      await db.deleteFrom('user').where('id', '=', 'chris').execute()
      const row = await db.selectFrom('lobbies').select('host_user_id').where('id', '=', id).executeTakeFirstOrThrow()
      expect(row.host_user_id).toBeNull()

      // The engine keeps working on the in-memory session (ownerUserId is just a string to it,
      // not a live FK lookup): Lena can still act, and forfeiting to Max finishes the game
      const r = await engine.onUserAction(sessionId, 'lena', { type: 'forfeit' })
      expect(r).toEqual({ ok: true })
      expect(engine.getSession(sessionId)?.status).toBe('finished')
      await lobbies.whenIdle(id)

      // The lobby had no host (null, not just "not a member") until the game ending re-ran
      // settleHost: it gets one again, the member who's been there longest
      expect((await lobbies.view(id))?.hostUserId).toBe('lena')
    })
  })
})
