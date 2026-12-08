import { join, dirname } from 'path'
import { createChatService } from './chat/create.js'
import { flagEnabled, flagNumber, loadFlagUser, modeAvailable, setOverrides } from './flags/index.js'
import { loadOverrides } from './db/flagOverrides.js'
import { fileURLToPath } from 'url'
import { db, takeInstanceLock, url as dbUrl } from './db/index.js'
import { deletePairingCodesExpiredBefore, runMigrations } from './db/queries.js'
import { pruneActivity } from './db/activity.js'
import { pruneChats } from './db/chat.js'
import { pruneSupporters } from './db/supporters.js'
import { listOfficialCourses, publishedCourse, publishedOfficialHoles, seedOfficialCourses } from './db/minigolfCourses.js'
import { setPresetTimes } from './games/defusePresetTimes.js'
import { PRESET_TIME_FLAGS, PRESETS, resolvePresetTime } from './shared/defuse.js'
import { setCourseSource } from './games/minigolfCourseSource.js'
import { setDungeonContent } from './games/dungeonContent.js'
import { savedContent } from './db/dungeonContent.js'
import { resolveContent } from './shared/dungeon/content/overrides.js'
import { SessionEngine, createEngineStore, type GameEndedConsumer } from './session/engine.js'
import { browserConnections, forgetSession, pushNotice, pushSnapshot } from './browser-gw/handler.js'
import { seedDev } from './auth/seed.js'
import { bootstrapAdmin } from './auth/bootstrap.js'
import { discordConfig, mailConfig } from './auth/index.js'
import { setAccountCleanup, cleanUpAccount } from './auth/cleanup.js'
import { buildApp } from './app.js'
import { log, warn } from './log.js'
import { gamesFinished, gamesStarted, lightsBoardResets, registerGauges } from './telemetry/metrics.js'
import { withSpan } from './telemetry/trace.js'
import { every } from './periodic.js'
import { recordOnline, rollUpOnline, SAMPLE_EVERY_MS } from './db/onlineSamples.js'
import { LobbyHub } from './lobby/hub.js'
import { LobbyService } from './lobby/service.js'
import { bridgeConnections } from './bridge-gw/connections.js'
import { boardOwner, getBoardProfile, getLightReset, getLightsEnabled, listWledDevices } from './db/lights.js'
import { boardInOpenLobby } from './db/lobbies.js'
import { handOverTournamentsOf, withdrawEntriesOf } from './db/tournamentAccount.js'
import { releaseTeamsOf } from './db/teams.js'
import { LightsService } from './lights/service.js'
import { WebhooksService } from './webhooks/service.js'
import { sendRemote } from './webhooks/remote.js'
import { pruneDeliveries } from './db/webhooks.js'
import { BoardResetter } from './lights/reset.js'
import { BigScreenService } from './bigscreen/service.js'
import { askBoard, BM_TIMEOUT_MS, boardStatus } from './boards/bmState.js'
import { autoStartBoards } from './boards/autoStart.js'
import { resetBoardOnNext } from './boards/resetOnNext.js'
import { getBoardWithOwnerPrefs } from './db/queries.js'
import { FriendsService } from './friends/service.js'
import { MatchmakingService } from './matchmaking/service.js'
import { TournamentService } from './tournaments/service.js'
import { MissionService } from './missions/service.js'
import { DungeonXpService } from './dungeon/service.js'
import type { XpGainedMessage } from './schema/lobby-ws.js'
import { seatedGame } from './friends/status.js'
import { initPhysics3d } from './shared/minigolf/3d/physics3d.js'
import { closePool, warmPool } from './games/minigolfPool.js'
import { ProgressionService } from './progression/service.js'
import { AchievementsService } from './achievements/service.js'
import { getFinishedGame } from './db/history.js'
import { gameDetailBody } from './api/games.js'
import { backfillCoachLegs, buildCoachLegs } from './coach/store.js'
import { backfillX01Legs, storeX01Legs } from './stats/x01LegRows.js'
import { SampleCollector, collectFlagsOn, maxSampleBytes } from './detection/collector.js'
import { boardShares, insertSample, pruneSamples } from './db/dartSamples.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

