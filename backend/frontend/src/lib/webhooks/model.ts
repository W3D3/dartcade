// The Settings › Webhooks model: calls, the editor's draft, the words on the list, the checks
// (the server's own schema). Design: docs/superpowers/specs/2026-12-26-webhooks-design.md
import { z } from 'zod'
import { api } from '../api/client.js'
import type { components } from '../api/schema.js'
import { gameTitle } from '$shared/gameNames.js'
import { isEventKind, WEBHOOK_EVENTS } from '$shared/webhooks/events.js'
import { ConditionsSchema, sampleEnvelope, WEBHOOK_LIMITS, WebhookInputSchema, type WebhookInput } from '$shared/webhooks/rules.js'
import { render } from '$shared/webhooks/template.js'

export type Webhook = components['schemas']['Webhook']
export type Delivery = components['schemas']['WebhookDelivery']
/** A board a local webhook can be sent from. */
export type WebhookBoard = Pick<components['schemas']['Board'], 'id' | 'name' | 'online' | 'canSendWebhooks'>
export type TestResult = components['schemas']['WebhookTestResult']

/** The entry of `list` a dropdown's string names, so a Select's value narrows without a cast. */
export const pick = <T extends string>(list: readonly T[], v: string): T | undefined => list.find(x => x === v)

/** A header in the editor: `set` when the server holds a value, which an empty field keeps. */
export type DraftHeader = { name: string; value: string; set: boolean }
export type Draft = Omit<WebhookInput, 'headers'> & { headers: DraftHeader[] }

export function blankDraft(): Draft {
  return {
    name: '',
    enabled: true,
    event: 'visit.finished',
    conditions: { player: 'me', modes: null, myBoard: false, value: { field: 'score', op: '>=', value: 140 } },
    target: 'remote',
    boardId: null,
    method: 'POST',
    url: '',
    headers: [],
    bodyType: 'json',
    body: '{\n  "event": "{{event}}",\n  "player": "{{player}}",\n  "score": {{score}}\n}',
    timeoutMs: WEBHOOK_LIMITS.timeoutMs.remote.default,
    retries: 0,
    cooldownS: 0,
    signing: false,
    othersNames: false,
  }
}

export function draftOf(w: Webhook): Draft {
  return {
    name: w.name,
    enabled: w.enabled,
    event: isEventKind(w.event) ? w.event : 'visit.finished',
    conditions: ConditionsSchema.catch(blankDraft().conditions).parse(w.conditions),
    target: w.target,
    boardId: w.boardId,
    method: w.method,
    url: w.url,
    headers: w.headers.map(h => ({ name: h.name, value: '', set: true })),
    bodyType: w.bodyType,
    body: w.body,
    timeoutMs: w.timeoutMs,
    retries: w.retries,
    cooldownS: w.cooldownS,
    signing: w.signing,
    othersNames: w.othersNames,
  }
}

/** The request body: a saved header left empty is sent without a value, so the server keeps it. */
export function inputOf(d: Draft): components['schemas']['WebhookInput'] {
  return { ...d, headers: d.headers.map(h => (h.set && h.value === '' ? { name: h.name } : { name: h.name, value: h.value })) }
}

/** What's wrong with the draft, by field path (`url`, `headers.0.name`), from the server's schema. */
// A saved header left empty keeps its value on the server, so it is checked as if it had one
export function draftProblems(d: Draft): Map<string, string> {
  const r = WebhookInputSchema.safeParse({
    ...d,
    headers: d.headers.map(h => ({ name: h.name, value: h.set && h.value === '' ? 'kept' : h.value })),
  })
  const out = new Map<string, string>()
  if (!r.success) for (const i of r.error.issues) if (!out.has(i.path.join('.'))) out.set(i.path.join('.'), i.message)
  return out
}

/** The body or URL filled in with the event's sample, for the preview. */
export function preview(d: Draft, what: 'body' | 'url'): string {
  const env = sampleEnvelope(d.event)
  if (what === 'url') return render(d.url, env, 'url')
  if (d.bodyType === 'none') return ''
  const out = render(d.body, env, d.bodyType)
  if (d.bodyType !== 'json') return out
  try {
    return JSON.stringify(JSON.parse(out), null, 2)
  } catch {
    return out
  }
}

const OPS: Record<string, string> = { '>': 'over', '>=': 'or more', '=': 'exactly', '<=': 'or less', '<': 'under' }

