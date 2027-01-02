import '../test/authByHeader.js'
import { useDbSingleton } from '../test/db.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql, type Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { pruneChats } from '../db/chat.js'
import { getViewableGame } from '../db/history.js'
import { x01Module } from '../games/x01.js'
import { DETAIL_VERSION } from '../history/detail.js'
import { ChatService, chatFlag, type ChatPush } from '../chat/service.js'
import { flagEnabled, loadFlagUser, setOverrides, setupFlags } from '../flags/index.js'
import { insertLobby, insertUsers } from '../test/fixtures.js'
import { CHAT_RULES } from '../shared/chat.js'
import { createFastify } from './fastify.js'
import { adminChatApiPlugin, chatApiPlugin } from './chat.js'

describe.skipIf(!process.env.TEST_DATABASE_URL)('chat API', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  let pushed: { userId: string; msg: ChatPush }[]
  let clock: number
  let lobbies: Map<string, { name: string; members: string[] }>
  let games: Map<string, { title: string; members: string[] }>
  let chat: ChatService
  let app: ReturnType<typeof createFastify>

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('chat_api_test'))
    useDbSingleton(db)
    await setupFlags(new Set())
    // ben has both through overrides (an admin would pass the moderator check); fr only friends' chat, ig only in-game
    await setOverrides(
      new Map([
        ['chat.friends.enabled', { mode: 'users', userIds: ['ben', 'fr'] }],
        ['chat.ingame.enabled', { mode: 'users', userIds: ['ben', 'ig'] }],
      ]),
    )
  })
  afterAll(async () => setOverrides(new Map()))
  beforeEach(async () => {
    await sql`TRUNCATE "user", lobbies, game_sessions CASCADE`.execute(db)
    // Admins have both chat flags by default; `stranger` and `off` have neither, `mod` moderates
    await insertUsers(db, [
      ...['ann', 'cat'].map(id => ({ id, role: 'admin' })),
      // ben gets chat through a flag override below: an admin would pass the moderator check
      'ben',
      { id: 'mod', role: 'moderator' },
      'stranger',
      'off',
      'fr',
      'ig',
    ])
    for (const [a, b] of [
      ['ann', 'ben'],
      ['ann', 'cat'],
      ['ann', 'off'],
      ['ann', 'fr'],
      ['ann', 'ig'],
    ])
      await db
        .insertInto('friendships')
        .values({ id: `f-${a}-${b}`, requester_id: a, addressee_id: b, status: 'accepted' })
        .execute()
    pushed = []
    clock = Date.parse('2026-12-08T18:00:00Z')
    lobbies = new Map()
    games = new Map()
    chat = new ChatService({
      db,
      available: async (userId, kind) => flagEnabled(chatFlag(kind), await loadFlagUser(db, userId)),
      push: (userId, msg) => pushed.push({ userId, msg }),
      lobby: id => Promise.resolve(lobbies.get(id) ?? null),
      currentLobby: userId => Promise.resolve([...lobbies].find(([, l]) => l.members.includes(userId))?.[0] ?? null),
      game: id => Promise.resolve(games.get(id) ?? null),
      now: () => clock,
    })
    app = createFastify()
    app.register(chatApiPlugin, { db, chat })
    app.register(adminChatApiPlugin, { db, chat })
  })
  afterAll(async () => close())

  const call = (user: string, method: 'GET' | 'PUT' | 'DELETE' | 'POST', url: string, payload?: object) =>
    app.inject({ method, url, payload, headers: { 'x-user': user } })
  let sent = 0
  const send = (user: string, chatId: string, text: string, clientId = `c${++sent}`) =>
    call(user, 'POST', `/api/chat/${chatId}/messages`, { clientId, text })
  const openDm = async (user: string, other: string) => {
    const res = await call(user, 'PUT', `/api/chat/dm/${other}`)
    expect(res.statusCode).toBe(200)
    return res.json<{ id: string; canSend: boolean }>()
  }
  const list = async (user: string) => (await call(user, 'GET', '/api/chat')).json<{ chats: any[] }>().chats
  const page = async (user: string, chatId: string) =>
    (await call(user, 'GET', `/api/chat/${chatId}/messages`)).json<{ messages: any[]; more: boolean }>()
  const pushesTo = (userId: string, type: ChatPush['type']) => pushed.filter(p => p.userId === userId && p.msg.type === type)

  it('lets an admin viewing as someone read their chats but not write in them', async () => {
    const dm = await openDm('ann', 'ben')
    const hi = await send('ben', dm.id, 'hi ann')
    expect(hi.statusCode).toBe(201)
    const viewing = (method: 'GET' | 'PUT' | 'POST', url: string, payload?: object) =>
      app.inject({ method, url, payload, headers: { 'x-user': 'ann', 'x-viewed-by': 'cat' } })

    expect((await viewing('GET', `/api/chat/${dm.id}/messages`)).json()).toMatchObject({ messages: [{ body: 'hi ann' }] })
    const refused = [
      await viewing('POST', `/api/chat/${dm.id}/messages`, { clientId: 'v1', text: 'not from ann' }),
      await viewing('PUT', '/api/chat/dm/fr'),
      await viewing('POST', `/api/chat/${dm.id}/read`, { messageId: hi.json<{ id: string }>().id }),
    ]
    expect(refused.map(r => r.statusCode)).toEqual([403, 403, 403])
    expect((await page('ann', dm.id)).messages.map(m => m.body)).toEqual(['hi ann'])
  })

  it("gives friends' chat and in-game chat each its own flag", async () => {
    await insertLobby(db, { id: 'l1', host_user_id: 'ann' })
    lobbies.set('l1', { name: 'Friday darts', members: ['ann', 'fr', 'ig'] })
    await db
      .insertInto('game_sessions')
      .values({ id: 'g1', owner_user_id: 'ann', game_id: 'x01', config: '{}', status: 'active' })
      .execute()
    games.set('g1', { title: 'X01', members: ['ann', 'fr', 'ig'] })

    // Friends only: DMs, no lobby or match chat (nor its line in the list, nor its pushes)
    expect((await call('fr', 'PUT', '/api/chat/dm/ann')).statusCode).toBe(200)
    expect((await call('fr', 'GET', '/api/chat/lobby/l1')).statusCode).toBe(404)
    expect((await call('fr', 'GET', '/api/chat/game/g1')).statusCode).toBe(404)
    // In-game only: the lobby and the match, no DMs, even with a friend
    expect((await call('ig', 'PUT', '/api/chat/dm/ann')).statusCode).toBe(404)
    const room = (await call('ig', 'GET', '/api/chat/lobby/l1')).json()
    expect(room).toMatchObject({ kind: 'lobby' })
    expect((await call('ig', 'GET', '/api/chat/game/g1')).statusCode).toBe(200)
    // A friend without friends' chat can't be messaged
    expect((await call('ann', 'PUT', '/api/chat/dm/ig')).json()).toMatchObject({ code: 'unavailable' })

    pushed = []
    await send('ig', room.id, 'evening all')
    expect(pushed.map(p => p.userId).sort()).toEqual(['ann', 'ig'])
    expect((await call('fr', 'GET', `/api/chat/${room.id}/messages`)).statusCode).toBe(404)
    expect((await list('fr')).map(c => c.kind)).toEqual([])
    expect((await list('ig')).map(c => c.kind)).toEqual(['lobby'])
    expect((await list('ann')).map(c => c.kind).sort()).toEqual(['lobby'])

    // A lobby invite card needs friends' chat on both sides
    await chat.postInvite({ lobbyId: 'l1', lobbyName: 'Friday darts', inviteId: 'i1', inviterId: 'ann', inviteeId: 'ig', nextGame: null })
    expect(await db.selectFrom('chat_messages').select('kind').where('kind', '=', 'invite').execute()).toEqual([])
    // Blocks and reports work with either flag
    expect((await call('ig', 'PUT', '/api/chat/blocks/fr')).statusCode).toBe(204)
  })

  it('is absent while chat is off for the caller', async () => {
    expect((await call('stranger', 'GET', '/api/chat')).statusCode).toBe(404)
  })

  it('lets friends message each other and pushes each line to both', async () => {
    const dm = await openDm('ann', 'ben')
    expect(dm.canSend).toBe(true)
    const res = await send('ann', dm.id, '  Rematch tomorrow?  ')
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ body: 'Rematch tomorrow?', kind: 'text', sender: { id: 'ann' }, clientId: expect.any(String) })
    expect(pushesTo('ben', 'chat.message')).toHaveLength(1)
    // The other tabs of the sender hear it too, but only the sender sees the client id
    expect(pushesTo('ann', 'chat.message')).toHaveLength(1)
    const toBen = pushesTo('ben', 'chat.message').at(0)?.msg
    expect(toBen?.type === 'chat.message' && toBen.message.clientId).toBeFalsy()

    expect(await list('ben')).toMatchObject([
      { id: dm.id, kind: 'dm', title: 'ann', unread: 1, canSend: true, last: { body: 'Rematch tomorrow?' } },
    ])
    expect((await list('ann'))[0].unread).toBe(0)
  })

  it('refuses a stranger, and someone whose chat is off', async () => {
    expect((await call('ann', 'PUT', '/api/chat/dm/stranger')).json()).toMatchObject({ code: 'not_friend' })
    expect((await call('ann', 'PUT', '/api/chat/dm/off')).json()).toMatchObject({ code: 'unavailable' })
    expect((await call('ann', 'PUT', '/api/chat/dm/nobody')).statusCode).toBe(404)
  })

  it('refuses friends who switched messages off', async () => {
    await db.updateTable('user').set({ chat_messages: false }).where('id', '=', 'ben').execute()
    expect((await call('ann', 'PUT', '/api/chat/dm/ben')).json()).toMatchObject({ code: 'unavailable' })
  })

  it('keeps a thread readable after an unfriending, but nobody can send into it', async () => {
    const dm = await openDm('ann', 'ben')
    await send('ann', dm.id, 'hi')
    await db.deleteFrom('friendships').where('id', '=', 'f-ann-ben').execute()
    expect((await openDm('ben', 'ann')).canSend).toBe(false)
    expect((await page('ben', dm.id)).messages).toHaveLength(1)
    expect((await send('ben', dm.id, 'hello?')).json()).toMatchObject({ code: 'not_friend' })
    expect((await list('ann'))[0].canSend).toBe(false)
  })

  it('shows Seen: reading moves the marker forward, never back, and tells both sides', async () => {
    const dm = await openDm('ann', 'ben')
    const first = (await send('ann', dm.id, 'one')).json().id
    const second = (await send('ann', dm.id, 'two')).json().id
    await call('ben', 'POST', `/api/chat/${dm.id}/read`, { messageId: second })
    await call('ben', 'POST', `/api/chat/${dm.id}/read`, { messageId: first })
    expect((await list('ben'))[0].unread).toBe(0)
    expect((await list('ann'))[0].peerReadId).toBe(second)
    expect(pushesTo('ann', 'chat.read').map(p => p.msg)).toContainEqual({
      type: 'chat.read',
      chatId: dm.id,
      userId: 'ben',
      messageId: second,
    })
  })

  it('cleans text and refuses empty and too long messages', async () => {
    const dm = await openDm('ann', 'ben')
    expect((await send('ann', dm.id, 'a\u0007b\r\n\n\n\nc')).json().body).toBe('ab\n\nc')
    expect((await send('ann', dm.id, ' \u0000 ')).statusCode).toBe(400)
    expect((await send('ann', dm.id, 'x'.repeat(CHAT_RULES.maxLength + 1))).statusCode).toBe(400)
    expect((await send('ann', dm.id, '🎯'.repeat(CHAT_RULES.maxLength))).statusCode).toBe(201)
  })

  it('returns the first message for a retried send, and pushes it once', async () => {
    const dm = await openDm('ann', 'ben')
    const a = (await send('ann', dm.id, 'hi', 'same')).json()
    const b = (await send('ann', dm.id, 'hi', 'same')).json()
    expect(b.id).toBe(a.id)
    expect(pushesTo('ben', 'chat.message')).toHaveLength(1)
  })

  it('refuses the same text twice in a row, and a flood', async () => {
    const dm = await openDm('ann', 'ben')
    await send('ann', dm.id, 'gg')
    expect((await send('ann', dm.id, 'gg')).json()).toMatchObject({ code: 'repeat' })
    clock += CHAT_RULES.repeatMs
    expect((await send('ann', dm.id, 'gg')).statusCode).toBe(201)
    for (let i = 2; i < CHAT_RULES.burst; i++) expect((await send('ann', dm.id, `n${i}`)).statusCode).toBe(201)
    expect((await send('ann', dm.id, 'one too many')).statusCode).toBe(429)
    clock += CHAT_RULES.burstMs
    expect((await send('ann', dm.id, 'later')).statusCode).toBe(201)
  })

  it('blocks DMs both ways and hides the blocked person in shared chats', async () => {
    const dm = await openDm('ann', 'ben')
    expect((await call('ann', 'PUT', '/api/chat/blocks/ben')).statusCode).toBe(204)
    expect((await send('ben', dm.id, 'hey')).json()).toMatchObject({ code: 'blocked' })
    expect((await send('ann', dm.id, 'hey')).json()).toMatchObject({ code: 'blocked' })
    expect((await call('ann', 'GET', '/api/chat/blocks')).json().users).toMatchObject([{ id: 'ben' }])

    await insertLobby(db, { id: 'l1', host_user_id: 'ann' })
    lobbies.set('l1', { name: 'Friday darts', members: ['ann', 'ben', 'cat'] })
    const room = (await call('ben', 'GET', '/api/chat/lobby/l1')).json()
    pushed = []
    await send('ben', room.id, 'evening all')
    expect(pushesTo('cat', 'chat.message')).toHaveLength(1)
    expect(pushesTo('ann', 'chat.message')).toHaveLength(0)
    expect((await page('ann', room.id)).messages).toHaveLength(0)
    expect((await page('cat', room.id)).messages).toHaveLength(1)

    await call('ann', 'DELETE', '/api/chat/blocks/ben')
    expect((await page('ann', room.id)).messages).toHaveLength(1)
  })

  it('lets only the lobby members into its chat, lists it, and lets them mute it', async () => {
    await insertLobby(db, { id: 'l1', host_user_id: 'ann' })
    lobbies.set('l1', { name: 'Friday darts', members: ['ann', 'cat', 'stranger'] })
    expect((await call('ben', 'GET', '/api/chat/lobby/l1')).statusCode).toBe(404)
    const room = (await call('cat', 'GET', '/api/chat/lobby/l1')).json()
    expect(room).toMatchObject({ kind: 'lobby', title: 'Friday darts', lobbyId: 'l1' })
    expect((await call('ben', 'GET', `/api/chat/${room.id}/messages`)).statusCode).toBe(404)
    await send('cat', room.id, 'ready when you are')
    // The stranger is a member, but chat is off for them: nothing is pushed
    expect(pushed.map(p => p.userId).sort()).toEqual(['ann', 'cat'])
    expect(await list('ann')).toMatchObject([{ id: room.id, kind: 'lobby', title: 'Friday darts', unread: 1 }])
    await call('ann', 'PUT', `/api/chat/${room.id}/mute`, { muted: true })
    expect((await list('ann'))[0].muted).toBe(true)
    // A closed lobby's chat is gone
    lobbies.delete('l1')
    expect((await send('cat', room.id, 'still there?')).statusCode).toBe(404)
  })

  it("lets a game's people chat while it runs", async () => {
    await db
      .insertInto('game_sessions')
      .values({ id: 'g1', owner_user_id: 'ann', game_id: 'x01', config: '{}', status: 'active' })
      .execute()
    games.set('g1', { title: 'X01', members: ['ann', 'ben'] })
    expect((await call('cat', 'GET', '/api/chat/game/g1')).statusCode).toBe(404)
    const room = (await call('ann', 'GET', '/api/chat/game/g1')).json()
    expect(room).toMatchObject({ kind: 'game', title: 'X01', gameId: 'g1', canSend: true })
    await send('ben', room.id, 'nice shot!')
    expect(pushesTo('ann', 'chat.message')).toHaveLength(1)
    games.delete('g1')
    expect((await call('ann', 'GET', '/api/chat/game/g1')).statusCode).toBe(404)
  })

  it('pushes typing to the others only, at most every 2 s', async () => {
    const dm = await openDm('ann', 'ben')
    await call('ann', 'POST', `/api/chat/${dm.id}/typing`)
    await call('ann', 'POST', `/api/chat/${dm.id}/typing`)
    expect(pushesTo('ben', 'chat.typing')).toHaveLength(1)
    expect(pushesTo('ann', 'chat.typing')).toHaveLength(0)
    clock += CHAT_RULES.typingMs
    await call('ann', 'POST', `/api/chat/${dm.id}/typing`)
    expect(pushesTo('ben', 'chat.typing')).toHaveLength(2)
  })

  it('runs group chats: friends only, up to 20, add, rename, leave, the last one out deletes it', async () => {
    const make = (user: string, body: object) => call(user, 'POST', '/api/chat/groups', body)
    expect((await make('ann', { name: 'Crew', userIds: ['stranger'] })).statusCode).toBe(400)
    expect((await make('ann', { name: 'Crew', userIds: ['off'] })).statusCode).toBe(400)
    expect((await make('ann', { name: ' ', userIds: ['ben'] })).statusCode).toBe(400)
    const many = Array.from({ length: CHAT_RULES.groupMax }, (_, i) => `u${i}`)
    expect((await make('ann', { name: 'Crew', userIds: many.slice(0, 19).concat('ben') })).statusCode).toBe(400)

    const res = await make('ann', { name: '  Tuesday\n crew ', userIds: ['ben'] })
    expect(res.statusCode).toBe(201)
    const group = res.json<{ id: string; kind: string; title: string; members: { id: string }[] }>()
    expect(group).toMatchObject({ kind: 'group', title: 'Tuesday crew' })
    expect(group.members.map(m => m.id)).toEqual(['ann', 'ben'])
    expect(
      pushed
        .filter(p => p.msg.type === 'chat.message')
        .map(p => p.userId)
        .sort(),
    ).toEqual(['ann', 'ben'])

    // ben may add only his own friends: cat is ann's
    expect((await call('ben', 'POST', `/api/chat/${group.id}/members`, { userIds: ['cat'] })).statusCode).toBe(400)
    expect((await call('ann', 'POST', `/api/chat/${group.id}/members`, { userIds: ['cat', 'ben'] })).statusCode).toBe(204)
    const added = (await call('cat', 'GET', `/api/chat/${group.id}/messages`)).json<{ messages: { kind: string; data?: object }[] }>()
    expect(added.messages.at(-1)).toMatchObject({ kind: 'system', data: { event: 'added', userId: 'cat', byName: 'ann' } })

    expect((await send('ben', group.id, 'who is in?')).statusCode).toBe(201)
    const listed = (await call('cat', 'GET', '/api/chat')).json<{ chats: { id: string; unread: number; members: unknown[] }[] }>()
    // Added later: "ann added cat" and ben's line, not what came before
    expect(listed.chats.find(c => c.id === group.id)).toMatchObject({ unread: 2 })
    expect(listed.chats.find(c => c.id === group.id)?.members).toHaveLength(3)
    expect((await call('stranger', 'GET', `/api/chat/${group.id}/messages`)).statusCode).toBe(404)
    expect((await call('fr', 'GET', `/api/chat/${group.id}/messages`)).statusCode).toBe(404)

    expect(
      (await app.inject({ method: 'PATCH', url: `/api/chat/${group.id}`, payload: { name: 'Club' }, headers: { 'x-user': 'cat' } }))
        .statusCode,
    ).toBe(204)
    expect(
      (await call('ben', 'GET', '/api/chat')).json<{ chats: { id: string; title: string }[] }>().chats.find(c => c.id === group.id)?.title,
    ).toBe('Club')

    expect((await call('cat', 'DELETE', `/api/chat/${group.id}/members/me`)).statusCode).toBe(204)
    expect((await call('cat', 'GET', `/api/chat/${group.id}/messages`)).statusCode).toBe(404)
    const lines = (await call('ann', 'GET', `/api/chat/${group.id}/messages`)).json<{ messages: { data?: object }[] }>()
    expect(lines.messages.at(-1)).toMatchObject({ data: { event: 'left', userId: 'cat' } })
    await call('ben', 'DELETE', `/api/chat/${group.id}/members/me`)
    await call('ann', 'DELETE', `/api/chat/${group.id}/members/me`)
    expect(await db.selectFrom('chat_conversations').select('id').where('id', '=', group.id).executeTakeFirst()).toBeUndefined()
  })

  it('shares a finished game the sender played, or one of its legs, into a DM or group, and nothing else', async () => {
    const dm = await openDm('ann', 'ben')
    await db
      .insertInto('game_sessions')
      .values([
        { id: 'played', owner_user_id: 'ann', game_id: 'x01', config: '{"startScore":101}', status: 'finished', finished_at: new Date() },
        { id: 'running', owner_user_id: 'ann', game_id: 'x01', config: '{}', status: 'active' },
      ])
      .execute()
    await db
      .insertInto('game_players')
      .values([
        ...['played', 'running'].map(id => ({
          session_id: id,
          seat: 0,
          name: 'ann',
          user_id: 'ann',
          placement: 1,
          stats: '{"legsWon":1,"average":75.5}',
        })),
        { session_id: 'played', seat: 1, name: 'Pia', user_id: null, placement: 2, stats: '{"legsWon":0,"average":40}' },
      ])
      .execute()
    const dart = (x: number) => ({
      index: 0,
      segment: { bed: 'single', number: 20 },
      coords: { x, y: 0.5 },
      source: 'manual',
      corrected: false,
      thrownAt: new Date().toISOString(),
    })
    const visit = (n: number, seat: number, scored: number, darts: number) => ({
      visit: n,
      seat,
      committedAt: new Date().toISOString(),
      darts: Array.from({ length: darts }, () => dart(0.1)),
      scored,
      remaining: 0,
      bust: false,
    })
    const detail = {
      mode: 'x01',
      legs: [{ leg: 0, starter: 0, winner: 0, visits: [visit(0, 0, 60, 3), visit(1, 1, 26, 3), visit(2, 0, 41, 2)] }],
    }
    await db
      .insertInto('game_details')
      .values({ session_id: 'played', version: `${x01Module.version}.${DETAIL_VERSION}`, detail: JSON.stringify(detail), stats: '{}' })
      .execute()
    const share = (gameId: string, chatId = dm.id, leg?: number) =>
      call('ann', 'POST', `/api/chat/${chatId}/messages`, { clientId: `s-${gameId}-${chatId}-${leg}`, gameId, leg })

    expect(await getViewableGame(db, 'played', 'ben')).toBeUndefined()
    expect((await share('played')).json()).toMatchObject({
      kind: 'share',
      body: '',
      data: {
        gameId: 'played',
        status: 'ok',
        preview: {
          mode: 'x01',
          config: { startScore: 101 },
          seat: 0,
          players: [
            { name: 'ann', placement: 1, legsWon: 1, average: 75.5 },
            { name: 'Pia', placement: 2 },
          ],
        },
      },
    })
    expect((await share('played', dm.id, 0)).json()).toMatchObject({
      data: { leg: 0, preview: { leg: { index: 0, winner: 0, darts: 5, average: expect.closeTo(60.6, 5), checkout: 41 } } },
    })
    expect((await share('played', dm.id, 0)).json().data.preview.leg.coords).toHaveLength(5)
    expect((await share('played', dm.id, 3)).statusCode).toBe(400)
    expect((await share('running')).statusCode).toBe(400)
    expect((await call('ann', 'POST', `/api/chat/${dm.id}/messages`, { clientId: 'leg-only', text: 'hi', leg: 0 })).statusCode).toBe(400)
    // The friend may open what was shared with them, nobody else
    expect(await getViewableGame(db, 'played', 'ben')).toMatchObject({ id: 'played' })
    expect(await getViewableGame(db, 'played', 'cat')).toBeUndefined()
    // A group's members may open it too, while they are in it
    const group = (await call('ann', 'POST', '/api/chat/groups', { name: 'Crew', userIds: ['cat'] })).json<{ id: string }>()
    expect((await share('played', group.id)).statusCode).toBe(201)
    expect(await getViewableGame(db, 'played', 'cat')).toMatchObject({ id: 'played' })
    await call('cat', 'DELETE', `/api/chat/${group.id}/members/me`)
    expect(await getViewableGame(db, 'played', 'cat')).toBeUndefined()
    // Not into a lobby's chat: its members could not open it
    await insertLobby(db, { id: 'l1', host_user_id: 'ann' })
    lobbies.set('l1', { name: 'Friday darts', members: ['ann', 'cat'] })
    const room = (await call('ann', 'GET', '/api/chat/lobby/l1')).json()
    expect((await share('played', room.id)).statusCode).toBe(400)
    // Read later: an invalidated game says so, a deleted one is gone
    const status = async () =>
      (await call('ben', 'GET', `/api/chat/${dm.id}/messages`)).json<{ messages: { data?: { status?: string } }[] }>().messages[0].data
        ?.status
    await db.updateTable('game_sessions').set({ invalidated_at: new Date() }).where('id', '=', 'played').execute()
    expect(await status()).toBe('invalidated')
    await db.deleteFrom('game_sessions').where('id', '=', 'played').execute()
    expect(await status()).toBe('gone')
  })

  it("shows a lobby invite in the friends' DM and marks it once they joined", async () => {
    await insertLobby(db, { id: 'l1', host_user_id: 'ann' })
    const invite = {
      lobbyId: 'l1',
      lobbyName: 'Friday darts',
      inviteId: 'i1',
      inviterId: 'ann',
      nextGame: { gameId: 'x01', config: { startScore: 501 } },
    }
    await chat.postInvite({ ...invite, inviteeId: 'ben' })
    await chat.postInvite({ ...invite, inviteId: 'i2', inviteeId: 'stranger' })
    const dm = await openDm('ben', 'ann')
    const [card] = (await page('ben', dm.id)).messages
    expect(card).toMatchObject({
      kind: 'invite',
      sender: { id: 'ann' },
      data: { lobbyId: 'l1', inviteId: 'i1', inviteeId: 'ben', name: 'Friday darts', mode: 'x01', config: { startScore: 501 } },
    })
    expect(pushesTo('ben', 'chat.message')).toHaveLength(1)
    // Not a friend: no DM, no card
    expect(await db.selectFrom('chat_messages').select('id').execute()).toHaveLength(1)

    pushed = []
    await chat.joined('l1', 'ben')
    const after = (await page('ben', dm.id)).messages[0]
    expect(after.id).toBe(card.id)
    expect(Date.parse(after.data.joinedAt)).not.toBeNaN()
    expect(pushesTo('ann', 'chat.message')).toHaveLength(1)
    await chat.joined('l1', 'ben')
    expect(pushesTo('ann', 'chat.message')).toHaveLength(1)
  })

  it('takes reports to the moderators, who remove the line or dismiss the report', async () => {
    const dm = await openDm('ann', 'ben')
    await send('ann', dm.id, 'before')
    const bad = (await send('ben', dm.id, 'something nasty')).json().id
    await send('ann', dm.id, 'after')
    expect((await call('ben', 'POST', `/api/chat/messages/${bad}/report`, { reason: 'mine' })).statusCode).toBe(400)
    expect((await call('cat', 'POST', `/api/chat/messages/${bad}/report`, { reason: 'not my chat' })).statusCode).toBe(404)
    expect((await call('ann', 'POST', `/api/chat/messages/${bad}/report`, { reason: 'rude' })).statusCode).toBe(204)
    expect((await call('ann', 'POST', `/api/chat/messages/${bad}/report`, { reason: 'again' })).statusCode).toBe(204)

    expect((await call('ben', 'GET', '/api/admin/chat/reports')).statusCode).toBe(403)
    const [report, ...more] = (await call('mod', 'GET', '/api/admin/chat/reports')).json().reports
    expect(more).toHaveLength(0)
    expect(report).toMatchObject({
      reason: 'rude',
      reporter: { id: 'ann' },
      message: { id: bad, body: 'something nasty' },
      chat: { kind: 'dm', title: 'ann & ben' },
    })
    expect(report.context.map((m: { body: string }) => m.body)).toEqual(['before', 'something nasty', 'after'])

    pushed = []
    expect((await call('mod', 'POST', `/api/admin/chat/messages/${bad}/remove`)).statusCode).toBe(204)
    expect((await page('ann', dm.id)).messages[1]).toMatchObject({ id: bad, body: '', removed: true })
    expect(pushesTo('ann', 'chat.removed')).toHaveLength(1)
    expect((await call('mod', 'GET', '/api/admin/chat/reports')).json().reports).toEqual([])
    const audit = await db.selectFrom('admin_audit').select(['action', 'target']).execute()
    expect(audit).toEqual([{ action: 'chat.remove', target: bad }])

    const other = (await send('ben', dm.id, 'meh')).json().id
    await call('ann', 'POST', `/api/chat/messages/${other}/report`, { reason: 'meh' })
    const [open] = (await call('mod', 'GET', '/api/admin/chat/reports')).json().reports
    expect((await call('mod', 'POST', `/api/admin/chat/reports/${open.id}/dismiss`)).statusCode).toBe(204)
    expect((await call('mod', 'POST', `/api/admin/chat/reports/${open.id}/dismiss`)).statusCode).toBe(404)
    expect((await page('ann', dm.id)).messages.at(-1)).toMatchObject({ body: 'meh', removed: false })
  })

  it('prunes old DMs, old match chats and closed lobbies, keeping lines under an open report', async () => {
    const dm = await openDm('ann', 'ben')
    const old = (await send('ann', dm.id, 'old')).json().id
    const reported = (await send('ben', dm.id, 'old and reported')).json().id
    await send('ann', dm.id, 'new')
    await call('ann', 'POST', `/api/chat/messages/${reported}/report`, { reason: 'rude' })
    await insertLobby(db, { id: 'l1', host_user_id: 'ann', closed_at: new Date(Date.now() - 2 * 3600_000) })
    lobbies.set('l1', { name: 'Old lobby', members: ['ann', 'ben'] })
    const room = (await call('ann', 'GET', '/api/chat/lobby/l1')).json()
    await send('ann', room.id, 'bye')
    const longAgo = new Date(Date.now() - CHAT_RULES.dmKeepMs - 1000)
    await db.updateTable('chat_messages').set({ created_at: longAgo }).where('id', 'in', [old, reported]).execute()

    // Empty and over an hour old, but the lobby is open and the game runs: both stay
    await insertLobby(db, { id: 'open', host_user_id: 'ann' })
    lobbies.set('open', { name: 'Still open', members: ['ann', 'ben'] })
    const openRoom = (await call('ann', 'GET', '/api/chat/lobby/open')).json()
    await db
      .insertInto('game_sessions')
      .values({ id: 'g1', owner_user_id: 'ann', game_id: 'x01', config: '{}', status: 'active' })
      .execute()
    games.set('g1', { title: 'X01', members: ['ann', 'ben'] })
    const gameRoom = (await call('ann', 'GET', '/api/chat/game/g1')).json()
    await call('ann', 'PUT', `/api/chat/${openRoom.id}/mute`, { muted: true })
    await db.updateTable('chat_conversations').set({ created_at: longAgo }).execute()

    await pruneChats(db, new Date())
    const left = await db.selectFrom('chat_messages').select('body').orderBy('id').execute()
    expect(left.map(m => m.body)).toEqual(['old and reported', 'new'])
    const kept = await db.selectFrom('chat_conversations').select('id').orderBy('id').execute()
    expect(kept.map(c => c.id).sort()).toEqual([dm.id, openRoom.id, gameRoom.id].sort())
    const mute = await db
      .selectFrom('chat_reads')
      .select('muted')
      .where('conversation_id', '=', openRoom.id)
      .where('user_id', '=', 'ann')
      .executeTakeFirst()
    expect(mute?.muted).toBe(true)
    expect((await send('ben', openRoom.id, 'still here')).statusCode).toBe(201)

    // Once the game is over its empty chat goes too
    await db.updateTable('game_sessions').set({ status: 'finished' }).where('id', '=', 'g1').execute()
    await pruneChats(db, new Date())
    expect((await db.selectFrom('chat_conversations').select('id').execute()).map(c => c.id)).not.toContain(gameRoom.id)
  })

  it("takes a deleted account's messages, reports and blocks with it", async () => {
    const dm = await openDm('ann', 'ben')
    await send('ben', dm.id, 'hi')
    await call('ann', 'PUT', '/api/chat/blocks/cat')
    await db.deleteFrom('user').where('id', '=', 'ann').execute()
    expect(await db.selectFrom('chat_conversations').select('id').execute()).toEqual([])
    expect(await db.selectFrom('chat_messages').select('id').execute()).toEqual([])
    expect(await db.selectFrom('chat_blocks').select('user_id').execute()).toEqual([])
  })
})
