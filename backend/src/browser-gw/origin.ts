import type { FastifyRequest } from 'fastify'
import type { WebSocket } from 'ws'
import { appOrigins } from '../auth/origins.js'
import { WsCloseCode } from '../schema/game-ws.js'

/**
 * A browser always names the page that opens a socket, and the cookie goes along whatever page it
 * is, so a socket from another site's page is closed. No Origin: not a browser (a script, a kiosk helper).
 */
export function originAllowed(
  req: Pick<FastifyRequest, 'headers' | 'protocol' | 'hostname'>,
  allowed: readonly string[] = appOrigins,
): boolean {
  const origin = req.headers.origin
  if (origin === undefined) return true
  return origin === `${req.protocol}://${req.hostname}` || allowed.includes(origin)
}

/** Closes a socket opened from a page that isn't the app's; true when it was. */
export function refuseForeignOrigin(socket: WebSocket, req: FastifyRequest): boolean {
  if (originAllowed(req)) return false
  socket.close(WsCloseCode.Forbidden, 'origin not allowed')
  return true
}