const PORT = parseInt(process.env.PORT ?? '3000', 10)

// shortcut: lobby start serialization, one game per user/lobby/board and presence live in this
// process's memory, so one backend per database; move them to Postgres before running replicas
if (!(await takeInstanceLock(dbUrl))) {
  log.error('Another dartcade backend is already running on this database. Stop it first: only one may run at a time.')
  process.exit(1)
}
// A crash is one JSON line with its stack, like every other error, before the process goes
process.on('uncaughtException', err => {
  log.fatal({ err }, 'uncaught exception, exiting')
  process.exit(1)
})
process.on('unhandledRejection', err => {
  log.fatal({ err }, 'unhandled rejection, exiting')
  process.exit(1)
})
log.info(
  {
    version: process.env.APP_VERSION ?? 'dev',
    commit: process.env.APP_COMMIT,
    node: process.version,
    mail: Boolean(mailConfig.smtpUrl),
    emailVerification: mailConfig.verification,
    discord: Boolean(discordConfig),
  },
  'backend starting',
)

// Rapier's WASM: Minigolf's 3D shots are simulated synchronously, from the rebuild below on
await initPhysics3d()
warmPool()
await runMigrations(db)
await seedOfficialCourses(db)
setCourseSource({
  course: id => publishedCourse(db, id),
  officialHoles: () => publishedOfficialHoles(db),
  // Official only; the picker's group for user courses is part C
  officialCourses: async () => (await listOfficialCourses(db)).flatMap(c => (c.published ? [{ id: c.id, name: c.published.name }] : [])),
})
const presetTime = (preset: keyof typeof PRESETS) => async () =>
  resolvePresetTime(preset, await flagNumber(PRESET_TIME_FLAGS[preset], PRESETS[preset].timeS, null))
setPresetTimes({
  easy: presetTime('easy'),
  normal: presetTime('normal'),
  medium: presetTime('medium'),
  hard: presetTime('hard'),
  extreme: presetTime('extreme'),
})
setDungeonContent(resolveContent(await savedContent(db)))
await seedDev()
await bootstrapAdmin(db)

