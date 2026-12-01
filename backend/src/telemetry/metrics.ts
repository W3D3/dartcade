import { metrics, type Attributes } from '@opentelemetry/api'

/**
 * Domain metrics, created once from the API's meter: no-ops until the SDK is on. Attribute values
 * are low-cardinality words only (a game mode, a socket kind); never a user, session, board or lobby.
 */
const meter = metrics.getMeter('dartcade')

export const gamesStarted = meter.createCounter('dartcade.games.started', { description: 'Games started, by game.mode' })
export const gamesFinished = meter.createCounter('dartcade.games.finished', { description: 'Games ended, by game.mode and outcome' })
export const wsConnections = meter.createUpDownCounter('dartcade.ws.connections', { description: 'Open sockets, by socket.kind' })
export const xpGranted = meter.createCounter('dartcade.xp.granted', { description: 'XP paid, by source' })
export const errorsTotal = meter.createCounter('dartcade.errors', { description: 'Errors, by kind' })

/** What the observable gauges read; set once the services exist (index.ts). */
export interface GaugeSources {
  onlineUsers: () => number
  activeGamesByMode: () => Record<string, number>
  bridgeConnections: () => number
  matchmakingQueue: () => number
}

export function registerGauges(src: GaugeSources): void {
  meter
    .createObservableGauge('dartcade.users.online', { description: 'Accounts with an open socket' })
    .addCallback(o => o.observe(src.onlineUsers()))
  meter.createObservableGauge('dartcade.games.active', { description: 'Running games, by game.mode' }).addCallback(o => {
    for (const [mode, n] of Object.entries(src.activeGamesByMode())) o.observe(n, { 'game.mode': mode } satisfies Attributes)
  })
  meter
    .createObservableGauge('dartcade.bridge.connections', { description: 'Connected bridges' })
    .addCallback(o => o.observe(src.bridgeConnections()))
  meter
    .createObservableGauge('dartcade.matchmaking.queue', { description: 'Players searching for a ranked game' })
    .addCallback(o => o.observe(src.matchmakingQueue()))
}
