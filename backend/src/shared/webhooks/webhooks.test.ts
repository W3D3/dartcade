import { describe, expect, it } from 'vitest'
import { SAMPLE_EVENTS, golfResult, ringOf, type WebhookEvent } from './events.js'
import { matches, sampleEnvelope, WebhookInputSchema, type WebhookInput } from './rules.js'
import { render, unknownVariables } from './template.js'

const base: WebhookInput = {
  name: 'Flash on 140+',
  enabled: true,
  event: 'visit.finished',
  conditions: { player: 'me', modes: null, myBoard: false, value: { field: 'score', op: '>=', value: 140 } },
  target: 'remote',
  boardId: null,
  method: 'POST',
  url: 'https://example.com/hook',
  headers: [],
  bodyType: 'json',
  body: '{"player": "{{player}}", "score": {{score}}}',
  timeoutMs: 5000,
  retries: 0,
  cooldownS: 0,
  signing: false,
  othersNames: false,
}

const problems = (w: Partial<WebhookInput>) => {
  const r = WebhookInputSchema.safeParse({ ...base, ...w })
  return r.success ? [] : r.error.issues.map(i => `${i.path.join('.')}: ${i.message}`)
}

describe('render', () => {
  const env = { ...sampleEnvelope('visit.finished'), player: { seat: 1, name: 'Le"na\n</x>', isYou: true } }

  it('keeps a JSON body valid whatever the names hold', () => {
    const out = render('{"text": "{{player}} scored {{score}}", "score": {{score}}, "bust": {{bust}}}', env, 'json')
    expect(JSON.parse(out)).toEqual({ text: 'Le"na\n</x> scored 140', score: 140, bust: false })
  })

  it('writes a value the event lacks as null in JSON', () => {
    expect(JSON.parse(render('{"leg": {{leg}}}', env, 'json'))).toEqual({ leg: null })
  })

  it('puts the whole event in {{payload}}', () => {
    expect(JSON.parse(render('{"e": {{payload}}}', env, 'json')).e.data.score).toBe(140)
  })

  it('encodes form and URL values', () => {
    expect(render('who={{player}}&s={{score}}', env, 'form')).toBe('who=Le%22na%0A%3C%2Fx%3E&s=140')
    expect(render('https://h/x?p={{player}}', env, 'url')).toBe('https://h/x?p=Le%22na%0A%3C%2Fx%3E')
  })

  it('strips line breaks from headers, so no header can be smuggled in', () => {
    expect(render('Bearer {{player}}', env, 'header')).toBe('Bearer Le"na</x>')
  })

  it('keeps a header Latin-1: other letters percent-encoded, Latin-1 kept', () => {
    const named = (name: string) => ({ ...env, player: { seat: 1, name, isYou: true } })
    expect(render('{{player}}', named('Łukasz 🎯'), 'header')).toBe('%C5%81ukasz %F0%9F%8E%AF')
    expect(render('{{player}}', named('Jürgen\tJ'), 'header')).toBe('Jürgen\tJ')
  })

  it('leaves an unknown variable as written and reports it', () => {
    expect(render('{{nope}}', env, 'text')).toBe('{{nope}}')
    expect(unknownVariables('{{nope}} {{ score }} {{nope}}')).toEqual(['nope'])
  })
})