const hub = new LobbyHub()
// A game's XP and a Dungeon run's: paid where progression is on, pushed on /ws/me
const xpDeps = {
  db,
  enabled: async (userId: string) => flagEnabled('progression.enabled', await loadFlagUser(db, userId)),
  push: (userId: string, msg: XpGainedMessage) => {
    hub.sendXp(userId, msg)
  },
  warn,
}
const progression = new ProgressionService({
  ...xpDeps,
  manualDarts: async userId => flagEnabled('progression.manualDarts', await loadFlagUser(db, userId)),
})
const dungeonXp = new DungeonXpService(xpDeps)
const missions = new MissionService({
  ...xpDeps,
  setsEnabled: async (userId: string) => flagEnabled('missions.sets.enabled', await loadFlagUser(db, userId)),
})
const achievements = new AchievementsService({
  db,
  enabled: async userId => flagEnabled('achievements.enabled', await loadFlagUser(db, userId)),
  manualDarts: async userId => flagEnabled('progression.manualDarts', await loadFlagUser(db, userId)),
  push: (userId, msg) => {
    hub.sendAchievements(userId, msg)
  },
  warn,
})
// Lights (#135): reads engine lazily, the same way the push closure below does
const lightsOn = async (b: string) => {
  const owner = await boardOwner(db, b)
  if (!owner || !(await flagEnabled('lights.enabled', await loadFlagUser(db, owner)))) return false
  return getLightsEnabled(db, b)
}
const boardResets = new BoardResetter({
  enabled: async b => (await lightsOn(b)) && (await getLightReset(db, b)),
  online: b => bridgeConnections.isOnline(b),
  dartsOpen: b => (engine.getSessionByBoard(b)?.openDarts.length ?? 0) > 0,
  reset: async b => {
    const answer = await askBoard(b, { op: 'reset' }, BM_TIMEOUT_MS)
    return answer.ok ? { ok: true } : { ok: false, error: answer.error }
  },
  later: (ms, fn) => void setTimeout(fn, ms),
  info: (message, fields) => log.info(fields, message),
  warn,
  count: outcome => lightsBoardResets.add(1, { outcome }),
})
const lights: LightsService = new LightsService({
  send: (b, m) => bridgeConnections.send(b, m),
  bridgeVersion: b => bridgeConnections.get(b)?.bridgeVersion,
  devices: b => listWledDevices(db, b),
  profile: b => getBoardProfile(db, b),
  // The lights.enabled flag is checked for the board's owner (like the API), so turning the flag
  // off stops sends and darkens the strips, not only hides the UI
  enabled: lightsOn,
  getSession: id => engine.getSession(id),
  getSnapshot: id => engine.getSnapshot(id),
  sessionOnBoard: b => engine.getSessionByBoard(b)?.id ?? null,
  inLobby: b => boardInOpenLobby(db, b),
  later: (ms, fn) => void setTimeout(fn, ms),
  resets: boardResets,
  warn,
})
// Webhooks: reads the engine lazily like lights. WEBHOOKS_ALLOW_PRIVATE=1 lets a self-hosted server reach
// its own network (off: public addresses only, the SSRF guard in webhooks/remote.ts)
const remoteOpts = process.env.WEBHOOKS_ALLOW_PRIVATE === '1' ? { allow: () => true } : {}
const webhooks: WebhooksService = new WebhooksService({
  db,
  enabled: async userId => flagEnabled('webhooks.enabled', await loadFlagUser(db, userId)),
  getSession: id => engine.getSession(id),
  getSnapshot: id => engine.getSnapshot(id),
  sessionOnBoard: b => engine.getSessionByBoard(b)?.id ?? null,
  sendRemote: req => sendRemote(req, remoteOpts),
  now: Date.now,
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
  warn,
})
// Big screen: follows boards for /ws/board; reads the engine lazily like lights
const bigScreen = new BigScreenService({
  activeOn: id => engine.getSessionByBoard(id)?.id,
  getSnapshot: id => engine.getSnapshot(id),
  loadBoard: async id => {
    const b = await getBoardWithOwnerPrefs(db, id)
    return b && { name: b.name, prefs: b.preferences ?? {} }
  },
  isOnline: id => bridgeConnections.isOnline(id),
  boardStatus: id => boardStatus(id, 5_000),
  now: Date.now,
  setTimer: setTimeout,
  warn: err => {
    warn('big screen push failed', { err })
  },
})
// The other callbacks only run after the engine and the lobbies exist
const engine: SessionEngine = new SessionEngine(
  createEngineStore(db),
  sessionId => {
    pushSnapshot(sessionId, engine)
    bigScreen.onSessionChanged(sessionId)
    lobbies.onSessionPush(sessionId).catch((err: unknown) => {
      warn('lobby indicator push failed', { sessionId, err })
    })
    lights.onPush(sessionId).catch((err: unknown) => {
      warn('lights push failed', { sessionId, err })
    })
    webhooks.onPush(sessionId).catch((err: unknown) => {
      warn('webhooks push failed', { sessionId, err })
    })
  },
  (message, details) => {
    warn(message, details)
  },
  (sessionId, userIds, notice) => {
    pushNotice(sessionId, userIds, notice)
  },
  ended => {
    // Not awaited (like the push callback's lights.onPush): a board going idle is not on the game path
    lights.onGameEnded(ended.sessionId).catch((err: unknown) => {
      warn('lights game-end failed', { sessionId: ended.sessionId, err })
    })
    // Nor is XP: it reads the saved game, which finish() stored before this runs
    progression.onGameEnded(ended).catch((err: unknown) => {
      warn('xp for a finished game failed', { sessionId: ended.sessionId, err })
    })
    achievements.onGameEnded(ended).catch((err: unknown) => {
      warn('achievements for a finished game failed', { sessionId: ended.sessionId, err })
    })
    // Nor is the details page, built now so no one's first load waits for the replay; the big screen shows it too
    const saved =
      ended.status === 'finished'
        ? getFinishedGame(db, ended.sessionId).then(async game => {
            const body = game ? await gameDetailBody(db, game, warn) : null
            // The legs and coach reviews read the stored detail, so they're built once it's there; not
            // awaited either (~0.3 s of CPU for a long game). The coach grades with the average over
            // the last legs, so this game's legs go in first
            if (game && body)
              storeX01Legs(db, game, warn)
                .catch((err: unknown) => warn('storing the x01 legs failed', { sessionId: ended.sessionId, err }))
                .then(() => {
                  friends.averagesChanged(ended.userIds)
                  return buildCoachLegs(db, game, warn)
                })
                .catch((err: unknown) => {
                  warn('building the coach reviews failed', { sessionId: ended.sessionId, err })
                })
            return body
          })
        : null
    saved?.catch((err: unknown) => {
      warn('storing a finished game detail failed', { sessionId: ended.sessionId, err })
    })
    bigScreen.onGameEnded(ended.sessionId, ended.boardIds, saved)
    // Independent: a lobby that fails to reset must not keep the ratings from moving
    const consumers: GameEndedConsumer[] = [lobbies, matchmaking, tournaments, missions, dungeonXp, friends]
    gamesFinished.add(1, { 'game.mode': ended.gameId, outcome: ended.status })
    log.info(
      {
        sessionId: ended.sessionId,
        mode: ended.gameId,
        players: ended.results.length,
        forfeit: ended.results.some(r => r.forfeited),
        lobbyId: ended.lobbyId ?? undefined,
        abortedBy: ended.abortedByUserId ?? undefined,
      },
      ended.status === 'finished' ? 'game finished' : 'game aborted',
    )
    return withSpan('game.finish', { 'game.mode': ended.gameId, 'game.players': ended.results.length, 'game.outcome': ended.status }, () =>
      Promise.allSettled(consumers.map(c => c.onGameEnded(ended))).then(results => {
        for (const r of results) if (r.status === 'rejected') warn('game-end hook failed', { sessionId: ended.sessionId, err: r.reason })
      }),
    )
  },
  started => {
    const session = engine.getSession(started.sessionId)
    const mode = session?.module.id ?? 'unknown'
    gamesStarted.add(1, { 'game.mode': mode })
    log.info(
      { sessionId: started.sessionId, mode, players: started.userIds.length, ranked: session?.ranked ? true : undefined },
      'game started',
    )
    return lobbies.onGameStarted(started)
  },
  {
    connectedUsers: id => browserConnections.connectedUsers(id),
    isBoardOnline: boardId => bridgeConnections.isOnline(boardId),
    forgotten: id => {
      forgetSession(id)
      lights.onForgotten(id)
      webhooks.onForgotten(id)
    },
    nextPlayer: boardId => {
      resetBoardOnNext(db, boardId, () => engine.getSessionByBoard(boardId)?.openDarts.length === 0, warn)
    },
  },
)
const friends = new FriendsService({
  db,
  hub,
  gameOf: userId => seatedGame(engine.getSessionByUser(userId), userId),
  // An unfriending may end a board share: their lobbies give up the boards they can't use now
  onChange: userIds =>
    void Promise.all(userIds.map(id => lobbies.shareEnded(id))).catch((err: unknown) => warn('lobby board recheck failed', { err })),
  warn,
})
const lobbies: LobbyService = new LobbyService({
  db,
  engine,
  hub,
  isBoardOnline: boardId => bridgeConnections.isOnline(boardId),
  autoStartBoards: boardIds => autoStartBoards(db, boardIds, warn),
  gameAvailable: async (userId, gameId) => modeAvailable(gameId, await loadFlagUser(db, userId)),
  handicapsAvailable: async userId => flagEnabled('lobby.handicap.enabled', await loadFlagUser(db, userId)),
  warn,
  onStatusChange: userIds => {
    friends.touch(userIds)
  },
  onInvited: invite => {
    chat.postInvite(invite).catch((err: unknown) => {
      warn('chat invite card failed', { lobbyId: invite.lobbyId, err })
    })
  },
  onJoined: (lobbyId, userId) => {
    chat.joined(lobbyId, userId).catch((err: unknown) => {
      warn('chat invite joined failed', { lobbyId, err })
    })
  },
  onBoardsChanged: boardIds => {
    lights.onLobbyBoards(boardIds).catch((err: unknown) => {
      warn('lights lobby boards failed', { boardIds, err })
    })
  },
})
const chat = createChatService({ db, hub, lobbies, engine })
setAccountCleanup(async userId => {
  await cleanUpAccount({ engine, lobbies }, userId)
  for (const e of await withdrawEntriesOf(db, userId)) if (e.running) await tournaments.withdrawn(e.tournamentId, e.entryId)
  await handOverTournamentsOf(db, userId)
  await releaseTeamsOf(db, userId)
})
const matchmaking = new MatchmakingService({
  db,
  engine,
  send: (userId, msg) => {
    hub.sendMatchmaking(userId, msg)
  },
  ended: (userId, msg) => {
    hub.sendMatchmakingEnded(userId, msg)
  },
  warn,
})
// Online tournaments: check-in, the draw, each match's game, results (tournaments/service.ts)
const tournaments = new TournamentService({
  db,
  engine,
  isOnline: userId => friends.isOnline(userId),
  boardOnline: id => bridgeConnections.isOnline(id),
  send: (userId, msg) => {
    hub.sendTournament(userId, msg)
  },
  warn,
})
await engine.rebuild()
// A game that ended while the server was down never told its lobby: settle the lobbies now
await lobbies.settleAll()
// …and a ranked one never moved its ratings
await matchmaking.settleAll()
matchmaking.start()
// A tournament game that ended while the server was down moves its bracket now, then every few seconds
await tournaments.tick().catch((err: unknown) => {
  warn('tournament tick failed', { err })
})
tournaments.start()
// A rating write that failed is tried again every minute, not only at the next start
const timers = [every(60_000, 'ranked settle', () => matchmaking.settleAll())]
// Pairing codes go an hour after they expired, friend activity after a month.
const HOUR_MS = 60 * 60 * 1000
const sweeps: [what: string, run: () => Promise<unknown>][] = [
  ['pairing code', () => deletePairingCodesExpiredBefore(db, new Date(Date.now() - HOUR_MS))],
  // Home shows a week of friend activity; a month is kept
  ['friend activity', () => pruneActivity(db, new Date(Date.now() - 30 * 24 * HOUR_MS))],
  // DMs 90 days, match chats 7, a closed lobby's chat an hour (shared/chat.ts)
  ['chat', () => pruneChats(db, new Date())],
  // Unmatched donations a year, claim links an hour (db/supporters.ts)
  ['supporter donation', () => pruneSupporters(db)],
  ['webhook delivery', () => pruneDeliveries(db)],
]
// Camera darts kept as training data for the dart detection model, on boards that share, while the
// flag is on for the board's owner (and, for a camera board's own frames, the vision flag);
// DART_SAMPLES_MAX_GB caps them (0: none kept)
const sampleBytes = maxSampleBytes()
const samples =
  sampleBytes > 0
    ? new SampleCollector({
        shares: async (boardId, source) => {
          const owner = await boardOwner(db, boardId)
          if (owner === null) return false
          const user = await loadFlagUser(db, owner)
          return (await collectFlagsOn(source, key => flagEnabled(key, user))) && (await boardShares(db, boardId))
        },
        save: sample => insertSample(db, sample),
        // Bridges below adbridge level 4 don't know samples.collect
        tell: (boardId, enabled) => {
          if ((bridgeConnections.get(boardId)?.bridgeLevel ?? 1) >= 4)
            bridgeConnections.send(boardId, { kind: 'samples.collect', data: { enabled } })
        },
        warn,
      })
    : undefined
