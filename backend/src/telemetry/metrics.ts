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
export const bridgeEvents = meter.createCounter('dartcade.bridge.events', {
  description:
    'Events from bridges, by outcome (stored, duplicate: a replay of a stored one, telemetry: acked unstored); not by kind, which a bridge names freely',
})
export const bridgeEventLag = meter.createHistogram('dartcade.bridge.event.lag', {
  description: 'From the Board Manager seeing an event to the backend storing it (replays after an outage included)',
  unit: 's',
})
export const bmRequestDuration = meter.createHistogram('dartcade.bridge.bm_request.duration', {
  description: 'Board Manager calls relayed through a bridge, by bm.op and outcome (ok, error, timeout, offline)',
  unit: 's',
})
export const matchmakingWait = meter.createHistogram('dartcade.matchmaking.wait', {
  description: 'How long a side searched before its ranked match was found, by game.mode',
  unit: 's',
})

// What bridges forward as bridge.telemetry (bridge-gw/telemetry.ts), by bridge.version, bm.flavour and os
export const bridgeBmLinks = meter.createCounter('dartcade.bridge.bm.links', {
  description: 'Board Manager events socket going up or down, by bm.link (up, down)',
})
export const bridgeFrames = meter.createCounter('dartcade.bridge.frames', {
  description: 'Board Manager state frames a bridge read, by bm.path (ws, poll)',
})
export const lightsBoardResets = meter.createCounter('dartcade.lights.board_resets', {
  description: 'Board resets after a light effect, by outcome (sent, failed, or why it was skipped)',
})
export const bridgeDarts = meter.createCounter('dartcade.bridge.darts', { description: 'Darts bridges reported' })
export const bridgeRefusedFrames = meter.createCounter('dartcade.bridge.frames.refused', {
  description: 'Board Manager state frames a bridge could not read',
})
export const bridgeTakeoutDuration = meter.createHistogram('dartcade.bridge.takeout.duration', {
  description: 'From takeout started to finished',
  unit: 's',
})
export const bridgeBacklog = meter.createHistogram('dartcade.bridge.backlog', {
  description: 'Game events a bridge holds unacked, per batch',
})
export const bridgeAckLag = meter.createHistogram('dartcade.bridge.ack.lag', {
  description: 'Age of the oldest unacked game event on a bridge',
  unit: 's',
})
export const bridgeLogs = meter.createCounter('dartcade.bridge.logs', {
  description: 'Warnings and errors bridges logged, by log.level (dropped: left out of a batch)',
})
export const bridgeClockSkew = meter.createHistogram('dartcade.bridge.clock.skew', {
  description: "How far a bridge machine's clock is ahead of the server's (negative behind)",
  unit: 's',
})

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
