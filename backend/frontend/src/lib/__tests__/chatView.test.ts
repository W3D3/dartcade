import { describe, expect, it } from 'vitest'
import type { ChatMessage, ChatSharePreview, ChatSummary } from '$lib/api'
import {
  dayLabel,
  filterChats,
  listTime,
  lobbyTimeline,
  membersLine,
  preview,
  seenId,
  shareCard,
  systemLine,
  threadItems,
  unreadTotal,
} from '$lib/chat/view'

const now = new Date(2026, 11, 8, 20, 42, 30)
const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).toISOString()
const user = (id: string) => ({ id, name: id, avatar: { kind: 'none' as const } })
let n = 0
const msg = (from: string | null, createdAt: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: String(++n),
  chatId: 'c1',
  kind: from === null ? 'system' : 'text',
  body: 'hi',
  createdAt,
  removed: false,
  ...(from !== null && { sender: user(from) }),
  ...extra,
})
const summary = (extra: Partial<ChatSummary>): ChatSummary => ({
  id: 'c1',
  kind: 'dm',
  title: 'lena',
  peer: user('lena'),
  members: null,
  lobbyId: null,
  gameId: null,
  last: null,
  unread: 0,
  muted: false,
  peerReadId: '0',
  canSend: true,
  ...extra,
})

describe('times', () => {
  it('says now, the clock today, the weekday this week, else the date', () => {
    expect(listTime(new Date(now.getTime() - 20_000).toISOString(), now)).toBe('now')
    expect(listTime(at(8, 19, 58), now)).toBe('19:58')
    expect(listTime(at(2, 18, 10), now)).toBe('Wed')
    expect(listTime(at(12, 18, 10).replace('2026-12', '2026-11'), now)).toBe('12 Nov')
    expect(dayLabel(at(8, 9, 0), now)).toBe('Today')
    expect(dayLabel(at(7, 22, 14), now)).toBe('Yesterday')
  })
})

describe('threadItems', () => {
  it('puts a separator before each day and groups a run of one person within five minutes', () => {
    const ms = [
      msg('lena', at(7, 22, 14)),
      msg('ann', at(8, 20, 41)),
      msg('ann', at(8, 20, 42)),
      msg('ann', at(8, 20, 50)),
      msg('lena', at(8, 20, 51)),
    ]
    const items = threadItems(ms, 'ann', now)
    expect(items.map(i => (i.kind === 'day' ? i.label : `${i.message.sender?.id}:${i.first ? 'F' : ''}${i.last ? 'L' : ''}`))).toEqual([
      'Yesterday',
      'lena:FL',
      'Today',
      'ann:F',
      'ann:L',
      'ann:FL',
      'lena:FL',
    ])
    expect(items.filter(i => i.kind === 'message' && i.mine)).toHaveLength(3)
  })
})

it('marks Seen on my newest line the friend has read', () => {
  const ms = [msg('ann', at(8, 20, 0)), msg('lena', at(8, 20, 1)), msg('ann', at(8, 20, 2)), msg('ann', at(8, 20, 3))]
  expect(seenId(ms, 'ann', ms[2].id)).toBe(ms[2].id)
  expect(seenId(ms, 'ann', '0')).toBeNull()
  expect(seenId(ms, 'ann', null)).toBeNull()
})

it('previews the last line: yours with You, a lobby with the name, cards and removed lines in words', () => {
  expect(preview(summary({ last: msg('ann', at(8, 20, 0), { body: 'see you' }) }), 'ann')).toBe('You: see you')
  expect(preview(summary({ last: msg('lena', at(8, 20, 0), { body: 'omw' }) }), 'ann')).toBe('omw')
  expect(preview(summary({ kind: 'lobby', last: msg('max', at(8, 20, 0), { body: 'ready' }) }), 'ann')).toBe('max: ready')
  expect(preview(summary({ last: msg('lena', at(8, 20, 0), { removed: true, body: '' }) }), 'ann')).toBe('Message removed')
  expect(preview(summary({ last: msg('lena', at(8, 20, 0), { kind: 'share', body: '', data: { gameId: 'g' } }) }), 'ann')).toBe(
    'Shared a match',
  )
})