if (samples) sweeps.push(['dart sample', () => pruneSamples(db, sampleBytes)])
// The admin Activity page's Users online: a count a minute, rolled up to hours after two weeks
timers.push(
  every(SAMPLE_EVERY_MS, 'online sample', () =>
    recordOnline(
      db,
      { online: friends.onlineCount(), inGame: engine.accountsInGame(), bridges: bridgeConnections.counts().bridges },
      Date.now(),
    ),
  ),
)
sweeps.push(['online rollup', () => rollUpOnline(db, Date.now())])
// Lobbies close after minutes without activity (10 with one real user, 20 with several: the
// lobby.idleMinutes.* flags); one whose unranked game had no event for that long is closed too, its
// game aborted. So they are swept every minute, apart from the rest
timers.push(
  every(60 * 1000, 'idle lobby sweep', async () => {
    const closed = await lobbies.closeIdleLobbies()
    if (closed.length) log.info({ lobbies: closed.length }, 'idle lobbies closed')
  }),
)
// A bridge whose socket stays open but that stopped talking (a wedged process) goes offline
timers.push(
  every(20 * 1000, 'bridge silence sweep', () => {
    bridgeConnections.closeSilent()
    return Promise.resolve()
  }),
)
for (const [what, run] of sweeps) timers.push(every(5 * 60 * 1000, `${what} sweep`, run))

