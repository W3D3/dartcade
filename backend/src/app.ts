import type { FastifyInstance, RouteOptions } from 'fastify'
import fastifyWebsocket from '@fastify/websocket'
import fastifyStatic from '@fastify/static'
import rateLimit from '@fastify/rate-limit'
import fastifySwagger, { type StaticDocumentSpec } from '@fastify/swagger'
import fastifySwaggerUi from '@fastify/swagger-ui'
import type { Kysely } from 'kysely'
import { toNodeHandler } from 'better-auth/node'
import type { Database } from './db/schema.js'
import type { SessionEngine } from './session/engine.js'
import { autoOpenBigScreen } from './boards/bigScreenOpen.js'
import { bridgeGwPlugin } from './bridge-gw/handler.js'
import { browserConnections, browserGwPlugin, pushCamera } from './browser-gw/handler.js'
import { lobbyGwPlugin } from './browser-gw/lobby.js'
import { sessionsApiPlugin } from './api/sessions.js'
import { gamesApiPlugin } from './api/games.js'
import { boardsApiPlugin } from './api/boards.js'
import { boardVisionApiPlugin } from './api/boardVision.js'
import { boardSharesApiPlugin } from './api/boardShares.js'
import { bridgeReleases } from './boards/bridgeRelease.js'
import { buildInfo } from './system/info.js'
import { lightsApiPlugin } from './api/lights.js'
import { pairingApiPlugin } from './api/pairing.js'
import { usersApiPlugin } from './api/users.js'
import { meApiPlugin } from './api/me.js'
import { lobbiesApiPlugin } from './api/lobbies.js'
import { voicesApiPlugin } from './api/voices.js'
import { winSoundsApiPlugin } from './api/winSounds.js'
import { webhooksApiPlugin } from './api/webhooks.js'
import { friendsApiPlugin } from './api/friends.js'
import { canSpectateSession } from './session/access.js'
import { seesTournamentOfMatch, tournamentOfMatch } from './db/tournamentRun.js'
import { tournamentGwPlugin } from './browser-gw/tournament.js'
import { TournamentLive, liveMessage } from './tournaments/live.js'
import { rankedApiPlugin } from './api/ranked.js'
import { homeApiPlugin } from './api/home.js'
import { progressApiPlugin } from './api/progress.js'
import { achievementsApiPlugin } from './api/achievements.js'
import { tournamentsApiPlugin } from './api/tournaments.js'
import { tournamentDevicesApiPlugin } from './api/tournamentDevices.js'
import { teamsApiPlugin } from './api/teams.js'
import { guestClaimsApiPlugin } from './api/guestClaims.js'
import { GuestClaimService } from './guestClaims/service.js'
import { adminChatApiPlugin, chatApiPlugin } from './api/chat.js'
import type { ChatService } from './chat/service.js'
import { coachApiPlugin } from './api/coach.js'
import { statsApiPlugin } from './api/stats.js'
import { minigolfCoursesApiPlugin } from './api/minigolfCourses.js'
import { minigolfModerationApiPlugin } from './api/minigolfModeration.js'
import { missionsApiPlugin } from './api/missions.js'
import { missionSetsApiPlugin } from './api/missionSets.js'
import { creationsApiPlugin } from './api/creations.js'
import { adminUsersApiPlugin } from './api/adminUsers.js'
import { applyBan } from './auth/ban.js'
import { adminGamesApiPlugin } from './api/adminGames.js'
import { recordWatch } from './db/adminGames.js'
import { adminRankedApiPlugin } from './api/adminRanked.js'
import { adminFlagsApiPlugin } from './api/adminFlags.js'
import { maintenanceApiPlugin } from './api/maintenance.js'
import { adminSeasonsApiPlugin } from './api/adminSeasons.js'
import { adminDungeonApiPlugin } from './api/adminDungeon.js'
import { systemApiPlugin } from './api/system.js'
import { adminActivityApiPlugin } from './api/adminActivity.js'
import { adminBridgesApiPlugin } from './api/adminBridges.js'
import { adminDartSamplesApiPlugin } from './api/adminDartSamples.js'
import { adminDungeonArtApiPlugin } from './api/adminDungeonArt.js'
import { bridgeConnections } from './bridge-gw/connections.js'
import { getOpenLobbyIds } from './db/lobbies.js'
import { boardsWithWledDevices, rehostWledDevices } from './db/lights.js'
import type { LightsService } from './lights/service.js'
import type { WebhooksService } from './webhooks/service.js'
import { isAdmin } from './auth/admin.js'
import { envFlagValues, envFlagsOn, flagEnabled, loadFlagUser, setupFlags } from './flags/index.js'
import { ofrepApiPlugin } from './api/ofrep.js'
import { previewApiPlugin } from './api/preview.js'
import { parsePreview } from './preview.js'
import { devSignInApiPlugin } from './api/devSignIn.js'
import { devPassword } from './auth/devAccounts.js'
import { authInfoApiPlugin, discordInviteUrl } from './api/authInfo.js'
import { supportInfo } from './support/config.js'
import { feedbackAddress, feedbackApiPlugin } from './api/feedback.js'
import { supportersApiPlugin } from './api/supporters.js'
import { legalApiPlugin } from './api/legal.js'
import { loadLegal, legalValues } from './legal/load.js'
import { warn } from './log.js'
import { createFastify } from './api/fastify.js'
import { registerSecurityHeaders } from './api/securityHeaders.js'
import { auth, discordConfig, mailConfig, mailer } from './auth/index.js'
import { deleteWithFreshSignIn } from './auth/deleteGate.js'
import type { LobbyService } from './lobby/service.js'
import type { LobbyHub } from './lobby/hub.js'
import type { FriendsService } from './friends/service.js'
import type { MatchmakingService } from './matchmaking/service.js'
import type { TournamentService } from './tournaments/service.js'
import { bigScreenGwPlugin } from './browser-gw/bigScreen.js'
import type { BigScreenService } from './bigscreen/service.js'
import { matchmakingApiPlugin } from './api/matchmaking.js'
import bundledSpec from './schema/api-v1.bundled.json' with { type: 'json' }
import { z } from 'zod'
import { readFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { maxSampleBytes, type SampleCollector } from './detection/collector.js'

export type AppDeps = {
  engine: SessionEngine
  db: Kysely<Database>
  /** Lobby rules and pushes (see lobby/service.ts). */
  lobbies: LobbyService
  /** Open lobby and /ws/me sockets. */
  hub: LobbyHub
  /** Friend requests and friends' status (see friends/service.ts). */
  friends: FriendsService
  /** Chat (see chat/service.ts). */
  chat: ChatService
  /** Sends wled scenes/flashes as games change (see lights/service.ts); omitted in tests that don't exercise it. */
  lights?: LightsService
  /** Fires players' webhooks (see webhooks/service.ts); omitted in tests that don't exercise it. */
  webhooks?: WebhooksService
  /** The big screen's follow service (see bigscreen/service.ts). */
  bigScreen: BigScreenService
  /** Keeps camera darts as training data (see detection/collector.ts); omitted when collection is off. */
  samples?: SampleCollector
  /** The ranked queue (see matchmaking/service.ts). */
  matchmaking: MatchmakingService
  /** Runs online tournaments (see tournaments/service.ts). */
  tournaments: TournamentService
  /** Counts achievements for games whose seat an account just claimed (see achievements/service.ts). */
  countGames?: (sessionIds: string[]) => Promise<void>
  /** Built frontend to serve; omitted in tests. */
  frontendDist?: string
  /** Observe route registration (the spec coverage test uses this). */
  onRoute?: (route: RouteOptions) => void
}

// The JSON import types its enums as plain strings, which the OpenAPI types don't accept;
// the document itself is our generated spec, checked here for its top-level shape
const OpenApiShapeSchema = z.object({
  openapi: z.string(),
  info: z.record(z.string(), z.unknown()),
  paths: z.record(z.string(), z.unknown()),
})
function isOpenApiDocument(v: unknown): v is StaticDocumentSpec['document'] {
  return OpenApiShapeSchema.safeParse(v).success
}

// The largest legitimate message is a 1 MiB camera still (MAX_STILL_BYTES), base64 in a JSON envelope (~1.4 MiB)
export const WS_MAX_PAYLOAD = 2 * 1024 * 1024

// 'urls.primaryName' is a Swagger UI option that @fastify/swagger-ui's types leave out
const swaggerUiConfig = {
  urls: [
    { url: '/api/docs/json', name: 'Dartcade API' },
    { url: '/api/auth/open-api/generate-schema', name: 'Auth (better-auth)' },
  ],
  'urls.primaryName': 'Dartcade API',
}

/** RUM_SCRIPT_URL when it is an https URL, else null: only a script tag pointing there can reach the page. */
export function rumScriptUrl(raw: string | undefined): string | null {
  if (!raw?.trim()) return null
  try {
    const url = new URL(raw.trim())
    // href percent-encodes quotes and angle brackets, so only & needs escaping inside the attribute
    return url.protocol === 'https:' ? url.href.replaceAll('&', '&amp;') : null
  } catch {
    return null
  }
}

/**
 * The SPA's index.html with its link-preview URLs made absolute from PUBLIC_URL (crawlers need that;
 * relative when unset) and, with a RUM script URL, its tag first in <head>. When the visitor must consent
 * first (RUM_CONSENT_REQUIRED), only a meta tag naming the URL: the SPA loads the script after Accept.
 */
function readIndex(frontendDist: string, rumUrl: string | null, consent: boolean): string | undefined {
  try {
    const origin = (process.env.PUBLIC_URL ?? '').replace(/\/+$/, '')
    const html = readFileSync(join(frontendDist, 'index.html'), 'utf8').replaceAll('__ORIGIN__', origin)
    if (!rumUrl) return html
    const tag = consent
      ? `<meta name="dartcade-rum" content="${rumUrl}" />`
      : `<script type="text/javascript" src="${rumUrl}" crossorigin="anonymous"></script>`
    return html.replace('<head>', `<head>\n    ${tag}`)
  } catch {
    return undefined // not built yet
  }
}

/** All HTTP/WebSocket routes of the backend, without listening or touching the database. */
export async function buildApp({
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
  countGames,
  frontendDist,
  onRoute,
}: AppDeps): Promise<FastifyInstance> {
  const app = createFastify()
  const rumUrl = rumScriptUrl(process.env.RUM_SCRIPT_URL)
  if (process.env.RUM_SCRIPT_URL?.trim() && !rumUrl) app.log.warn('RUM_SCRIPT_URL is not an https URL; no RUM script is loaded')
  registerSecurityHeaders(app, rumUrl)
  const rumConsent = ['1', 'true'].includes(process.env.RUM_CONSENT_REQUIRED?.trim().toLowerCase() ?? '')
  const indexHtml = frontendDist ? readIndex(frontendDist, rumUrl, rumConsent) : undefined
  if (onRoute) app.addHook('onRoute', onRoute)
  // Feature flags (OpenFeature): the provider is set before any route evaluates one
  await setupFlags(envFlagsOn(), envFlagValues())

  const legalDocs = await loadLegal(process.env.LEGAL_DIR, legalValues(process.env))
  for (const [doc, { missing }] of Object.entries(legalDocs)) {
    if (missing.length) app.log.warn({ doc, missing }, 'legal text has unfilled placeholders')
  }

  await app.register(fastifyWebsocket, { options: { maxPayload: WS_MAX_PAYLOAD } })
  // RATE_LIMIT_MAX: the e2e stack raises it, since every test browser shares one IP
  await app.register(rateLimit, { max: Number(process.env.RATE_LIMIT_MAX) || 1000, timeWindow: '1 minute' })

  // API docs: our spec plus better-auth's generated one, in one Swagger UI
  if (!isOpenApiDocument(bundledSpec)) throw new Error('schema/api-v1.bundled.json is not an OpenAPI document')
  await app.register(fastifySwagger, { mode: 'static', specification: { document: bundledSpec } })
  // @fastify/swagger-ui@4.2.0 builds asset links as `.${routePrefix}/static/...`, assuming a
  // single-segment routePrefix; with routePrefix: '/api/docs' that resolves (relative to the
  // no-trailing-slash document URL /api/docs) to /api/api/docs/static/... → 404s, leaving the
  // UI blank. Registering it with routePrefix: '/docs' inside an '/api'-prefixed scope keeps the
  // public URLs identical (/api/docs, /api/docs/json, /api/docs/static/*) while the generated
  // relative links become `./docs/static/...`, which resolves correctly to /api/docs/static/....
  await app.register(
    async api => {
      await api.register(fastifySwaggerUi, {
        routePrefix: '/docs',
        uiConfig: swaggerUiConfig,
      })
    },
    { prefix: '/api' },
  )

  app.all('/api/auth/*', async (req, reply) => {
    // better-auth only trusts a single-valued X-Forwarded-For, never the socket; req.ip is
    // Fastify's own resolution (honouring TRUST_PROXY). Overwrite unconditionally — a client-sent
    // value here must not survive, or it could be spoofed into hitting someone else's rate limit.
    req.raw.headers['x-dartcade-client-ip'] = req.ip
    // Fastify consumes the body stream; expose parsed body so better-call's fallback can re-serialize it
    if (req.body !== undefined) Object.assign(req.raw, { body: req.body })
    // better-call throws on a malformed Host or X-Forwarded-Proto; unhandled, that would exit Node
    toNodeHandler(auth)(req.raw, reply.raw).catch((err: unknown) => {
      req.log.warn({ err }, 'auth request failed')
      if (reply.raw.headersSent) return reply.raw.end()
      reply.raw.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'bad request' }))
    })
    return reply.hijack()
  })

  if (frontendDist) {
    try {
      // index.html only through the not-found handler below, which serves the rewritten copy
      // /assets/ holds only the public build files. Third-party tools on another origin (a session-replay or
      // monitoring player) fetch them cross-origin, so they get a wildcard CORS header. Nothing is credentialed; keep it to this folder.
      const assetsDir = join(resolve(frontendDist), 'assets') + sep
      await app.register(fastifyStatic, {
        root: frontendDist,
        wildcard: false,
        index: false,
        allowedPath: path => path !== '/index.html',
        setHeaders: (res, file) => {
          if (file.startsWith(assetsDir)) res.setHeader('access-control-allow-origin', '*')
        },
      })
    } catch {
      /* not built yet */
    }
  }

  await app.register(bridgeGwPlugin, {
    engine,
    db,
    samples,
    onBoardPresence: boardId => {
      lobbies.onBoardPresence(boardId)
      bigScreen.onBoardPresence(boardId)
    },
    onBoardStatus: (ownerUserId, boardId, online) => {
      hub.sendBoardStatus(ownerUserId, boardId, online)
    },
    onBigScreenStartup: boardId => autoOpenBigScreen(db, boardId, bigScreen, warn),
    onCameraStill: (boardId, cam, version) => {
      pushCamera(engine, boardId, cam, version)
    },
    // Returned (not discarded with `void`): callHook only catches a rejection it can see, so a
    // thrown/rejected hook is logged there instead of becoming an unhandled rejection.
    onBridgeHello: lights ? boardId => lights.onBridgeHello(boardId) : undefined,
    onBoardEvent: (boardId, kind, data) =>
      Promise.all([lights?.onBoardEvent(boardId, kind, data), webhooks?.onBoardEvent(boardId, kind)]).then(() => {}),
    onLightsFound: lights
      ? (boardId, found) =>
          rehostWledDevices(db, boardId, found).then(changed => {
            if (changed) return lights.devicesChanged(boardId)
          })
      : undefined,
  })
  await app.register(browserGwPlugin, {
    engine,
    deviceMayOpen: async (device, session) =>
      session.tournamentMatchId !== null && (await tournamentOfMatch(db, session.tournamentMatchId)) === device.tournamentId,
    isLobbyMember: (lobbyId, userId) => lobbies.isMember(lobbyId, userId),
    canSpectate: async (userId, session) => {
      const user = await loadFlagUser(db, userId)
      const viewerIsAdmin = user !== null && isAdmin(user) && (await flagEnabled('watch.enabled', user))
      return canSpectateSession(
        userId,
        session,
        async (viewer, ids) => (await flagEnabled('watch.enabled', user)) && friends.watchable(viewer, ids),
        async (viewer, matchId) => (await flagEnabled('tournaments.enabled', user)) && seesTournamentOfMatch(db, matchId, viewer),
        viewerIsAdmin,
      )
    },
    onAdminWatch: (userId, session) => recordWatch(db, userId, session.id),
  })
  await app.register(lobbyGwPlugin, { lobbies, hub, friends, matchmaking })
  const live = new TournamentLive(
    id => liveMessage(db, engine, id, Date.now()),
    (message, fields = {}) => app.log.warn(fields, message),
  )
  live.start()
  app.addHook('onClose', () => {
    live.close()
  })
  await app.register(tournamentGwPlugin, { db, live })
  await app.register(bigScreenGwPlugin, { db, service: bigScreen })
  await app.register(sessionsApiPlugin, { engine, db, isLobbyMember: (lobbyId, userId) => lobbies.isMember(lobbyId, userId) })
  await app.register(usersApiPlugin, { db })
  await app.register(meApiPlugin, {
    db,
    onChanged: userId => {
      friends.touch([userId])
    },
    onRenamed: (userId, name) => lobbies.renamed(userId, name),
    onAvatarChanged: async userId => {
      await lobbies.profileChanged(userId)
      await engine.avatarChanged(userId)
    },
    deleteAccount: headers => deleteWithFreshSignIn(auth, headers),
  })
  await app.register(lobbiesApiPlugin, { lobbies })
  await app.register(gamesApiPlugin, { db })
  await app.register(ofrepApiPlugin, { db })
  await app.register(previewApiPlugin, { preview: parsePreview(process.env) })
  // Where seedDev creates the dev accounts (auth/seed.ts), the SPA's dev buttons sign in without a password
  if (process.env.NODE_ENV === 'development')
    await app.register(devSignInApiPlugin, {
      signIn: async (email, headers) =>
        (await auth.api.signInEmail({ body: { email, password: devPassword(email) ?? '' }, headers, returnHeaders: true })).headers,
    })
  const feedbackTo = feedbackAddress(process.env)
  await app.register(authInfoApiPlugin, {
    mail: mailConfig.smtpUrl !== null,
    verification: mailConfig.verification,
    contactEmail: legalValues(process.env).contactEmail?.trim() || null,
    feedback: mailer !== null && feedbackTo !== null,
    discord: discordConfig !== null,
    discordInviteUrl: discordInviteUrl(process.env),
    support: supportInfo(process.env),
  })
  await app.register(feedbackApiPlugin, { db, mailer, to: feedbackTo })
  await app.register(supportersApiPlugin, {
    db,
    mailer,
    env: process.env,
    appUrl: (process.env.PUBLIC_URL || process.env.BETTER_AUTH_URL || '').replace(/\/+$/, ''),
  })
  await app.register(legalApiPlugin, { docs: legalDocs })
  // Asked once now, so the Boards page knows of an update on its first load
  const releases = bridgeReleases(buildInfo(process.env).version)
  void releases.refresh()
  await app.register(boardsApiPlugin, {
    db,
    releaseBoard: boardId => lobbies.releaseBoard(boardId),
    getSessionByBoard: boardId => engine.getSessionByBoard(boardId),
    isLobbyMember: (lobbyId, userId) => lobbies.isMember(lobbyId, userId),
    bridgeReleases: releases,
    bigScreen,
    samples,
  })
  await app.register(boardVisionApiPlugin, { db })
  await app.register(boardSharesApiPlugin, { db, shareEnded: userId => lobbies.shareEnded(userId) })
  await app.register(lightsApiPlugin, { db, lights })
  await app.register(pairingApiPlugin, { db })
  await app.register(voicesApiPlugin, { db })
  await app.register(winSoundsApiPlugin, { db })
  await app.register(webhooksApiPlugin, { db, webhooks })
  await app.register(friendsApiPlugin, { friends })
  await app.register(rankedApiPlugin, { db })
  await app.register(homeApiPlugin, { db })
  await app.register(progressApiPlugin, { db })
  await app.register(achievementsApiPlugin, { db })
  await app.register(tournamentsApiPlugin, { db, hub, lobbies, tournaments, countGames })
  await app.register(tournamentDevicesApiPlugin, { db })
  await app.register(teamsApiPlugin, { db, lobbies, hub })
  const guestClaims = new GuestClaimService({
    db,
    announce: async (userId, invite) => {
      hub.sendGuestClaim(userId, { type: 'guest.claim', invite })
      await lobbies.pushMe(userId)
    },
    refresh: async userIds => {
      await Promise.allSettled(userIds.map(u => lobbies.pushMe(u)))
    },
    available: async userId => flagEnabled('guestClaims.enabled', await loadFlagUser(db, userId)),
    countGame: id => countGames?.([id]) ?? Promise.resolve(),
    warn: (message, fields = {}) => app.log.warn(fields, message),
  })
  await app.register(guestClaimsApiPlugin, { db, guestClaims })
  await app.register(chatApiPlugin, { db, chat })
  await app.register(adminChatApiPlugin, { db, chat })
  await app.register(coachApiPlugin, { db })
  await app.register(statsApiPlugin, { db })
  await app.register(minigolfCoursesApiPlugin, { db })
  await app.register(minigolfModerationApiPlugin, { db })
  await app.register(missionsApiPlugin, { db, engine, lobbies })
  await app.register(missionSetsApiPlugin, { db })
  await app.register(creationsApiPlugin, { db })
  await app.register(adminUsersApiPlugin, {
    db,
    onBanned: userId =>
      applyBan(
        {
          engine,
          lobbies,
          closeSockets: (id, code, reason) => {
            hub.closeUser(id, code, reason)
            browserConnections.closeUser(id, code, reason)
          },
          goOffline: id => friends.dropPresence(id),
        },
        userId,
      ),
  })
  await app.register(adminGamesApiPlugin, { db, onPlayersChanged: ids => friends.averagesChanged(ids) })
  await app.register(adminRankedApiPlugin, { db, engine, matchmaking })
  // The lights flag changed: boards with strips are darkened (off) or get their devices back (on)
  const onFlagChanged = lights
    ? (key: string) => {
        if (key !== 'lights.enabled') return
        void boardsWithWledDevices(db)
          .then(ids => Promise.all(ids.map(id => lights.devicesChanged(id))))
          .catch((err: unknown) => app.log.warn({ err }, 'lights flag change failed'))
      }
    : undefined
  await app.register(adminFlagsApiPlugin, { db, onFlagChanged })
  await app.register(adminSeasonsApiPlugin, { db })
  await app.register(maintenanceApiPlugin, { db, push: notice => hub.sendMaintenance({ type: 'maintenance', notice }) })
  await app.register(adminDungeonApiPlugin, { db, engine })
  await app.register(adminDartSamplesApiPlugin, { db, maxBytes: samples ? maxSampleBytes() : 0 })
  await app.register(adminDungeonArtApiPlugin, { db })
  await app.register(systemApiPlugin, {
    db,
    live: async () => {
      const { bridges, boards } = bridgeConnections.counts()
      return {
        browsers: browserConnections.socketCount() + hub.socketCount() + live.socketCount(),
        bridges,
        boardsOnline: boards,
        runningGames: engine.getAllSessions().filter(s => s.status === 'active').length,
        openLobbies: (await getOpenLobbyIds(db)).length,
      }
    },
  })
  await app.register(adminBridgesApiPlugin, { db, bridgeReleases: releases })
  await app.register(adminActivityApiPlugin, {
    db,
    live: async () => {
      const { bridges, boards } = bridgeConnections.counts()
      const runningGames: Record<string, number> = {}
      for (const s of engine.getAllSessions()) if (s.status === 'active') runningGames[s.module.id] = (runningGames[s.module.id] ?? 0) + 1
      return {
        online: friends.onlineCount(),
        inGame: engine.accountsInGame(),
        runningGames,
        rankedQueue: matchmaking.searchList().length,
        openLobbies: (await getOpenLobbyIds(db)).length,
        bridges,
        boardsOnline: boards,
      }
    },
  })
  await app.register(matchmakingApiPlugin, { db, matchmaking })

  // Any unmatched method+path under our reserved prefixes gets our ErrorResponse 404
  // (not Fastify's default `{ message, error: 'Not Found', statusCode }`); an unmatched
  // GET elsewhere falls through to the SPA's index.html for client-side routing.
  app.setNotFoundHandler((req, reply) => {
    const reserved = req.url.startsWith('/api') || req.url.startsWith('/ws') || req.url.startsWith('/bridge')
    if (!reserved && req.method === 'GET' && indexHtml) {
      return reply.header('cache-control', 'no-cache').type('text/html').send(indexHtml)
    }
    return reply.code(404).send({ error: 'not found' })
  })

  return app
}