describe('WebhookInputSchema', () => {
  it('takes the owner’s example', () => {
    expect(problems({})).toEqual([])
  })

  it('refuses a body that is not JSON once filled in', () => {
    expect(problems({ body: '{"p": {{player}}}' })).toEqual(['body: Not valid JSON once filled in (put text variables in quotes)'])
  })

  it('refuses addresses that are not http(s) or carry credentials', () => {
    expect(problems({ url: 'ftp://x' })).toEqual(['url: Use http:// or https://'])
    expect(problems({ url: 'https://a:b@x' })).toEqual(['url: Put credentials in a header, not the address'])
    expect(problems({ url: 'nope' })).toEqual(['url: Not a web address'])
  })

  it('refuses a number the event does not have', () => {
    expect(problems({ event: 'bust' })).toEqual(['conditions.value.field: This event has no such number'])
  })

  it('refuses reserved, broken and repeated headers', () => {
    expect(problems({ headers: [{ name: 'Host', value: 'x' }] })).toEqual(['headers.0.name: Set by Dartcade itself'])
    expect(problems({ headers: [{ name: 'X-Dartcade-Signature', value: 'x' }] })).toEqual(['headers.0.name: Set by Dartcade itself'])
    expect(problems({ headers: [{ name: 'a b', value: 'x' }] })).toEqual(['headers.0.name: Letters, digits and - only'])
    expect(problems({ headers: [{ name: 'X-Who', value: 'Łukasz' }] })).toEqual([
      'headers.0.value: Letters outside Latin-1 can’t go in a header',
    ])
    expect(
      problems({
        headers: [
          { name: 'A', value: '1' },
          { name: 'a', value: '2' },
        ],
      }),
    ).toEqual(['headers.1.name: Already set above'])
  })

  it('needs a board for a local webhook and keeps its timeout and retries short', () => {
    expect(problems({ target: 'local', timeoutMs: 8000 })).toEqual([
      'boardId: Pick the board whose bridge sends it',
      'timeoutMs: Between 1 and 5 seconds',
    ])
    expect(problems({ target: 'local', boardId: 'b', timeoutMs: 3000, retries: 2 })).toEqual(['retries: At most 1'])
  })

  it('refuses a GET with a body and a player filter on an event about no player', () => {
    expect(problems({ method: 'GET' })).toEqual(['bodyType: A GET request has no body'])
    expect(problems({ event: 'game.started', conditions: { ...base.conditions, value: null } })).toEqual([
      'conditions.player: This event is about no player',
    ])
  })
})

describe('matches', () => {
  const visit = (score: number, seat = 0): WebhookEvent => ({ kind: 'visit.finished', seat, data: { score, darts: [], bust: false } })
  const ctx = { mode: 'x01', mine: (s: number) => s === 0, onMyBoard: true }

  it('fires on the owner’s 140 and not on 139 or someone else’s', () => {
    expect(matches(base, visit(140), ctx)).toBe(true)
    expect(matches(base, visit(139), ctx)).toBe(false)
    expect(matches(base, visit(180, 1), ctx)).toBe(false)
  })

  it('filters by seat, mode and board', () => {
    const c = base.conditions
    expect(matches({ ...base, conditions: { ...c, player: { seat: 2 } } }, visit(150, 1), ctx)).toBe(true)
    expect(matches({ ...base, conditions: { ...c, modes: ['cricket'] } }, visit(150), ctx)).toBe(false)
    expect(matches({ ...base, conditions: { ...c, myBoard: true } }, visit(150), { ...ctx, onMyBoard: false })).toBe(false)
  })

  it('fires every sample event on a webhook for its kind with no conditions', () => {
    for (const e of Object.values(SAMPLE_EVENTS)) {
      const w = { event: e.kind, conditions: { player: 'any' as const, modes: null, myBoard: false, value: null } }
      expect(matches(w, e, ctx)).toBe(true)
      expect(matches({ ...w, event: e.kind === 'bust' ? 'turn' : 'bust' }, e, ctx)).toBe(false)
    }
  })

  it('never fires an Only me webhook on an event about no one', () => {
    expect(
      matches(
        { ...base, event: 'game.finished', conditions: { ...base.conditions, value: null } },
        { kind: 'game.finished', seat: null, data: { winner: null, places: [] } },
        ctx,
      ),
    ).toBe(false)
  })
})

describe('event words', () => {
  it('reads rings and golf results', () => {
    expect([ringOf(20, 3), ringOf(25, 1), ringOf(50, 2), ringOf(0, 0), ringOf(5, 2)]).toEqual([
      'treble',
      'bull',
      'double-bull',
      'miss',
      'double',
    ])
    expect([golfResult(1, 3), golfResult(2, 3), golfResult(3, 3), golfResult(5, 3), golfResult(2, 5)]).toEqual([
      'hole-in-one',
      'birdie',
      'par',
      'double-bogey+',
      'albatross',
    ])
  })
})