it("says a group's events and who is in it", () => {
  const line = (data: ChatMessage['data']) => systemLine(msg(null, at(8, 20, 0), { body: '', data }), 'group')
  expect(line({ event: 'created', name: 'max' })).toBe('max created the group')
  expect(line({ event: 'added', name: 'tom', byName: 'max' })).toBe('max added tom to the group')
  expect(line({ event: 'renamed', name: 'max', detail: 'Tuesday crew' })).toBe('max renamed the group to Tuesday crew')
  expect(line({ event: 'left', name: 'tom' })).toBe('tom left')
  expect(preview(summary({ kind: 'group', peer: null, last: msg('mara', at(8, 20, 0), { body: 'in' }) }), 'ann')).toBe('mara: in')
  const people = ['max', 'jonas', 'ann', 'mara'].map(user)
  expect(membersLine(people, 'ann')).toBe('4 members · max, jonas, mara and you')
  expect(membersLine([user('ann')], 'ann')).toBe('1 member · you')
})

it('counts unread in chats that are not muted, and finds chats by name', () => {
  const chats = [
    summary({ unread: 2 }),
    summary({ id: 'c2', title: 'Max', unread: 4, muted: true }),
    summary({ id: 'c3', title: 'Tom', unread: 1 }),
  ]
  expect(unreadTotal(chats)).toBe(3)
  expect(filterChats(chats, ' ma').map(c => c.id)).toEqual(['c2'])
})

it('builds the shared card from the sharer, and a leg with its winner', () => {
  const preview = {
    mode: 'x01',
    config: { startScore: 501 },
    finishedAt: at(7, 21, 0),
    seat: 1,
    players: [
      { name: 'lena', placement: 2, legsWon: 2, average: 71.8 },
      { name: 'ann', placement: 1, legsWon: 3, average: 74.3 },
    ],
  } satisfies ChatSharePreview
  const card = shareCard(preview, true)
  expect(card.left).toEqual({ name: 'You', score: '3', won: true })
  expect(card.right).toEqual({ name: 'lena', score: '2', won: false })
  expect(card.line).toMatch(/^X01 · .*avg 74\.3 vs 71\.8$/)
  expect(card.leg).toBeNull()
  expect(shareCard(preview, false).left.name).toBe('ann')
  const leg = shareCard({ ...preview, leg: { index: 2, winner: 0, darts: 15, average: 100.2, checkout: 40, coords: [] } }, true).leg
  expect(leg).toEqual({ title: 'Leg 3 · won by lena', numbers: '15 darts · avg 100.2 · checkout 40' })
  expect(shareCard({ ...preview, mode: 'cricket', config: {} }, true).left.score).toBe('1st')
  expect(shareCard({ ...preview, leg: { index: 0, winner: 1, darts: 1, average: 96, checkout: 32, coords: [] } }, true).leg?.numbers).toBe(
    '1 dart · avg 96.0 · checkout 32',
  )
})

it('puts the lobby history between the lines by time, and an event ends a run', () => {
  const event = (id: string, at: string, kind: 'joined' | 'ready') => ({
    id,
    at,
    kind,
    actorUserId: 'max',
    actorName: 'max',
    data: { name: 'max' },
  })
  const ms = [msg('lena', at(8, 20, 41)), msg('lena', at(8, 20, 42)), msg('max', at(8, 20, 44))]
  const items = lobbyTimeline(ms, [event('a2', at(8, 20, 43), 'ready'), event('a1', at(8, 20, 40), 'joined')], 'ann', now)
  expect(
    items.map(i => (i.kind === 'event' ? i.activity.kind : `${i.message.sender?.id}:${i.first ? 'F' : ''}${i.last ? 'L' : ''}`)),
  ).toEqual(['joined', 'lena:F', 'lena:L', 'ready', 'max:FL'])
})
