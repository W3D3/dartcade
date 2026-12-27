import { describe, it, expect, beforeAll, afterEach } from 'vitest'
import {
  contextFor,
  currentOverrides,
  evaluateAll,
  envFlagValues,
  flagEnabled,
  flagNumber,
  modeAvailable,
  modeFlag,
  setupFlags,
  setOverrides,
  envFlagsOn,
} from './index.js'

const admin = { id: 'a', email: 'boss@x', role: 'admin' }
const player = { id: 'p', email: 'p@x', role: null }
const other = { id: 'o', email: 'o@x', role: null }
const moderator = { id: 'm', email: 'm@x', role: 'moderator' }

describe('flags', () => {
  beforeAll(() => setupFlags(new Set()))
  afterEach(() => setOverrides(new Map()))

  it('turns Minigolf on for everyone, and the player course editor for admins only', async () => {
    expect(await flagEnabled('gamemode.minigolf.enabled', admin)).toBe(true)
    expect(await flagEnabled('gamemode.minigolf.enabled', player)).toBe(true)
    expect(await flagEnabled('gamemode.minigolf.enabled', null)).toBe(true)
    expect(await flagEnabled('minigolf.userCourses.enabled', admin)).toBe(true)
    expect(await flagEnabled('minigolf.userCourses.enabled', player)).toBe(false)
  })

  it('never lets a lobby, the Play page or POST /api/sessions pick a mode with its own start (a mission)', async () => {
    expect(await modeAvailable('mission', admin)).toBe(false)
    expect(await modeAvailable('x01', player)).toBe(true)
  })

  it('turns a flag on for everyone with FLAGS_ON', async () => {
    await setupFlags(new Set(['gamemode.minigolf.enabled']))
    expect(await flagEnabled('gamemode.minigolf.enabled', player)).toBe(true)
    expect(await flagEnabled('gamemode.minigolf.enabled', null)).toBe(true)
    await setupFlags(new Set())
  })

  it('turns Home on for everyone, unless an admin overrides it off', async () => {
    expect(await flagEnabled('home.enabled', player)).toBe(true)
    expect(await flagEnabled('home.enabled', null)).toBe(true)
    await setOverrides(new Map([['home.enabled', { mode: 'off', userIds: [] }]]))
    expect(await flagEnabled('home.enabled', player)).toBe(false)
  })

  it('turns matchmaking on for admins only', async () => {
    expect(await flagEnabled('matchmaking.enabled', admin)).toBe(true)
    expect(await flagEnabled('matchmaking.enabled', player)).toBe(false)
  })

  it('turns tournaments on for admins, and creating community ones for moderators and admins', async () => {
    expect(await flagEnabled('tournaments.enabled', admin)).toBe(true)
    expect(await flagEnabled('tournaments.enabled', moderator)).toBe(false)
    expect(await flagEnabled('tournaments.enabled', player)).toBe(false)
    expect(await flagEnabled('tournaments.community.enabled', admin)).toBe(true)
    expect(await flagEnabled('tournaments.community.enabled', moderator)).toBe(true)
    expect(await flagEnabled('tournaments.community.enabled', player)).toBe(false)
    expect(await flagEnabled('tournaments.community.enabled', null)).toBe(false)
  })

  it('reads FLAGS_ON from the environment', () => {
    process.env.FLAGS_ON = ' gamemode.minigolf.enabled , other '
    expect([...envFlagsOn()]).toEqual(['gamemode.minigolf.enabled', 'other'])
    delete process.env.FLAGS_ON
  })

  it('gives the ranked time limit 120 s a visit and a 5 min reserve, unless FLAG_VALUES sets them', async () => {
    expect(await flagNumber('matchmaking.visitSeconds', 0, player)).toBe(120)
    expect(await flagNumber('matchmaking.reserveSeconds', 0, null)).toBe(300)
    await setupFlags(new Set(), new Map([['matchmaking.visitSeconds', 45]]))
    expect(await flagNumber('matchmaking.visitSeconds', 0, player)).toBe(45)
    expect(await flagNumber('matchmaking.reserveSeconds', 0, player)).toBe(300)
    await setupFlags(new Set())
  })

  it('reads FLAG_VALUES from the environment and refuses a bad entry', () => {
    process.env.FLAG_VALUES = ' matchmaking.visitSeconds = 45 ,matchmaking.reserveSeconds=120'
    expect([...envFlagValues()]).toEqual([
      ['matchmaking.visitSeconds', 45],
      ['matchmaking.reserveSeconds', 120],
    ])
    for (const bad of [
      'matchmaking.visitSeconds=soon',
      'matchmaking.enabled=1',
      'nope=3',
      'matchmaking.visitSeconds=',
      'matchmaking.visitSeconds',
    ]) {
      process.env.FLAG_VALUES = bad
      expect(() => envFlagValues()).toThrow('FLAG_VALUES')
    }
    delete process.env.FLAG_VALUES
  })

  it('builds the context from the user, an anonymous one signed out', () => {
    expect(contextFor(admin)).toEqual({ targetingKey: 'a', email: 'boss@x', admin: true, moderator: true })
    expect(contextFor(moderator)).toEqual({ targetingKey: 'm', email: 'm@x', admin: false, moderator: true })
    expect(contextFor(null)).toEqual({ targetingKey: 'anonymous' })
  })

  it('evaluates every flag', async () => {
    expect(await evaluateAll(admin)).toEqual([
      { key: 'home.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'tournaments.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'tournaments.community.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'gamemode.minigolf.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'minigolf.userCourses.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'minigolf.ratings.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'gamemode.p121.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'gamemode.catch40.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'gamemode.hilo.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'gamemode.cricket.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'gamemode.shanghai.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'gamemode.bobs27.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'gamemode.soccer.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'gamemode.killer.enabled', value: false, reason: 'TARGETING_MATCH', variant: 'off' },
      { key: 'gamemode.defuse.enabled', value: false, reason: 'TARGETING_MATCH', variant: 'off' },
      { key: 'defuse.time.easy', value: 375, reason: 'STATIC', variant: 'default' },
      { key: 'defuse.time.normal', value: 540, reason: 'STATIC', variant: 'default' },
      { key: 'defuse.time.medium', value: 450, reason: 'STATIC', variant: 'default' },
      { key: 'defuse.time.hard', value: 465, reason: 'STATIC', variant: 'default' },
      { key: 'defuse.time.extreme', value: 540, reason: 'STATIC', variant: 'default' },
      { key: 'gamemode.dungeon.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'missions.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'missions.sets.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'create.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'auth.passkeys.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'matchmaking.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'achievements.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'guestClaims.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'chat.friends.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'chat.ingame.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'support.badge.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'winsounds.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'webhooks.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'lobby.handicap.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'progression.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'progression.manualDarts', value: false, reason: 'TARGETING_MATCH', variant: 'off' },
      { key: 'progression.seasons.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'sounds.anyPack', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'lights.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'detection.collect.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'detection.collect.boardmanager.enabled', value: false, reason: 'TARGETING_MATCH', variant: 'off' },
      { key: 'coach.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'coach.live.enabled', value: false, reason: 'TARGETING_MATCH', variant: 'off' },
      { key: 'coach.debug.enabled', value: false, reason: 'TARGETING_MATCH', variant: 'off' },
      { key: 'stats.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'bigscreen.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'boards.vision.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'bridge.channels.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'boards.sharing.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'watch.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'caller.autodartsImport', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'caller.packDetails', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'avatar.upload.enabled', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'matchmaking.manualEntry', value: true, reason: 'TARGETING_MATCH', variant: 'on' },
      { key: 'matchmaking.visitSeconds', value: 120, reason: 'STATIC', variant: 'default' },
      { key: 'matchmaking.acceptSeconds', value: 60, reason: 'STATIC', variant: 'default' },
      { key: 'matchmaking.reserveSeconds', value: 300, reason: 'STATIC', variant: 'default' },
      { key: 'lobby.idleMinutes.solo', value: 10, reason: 'STATIC', variant: 'default' },
      { key: 'lobby.idleMinutes.shared', value: 20, reason: 'STATIC', variant: 'default' },
    ])
  })

  it('knows which modes have a flag', () => {
    expect(modeFlag('minigolf')).toBe('gamemode.minigolf.enabled')
    expect(modeFlag('x01')).toBeNull()
  })

  describe('overrides', () => {
    const key = 'lights.enabled' // admins-only by default, so 'off' and 'admins' modes change nothing observable but the rule

    it('off: nobody, admin included', async () => {
      await setOverrides(new Map([[key, { mode: 'off', userIds: [] }]]))
      expect(await flagEnabled(key, admin)).toBe(false)
      expect(await flagEnabled(key, player)).toBe(false)
      expect(await flagEnabled(key, null)).toBe(false)
    })

    it('admins: only ctx.admin === true', async () => {
      await setOverrides(new Map([[key, { mode: 'admins', userIds: [] }]]))
      expect(await flagEnabled(key, admin)).toBe(true)
      expect(await flagEnabled(key, player)).toBe(false)
      expect(await flagEnabled(key, null)).toBe(false)
    })

    it('users: admins and the listed users, nobody else', async () => {
      await setOverrides(new Map([[key, { mode: 'users', userIds: [player.id] }]]))
      expect(await flagEnabled(key, admin)).toBe(true)
      expect(await flagEnabled(key, player)).toBe(true)
      expect(await flagEnabled(key, other)).toBe(false)
      expect(await flagEnabled(key, null)).toBe(false)
    })

    it('users mode ignores an id nobody has (a deleted user) rather than matching anyone', async () => {
      await setOverrides(new Map([[key, { mode: 'users', userIds: ['long-gone'] }]]))
      expect(await flagEnabled(key, player)).toBe(false)
      expect(await flagEnabled(key, other)).toBe(false)
    })

    it('on: everyone, signed out too', async () => {
      await setOverrides(new Map([[key, { mode: 'on', userIds: [] }]]))
      expect(await flagEnabled(key, player)).toBe(true)
      expect(await flagEnabled(key, null)).toBe(true)
    })

    it('a number override wins over FLAG_VALUES', async () => {
      await setupFlags(new Set(), new Map([['matchmaking.visitSeconds', 45]]))
      await setOverrides(new Map([['matchmaking.visitSeconds', { number: 90 }]]))
      expect(await flagNumber('matchmaking.visitSeconds', 0, player)).toBe(90)
      await setupFlags(new Set())
    })

    it('setOverrides(new Map()) returns to defaults, with and without FLAGS_ON', async () => {
      await setOverrides(new Map([[key, { mode: 'on', userIds: [] }]]))
      await setOverrides(new Map())
      expect(await flagEnabled(key, player)).toBe(false)

      await setupFlags(new Set([key]))
      await setOverrides(new Map([[key, { mode: 'off', userIds: [] }]]))
      await setOverrides(new Map())
      expect(await flagEnabled(key, player)).toBe(true)
      await setupFlags(new Set())
    })

    it('setupFlags after setOverrides keeps the overrides', async () => {
      await setOverrides(new Map([[key, { mode: 'on', userIds: [] }]]))
      await setupFlags(new Set())
      expect(await flagEnabled(key, player)).toBe(true)
      expect(currentOverrides().get(key)).toEqual({ mode: 'on', userIds: [] })
    })
  })
})
