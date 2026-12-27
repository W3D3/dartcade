import '../test/authByHeader.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql, type Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { openTestSchema } from '../db/testSchema.js'
import { setupFlags } from '../flags/index.js'
import { findControllableBoard, findUsableBoard } from '../boards/own.js'
import { seatedInOpenLobby } from '../db/lobbies.js'
import { FriendsService } from '../friends/service.js'
import { LobbyHub } from '../lobby/hub.js'
import { insertBoard, insertLobby, insertUsers } from '../test/fixtures.js'
import { createFastify } from './fastify.js'
import { boardSharesApiPlugin } from './boardShares.js'

describe.skipIf(!process.env.TEST_DATABASE_URL)('board sharing', () => {
  let db: Kysely<Database>
  let close: () => Promise<void>
  let ended: string[]

  beforeAll(async () => {
    ;({ db, close } = await openTestSchema('board_shares_api_test'))
    await setupFlags(new Set())
  })
  beforeEach(async () => {
    await sql`TRUNCATE "user" CASCADE`.execute(db)
    ended = []
    // Admins have boards.sharing.enabled by default; `off` is a friend without it, `stranger` no friend
    await insertUsers(db, [...['chris', 'lena', 'max', 'stranger'].map(id => ({ id, role: 'admin' })), 'off'])
    for (const f of ['lena', 'max', 'off'])
      await db
        .insertInto('friendships')
        .values({ id: `f-${f}`, requester_id: 'chris', addressee_id: f, status: 'accepted' })
        .execute()
    await insertBoard(db, { id: 'garage', owner_user_id: 'chris', name: 'Garage' })
  })
  afterAll(async () => close())

  const call = (user: string, method: 'GET' | 'PUT' | 'DELETE', url: string) => {
    const app = createFastify()
    app.register(boardSharesApiPlugin, {
      db,
      shareEnded: userId => {
        ended.push(userId)
        return Promise.resolve()
      },
    })
    return app.inject({ method, url, headers: { 'x-user': user } })
  }
  const share = (user: string, friend: string, board = 'garage') => call(user, 'PUT', `/api/boards/${board}/shares/${friend}`)
  const sharedWith = async (user: string) => (await call(user, 'GET', '/api/boards/shared')).json<{ boards: { id: string }[] }>().boards
  const usable = async (user: string) => 'board' in (await findUsableBoard(db, 'garage', user))

  it('the owner shares with a friend, who then sees and may use the board', async () => {
    expect((await share('chris', 'lena')).statusCode).toBe(204)
    expect((await share('chris', 'lena')).statusCode).toBe(204)
    expect((await call('chris', 'GET', '/api/boards/garage/shares')).json().shares).toEqual([
      { userId: 'lena', name: 'lena', sharedAt: expect.any(String) },
    ])
    expect(await sharedWith('lena')).toEqual([
      { id: 'garage', name: 'Garage', online: false, bmReachable: null, detectionSource: null, ownerId: 'chris', ownerName: 'chris' },
    ])
    expect(await usable('lena')).toBe(true)
    expect(await usable('chris')).toBe(true)
    expect(await usable('max')).toBe(false)
  })

  it('only the owner manages the shares, and only with friends', async () => {
    expect((await share('chris', 'stranger')).statusCode).toBe(400)
    await share('chris', 'lena')
    expect((await share('lena', 'max')).statusCode).toBe(403)
    expect((await call('lena', 'GET', '/api/boards/garage/shares')).statusCode).toBe(403)
    expect((await call('lena', 'DELETE', '/api/boards/garage/shares/max')).statusCode).toBe(403)
    expect((await share('chris', 'lena', 'nope')).statusCode).toBe(404)
  })

  it('the owner revokes and the friend leaves; either way the board is gone for the friend', async () => {
    await share('chris', 'lena')
    await share('chris', 'max')
    expect((await call('chris', 'DELETE', '/api/boards/garage/shares/lena')).statusCode).toBe(204)
    expect(await usable('lena')).toBe(false)
    expect((await call('chris', 'DELETE', '/api/boards/garage/shares/lena')).statusCode).toBe(404)
    expect((await call('max', 'DELETE', '/api/boards/garage/shares/max')).statusCode).toBe(204)
    expect(await sharedWith('max')).toEqual([])
    expect(ended).toEqual(['lena', 'max'])
  })

  it('unfriending ends the share for good, a chat block while it lasts', async () => {
    await share('chris', 'lena')
    await share('chris', 'max')
    const friends = new FriendsService({ db, hub: new LobbyHub(), gameOf: () => null, debounceMs: 5, graceMs: 20 })
    await friends.remove('lena', 'chris')
    await friends.flush()
    await friends.close()
    expect(await db.selectFrom('board_shares').select('user_id').execute()).toEqual([{ user_id: 'max' }])
    expect(await usable('lena')).toBe(false)

    await db.insertInto('chat_blocks').values({ user_id: 'max', blocked_user_id: 'chris' }).execute()
    expect(await usable('max')).toBe(false)
    expect(await sharedWith('max')).toEqual([])
    await db.deleteFrom('chat_blocks').execute()
    expect(await usable('max')).toBe(true)
  })

  it("runs the board's commands only while seated at it in an open lobby, and only while the share lasts", async () => {
    const controls = async (user: string) =>
      'board' in (await findControllableBoard(db, 'garage', user, (board, u) => seatedInOpenLobby(db, board, u)))
    await insertLobby(db, { id: 'lob', host_user_id: 'lena' })
    const seat = (user: string, board: string | null) =>
      db
        .insertInto('lobby_people')
        .values({ id: `p-${user}`, lobby_id: 'lob', user_id: user, added_by_user_id: user, name: user, board_id: board, position: 0 })
        .execute()
    await share('chris', 'lena')
    await share('chris', 'max')
    expect(await controls('chris')).toBe(true)
    expect(await controls('lena')).toBe(false)
    await seat('lena', 'garage')
    await seat('stranger', 'garage')
    await seat('max', null)
    expect(await controls('lena')).toBe(true)
    expect(await controls('stranger')).toBe(false)
    expect(await controls('max')).toBe(false)

    await db.updateTable('lobbies').set({ closed_at: new Date() }).execute()
    expect(await controls('lena')).toBe(false)
    await db.updateTable('lobbies').set({ closed_at: null }).execute()
    await call('chris', 'DELETE', '/api/boards/garage/shares/lena')
    expect(await controls('lena')).toBe(false)
  })

  it('without boards.sharing.enabled there is nothing to share or use', async () => {
    await share('chris', 'off')
    expect((await call('off', 'GET', '/api/boards/shared')).statusCode).toBe(404)
    expect(await usable('off')).toBe(false)
    await insertBoard(db, { id: 'offs', owner_user_id: 'off', name: 'Off' })
    expect((await share('off', 'chris', 'offs')).statusCode).toBe(404)
  })
})
