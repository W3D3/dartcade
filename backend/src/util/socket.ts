import type { RawData, WebSocket } from 'ws'

/**
 * Whether the socket is still open. A function rather than an inline check, so a check after
 * an await isn't narrowed away: readyState can change across the await, though TS doesn't see it.
 */
export function isOpen(socket: WebSocket): boolean {
  return socket.readyState === socket.OPEN
}

/** Runs `fn` once when the socket goes: 'error' is followed by 'close', whichever comes first. `code` and `reason` are the close code and reason (none after an error). */
export function onceGone(socket: WebSocket, fn: (code?: number, reason?: string) => void): void {
  let gone = false
  const onGone = (code?: number, reason?: string) => {
    if (gone) return
    gone = true
    fn(code, reason)
  }
  socket.on('close', (code: number, reason?: Buffer) => onGone(code, reason?.toString()))
  socket.on('error', () => onGone())
}

// ws hands over a Buffer (its default binaryType); the other forms are handled for completeness
export function rawText(raw: RawData): string {
  if (Array.isArray(raw)) return Buffer.concat(raw).toString()
  return Buffer.isBuffer(raw) ? raw.toString() : Buffer.from(raw).toString()
}