/** The webhook's trigger in words, for the list: "A visit is finished, score 140 or more · only you". */
export function summary(w: Pick<Webhook, 'event' | 'conditions'>): string {
  const c = w.conditions
  const parts: string[] = [isEventKind(w.event) ? WEBHOOK_EVENTS[w.event].label : w.event]
  if (c.value) {
    const { field, op, value } = c.value
    parts[0] += op === '>' || op === '<' || op === '=' ? `, ${field} ${OPS[op]} ${value}` : `, ${field} ${value} ${OPS[op]}`
  }
  const who = c.player === 'me' ? 'only you' : c.player === 'any' ? null : `seat ${c.player.seat}`
  return [parts[0], who, c.modes ? c.modes.map(gameTitle).join(', ') : null, c.myBoard ? 'on your boards' : null]
    .filter(Boolean)
    .join(' · ')
}

/** The state line under a webhook: a bridge too old to send it, paused, never sent, or the last result and when. */
export function stateLine(w: Webhook, board: WebhookBoard | null, now = Date.now()): { text: string; tone: 'ok' | 'bad' | 'idle' } {
  const s = w.state
  if (w.target === 'local' && board && !board.canSendWebhooks) return { text: 'Update the board’s bridge to send it', tone: 'bad' }
  if (s.paused === 'failing') return { text: `Paused after ${s.failures} failures in a row`, tone: 'bad' }
  if (!w.enabled) return { text: 'Off', tone: 'idle' }
  if (s.lastAt === null) return { text: 'Not sent yet', tone: 'idle' }
  const when = ago(new Date(s.lastAt).getTime(), now)
  if (s.lastOk) return { text: `Last sent ${when} · ${s.lastStatus}`, tone: 'ok' }
  return { text: `Failed ${when} · ${s.lastError ?? 'error'}`, tone: 'bad' }
}

export function ago(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86_400)} d ago`
}

const ProblemsSchema = z.object({ problems: z.array(z.object({ path: z.string(), message: z.string() })) })
const ErrorSchema = z.object({ error: z.string() })

/** The server's 400 problems, by path. */
export function problemsOf(body: unknown): Map<string, string> {
  const r = ProblemsSchema.safeParse(body)
  return new Map(r.success ? r.data.problems.map(p => [p.path, p.message]) : [])
}

/** A refusal's words (`{ error }`), or null. */
function errorOf(body: unknown): string | null {
  const r = ErrorSchema.safeParse(body)
  return r.success ? r.data.error : null
}

/** The player's boards, for a local webhook's sending board; none when they can't be loaded. */
export async function listBoards(): Promise<WebhookBoard[]> {
  const { data } = await api.GET('/api/boards')
  return (data?.boards ?? []).map(b => ({ id: b.id, name: b.name, online: b.online, canSendWebhooks: b.canSendWebhooks }))
}

export async function listWebhooks() {
  const { data } = await api.GET('/api/webhooks')
  if (!data) throw new Error('load failed')
  return data
}

export type Saved =
  | { ok: true; webhook: Webhook; signingSecret: string | null }
  | { ok: false; problems: Map<string, string>; error: string | null }

export async function saveWebhook(id: string | null, d: Draft): Promise<Saved> {
  const body = inputOf(d)
  const res =
    id === null ? await api.POST('/api/webhooks', { body }) : await api.PUT('/api/webhooks/{id}', { params: { path: { id } }, body })
  if (res.data) return { ok: true, ...res.data }
  const err = errorOf(res.error)
  return {
    ok: false,
    problems: problemsOf(res.error),
    error: err === 'invalid' ? null : (err ?? 'Couldn’t save it. Try again.'),
  }
}

export async function setWebhookEnabled(id: string, enabled: boolean): Promise<Webhook | null> {
  const { data } = await api.PATCH('/api/webhooks/{id}', { params: { path: { id } }, body: { enabled } })
  return data ?? null
}

export async function deleteWebhook(id: string): Promise<boolean> {
  const { response } = await api.DELETE('/api/webhooks/{id}', { params: { path: { id } } })
  return response.ok
}

export async function duplicateWebhook(id: string) {
  const { data, error } = await api.POST('/api/webhooks/{id}/duplicate', { params: { path: { id } } })
  return data ?? { error: errorOf(error) ?? 'Couldn’t copy it' }
}

export async function rotateSecret(id: string): Promise<string | null> {
  const { data } = await api.POST('/api/webhooks/{id}/secret', { params: { path: { id } } })
  return data?.signingSecret ?? null
}

export async function testWebhook(id: string | null, d: Draft): Promise<TestResult | { problems: Map<string, string> }> {
  const { data, error } = await api.POST('/api/webhooks/test', { body: { id, webhook: inputOf(d) } })
  if (data) return data
  return { problems: problemsOf(error) }
}

export async function listDeliveries(id: string): Promise<Delivery[]> {
  const { data } = await api.GET('/api/webhooks/{id}/deliveries', { params: { path: { id } } })
  return data?.deliveries ?? []
}