const app = await buildApp({
  engine,
  db,
  lobbies,
  hub,
  friends,
  chat,
  lights,
  webhooks,
  bigScreen,
  samples,
  matchmaking,
  tournaments,
  countGames: async ids => {
    for (const id of ids) await achievements.countGame(id)
  },
  frontendDist: join(__dirname, '../frontend/dist'),
})
// buildApp's setupFlags only set the env defaults; apply what's stored before serving any request
await setOverrides(await loadOverrides(db))
// Stopping: no idle sweep, matchmaking ticks, friends pushes, grace or debounce timers or shot workers left running
app.addHook('onClose', async () => {
  for (const t of timers) clearInterval(t)
  matchmaking.close()
  tournaments.close()
  bigScreen.close()
  await friends.close()
  await closePool()
})
registerGauges({
  onlineUsers: () => friends.onlineCount(),
  activeGamesByMode: () => {
    const byMode: Record<string, number> = {}
    for (const s of engine.getAllSessions()) if (s.status === 'active') byMode[s.module.id] = (byMode[s.module.id] ?? 0) + 1
    return byMode
  },
  bridgeConnections: () => bridgeConnections.counts().bridges,
  matchmakingQueue: () => matchmaking.searchList().length,
})
// Achievements whose counting changed or that came later are counted from the games already
// counted, once each. Before listening and before the backfill, so no game is counted while a recount
// runs and lost to its snapshot.
for (const id of ['x01.doubleTheDoubles', 'x01.babyFish', 'x01.royalBreakfast']) {
  await achievements.recount(id).catch((err: unknown) => {
    warn('achievements recount failed', { id, err })
  })
}
await app.listen({ port: PORT, host: '0.0.0.0' })
// The x01_legs rows of the games finished before they were stored, then the reviews of games not
// reviewed at this COACH_VERSION (a review keeps the average it was graded with). Not awaited, each
// yields between games
backfillX01Legs(db, warn, (message, fields) => log.info(fields, message))
  .then(r => {
    if (r.games + r.failed > 0) log.info(r, 'x01 legs backfill done')
  })
  .catch((err: unknown) => warn('x01 legs backfill failed', { err }))
  .then(() => backfillCoachLegs(db, warn))
  .catch((err: unknown) => {
    warn('coach backfill failed', { err })
  })
// Games from before achievements existed are counted once, in the background
achievements
  .backfill()
  .then(n => {
    if (n > 0) log.info({ games: n }, 'achievements backfill done')
  })
  .catch((err: unknown) => {
    warn('achievements backfill failed', { err })
  })
// Games from before progression pay once, in the background
progression
  .backfill()
  .then(n => {
    if (n > 0) log.info({ games: n }, 'progression backfill done')
  })
  .catch((err: unknown) => {
    warn('progression backfill failed', { err })
  })
