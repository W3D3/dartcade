// The JSON every event is sent as, its template variables, and the renderer that puts them into a
// URL, a header or a body with the escaping each place needs (spec: Payload, Variables, Escaping).
import type { WebhookEvent } from './events.js'

export type Envelope = {
  event: WebhookEvent['kind']
  timestamp: string
  game: { id: string; mode: string; modeName: string }
  board: { id: string; name: string } | null
  /** The event's subject; `seat` is 1-based. */
  player: { seat: number; name: string; isYou: boolean } | null
  data: WebhookEvent['data']
}

type Scalar = string | number | boolean | null

/** Every variable, in the insert menu's order, with what it holds. */
export const VARIABLES = [
  { name: 'event', about: 'The event, e.g. visit.finished' },
  { name: 'player', about: 'The player’s name' },
  { name: 'seat', about: 'The player’s seat, from 1' },
  { name: 'isYou', about: 'Whether the player is you (true or false)' },
  { name: 'score', about: 'The visit’s or the dart’s score' },
  { name: 'darts', about: 'The visit’s darts, e.g. T20 T20 S20' },
  { name: 'segment', about: 'The dart’s segment, e.g. T20' },
  { name: 'number', about: 'The dart’s number (25 or 50 for the bull)' },
  { name: 'multiplier', about: 'The dart’s multiplier, 0 to 3' },
  { name: 'ring', about: 'single, double, treble, bull, double-bull or miss' },
  { name: 'dart', about: 'Which dart of the visit, 1 to 3' },
  { name: 'bust', about: 'Whether the visit was a bust' },
  { name: 'leg', about: 'The leg number' },
  { name: 'match', about: 'Whether the checkout won the match' },
  { name: 'winner', about: 'The winner’s name' },
  { name: 'hole', about: 'The minigolf hole' },
  { name: 'strokes', about: 'The strokes on the hole' },
  { name: 'par', about: 'The hole’s par' },
  { name: 'toPar', about: 'Strokes against par, e.g. -1' },
  { name: 'result', about: 'birdie, par, bogey, …' },
  { name: 'mode', about: 'The game mode’s id, e.g. x01' },
  { name: 'modeName', about: 'The game mode’s name, e.g. X01' },
  { name: 'game', about: 'The game’s id' },
  { name: 'board', about: 'The board’s name' },
  { name: 'boardId', about: 'The board’s id' },
  { name: 'timestamp', about: 'When it happened (ISO 8601)' },
  { name: 'payload', about: 'The whole event as JSON' },
] as const

export type VariableName = (typeof VARIABLES)[number]['name']
const NAMES: ReadonlySet<string> = new Set(VARIABLES.map(v => v.name))

/** Each variable's value for one event; null where the event has none. */
export function variablesOf(env: Envelope): Record<Exclude<VariableName, 'payload'>, Scalar> {
  const d: Record<string, unknown> = env.data
  const scalar = (k: string): Scalar => {
    const v = d[k]
    return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : null
  }
  return {
    event: env.event,
    player: env.player?.name ?? null,
    seat: env.player?.seat ?? null,
    isYou: env.player?.isYou ?? null,
    score: scalar('score'),
    darts: Array.isArray(d.darts) ? d.darts.join(' ') : null,
    segment: scalar('segment'),
    number: scalar('number'),
    multiplier: scalar('multiplier'),
    ring: scalar('ring'),
    dart: scalar('dart'),
    bust: scalar('bust'),
    leg: scalar('leg'),
    match: scalar('match'),
    winner: scalar('winner'),
    hole: scalar('hole'),
    strokes: scalar('strokes'),
    par: scalar('par'),
    toPar: scalar('toPar'),
    result: scalar('result'),
    mode: env.game.mode,
    modeName: env.game.modeName,
    game: env.game.id,
    board: env.board?.name ?? null,
    boardId: env.board?.id ?? null,
    timestamp: env.timestamp,
  }
}

/** Where a template is rendered into: each escapes values its own way. */
export type RenderTarget = 'json' | 'form' | 'text' | 'url' | 'header'

const VAR = /\{\{\s*([A-Za-z]+)\s*\}\}/g

function escape(v: Scalar, to: RenderTarget): string {
  switch (to) {
    case 'json':
      // A string's escaped content, so it can sit inside quotes; a number or boolean as its literal
      return typeof v === 'string' ? JSON.stringify(v).slice(1, -1) : String(v)
    case 'form':
    case 'url':
      return encodeURIComponent(v ?? '')
    case 'text':
      return String(v ?? '')
    case 'header':
      // A header carries Latin-1 only: other characters (Łukasz, an emoji) are percent-encoded, control characters dropped
      return String(v ?? '').replace(/[^\t\x20-\x7e\x80-\xff]/gu, c => {
        const n = c.codePointAt(0) ?? 0
        return n < 0x20 || n === 0x7f ? '' : encodeURIComponent(c)
      })
  }
}

/** The template with its variables filled in; an unknown variable is left as written. */
export function render(template: string, env: Envelope, to: RenderTarget): string {
  const vars: Record<string, Scalar> = variablesOf(env)
  return template.replace(VAR, (whole, name: string) => {
    if (name === 'payload') return to === 'json' ? JSON.stringify(env) : escape(JSON.stringify(env), to)
    return Object.hasOwn(vars, name) ? escape(vars[name], to) : whole
  })
}

/** The `{{names}}` a template uses that aren't variables. */
export function unknownVariables(template: string): string[] {
  return [...new Set([...template.matchAll(VAR)].map(m => m[1]).filter(n => !NAMES.has(n)))]
}
