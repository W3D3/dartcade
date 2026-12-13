// What the chat screens show (Chat, Chat-Phone, Chat-Drawer boards), as pure functions of the
// messages and the clock: list times, day separators, grouped bubbles, Seen, previews, the badge.
import type { ChatMessage, ChatSharePreview, ChatSummary } from '$lib/api'
import type { LobbyActivity } from '$lib/api/lobby-ws'
import { calendarDaysAgo, dayMonth, ordinal, pad2, plural, weekday } from '$lib/fmt'
import { rulesOf } from '$lib/gameViews/rules'
import { gameTitle } from '$shared/gameNames'

/** A message sent by this client that the server has not confirmed yet, or that failed. */
export type PendingMessage = { clientId: string; text: string; failed: boolean; error?: string; at: string }

const clock = (d: Date): string => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`

/** A chat row's time: "now", "20:42" today, "Tue" this week, else "12 Nov". */
export function listTime(iso: string, now: Date): string {
  const d = new Date(iso)
  if (now.getTime() - d.getTime() < 60_000) return 'now'
  const days = calendarDaysAgo(d, now)
  if (days === 0) return clock(d)
  return days < 7 ? weekday(d) : dayMonth(d)
}

/** A day separator: Today, Yesterday, "Tue" this week, else "12 Nov". */
export function dayLabel(iso: string, now: Date): string {
  const days = calendarDaysAgo(new Date(iso), now)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return days < 7 ? weekday(new Date(iso)) : dayMonth(new Date(iso))
}

export const timeOf = (iso: string): string => clock(new Date(iso))

/** One line of a thread: a day separator, or a message with how it sits in its group. */
export type ThreadItem =
  | { kind: 'day'; key: string; label: string }
  | {
      kind: 'message'
      key: string
      message: ChatMessage
      mine: boolean
      /** First of a run by the same person: their avatar and (in a group chat) name go here. */
      first: boolean
      /** Last of the run: the bubble's tail and the time. */
      last: boolean
    }

// Lines by the same person within this of each other are one group
const GROUP_MS = 5 * 60_000

const sameRun = (a: ChatMessage, b: ChatMessage): boolean =>
  a.kind === 'text' &&
  b.kind === 'text' &&
  a.sender?.id === b.sender?.id &&
  Date.parse(b.createdAt) - Date.parse(a.createdAt) < GROUP_MS &&
  calendarDaysAgo(new Date(a.createdAt), new Date(b.createdAt)) === 0

/** The thread as rows, oldest first: a separator before each new day, runs of one person's lines grouped. */
export function threadItems(messages: readonly ChatMessage[], myId: string, now: Date): ThreadItem[] {
  const items: ThreadItem[] = []
  messages.forEach((m, i) => {
    const prev = messages.at(i - 1)
    const next = messages.at(i + 1)
    if (i === 0 || !prev || calendarDaysAgo(new Date(prev.createdAt), new Date(m.createdAt)) !== 0)
      items.push({ kind: 'day', key: `day-${m.id}`, label: dayLabel(m.createdAt, now) })
    items.push({
      kind: 'message',
      key: m.id,
      message: m,
      mine: m.sender?.id === myId,
      first: i === 0 || !prev || !sameRun(prev, m),
      last: !next || !sameRun(m, next),
    })
  })
  return items
}

/** My newest message the other side has read (it gets "Seen"); null when none. */
export function seenId(messages: readonly ChatMessage[], myId: string, peerReadId: string | null): string | null {
  if (peerReadId === null) return null
  const read = Number(peerReadId)
  const mine = messages.filter(m => m.sender?.id === myId && Number(m.id) <= read)
  return mine.at(-1)?.id ?? null
}

/** What a message says in one line (the list's preview, a toast); `kind` is its chat's. */
export function lineOf(m: ChatMessage, kind: ChatSummary['kind'] = 'dm'): string {
  if (m.removed) return 'Message removed'
  switch (m.kind) {
    case 'text':
      return m.body
    case 'share':
      return m.data?.leg === undefined ? 'Shared a match' : 'Shared a leg'
    case 'invite':
      return `Lobby invite · ${m.data?.name ?? ''}`
    case 'system':
      return systemLine(m, kind)
  }
}

/** A lobby's, game's or group's event, as its system line says it. */
export function systemLine(m: ChatMessage, kind: ChatSummary['kind'] = 'lobby'): string {
  const who = m.data?.name ?? 'Someone'
  switch (m.data?.event) {
    case 'created':
      return kind === 'group' ? `${who} created the group` : `Lobby created by ${who}`
    case 'added':
      return `${m.data.byName ?? 'Someone'} added ${who} to the group`
    case 'renamed':
      return `${who} renamed the group to ${m.data.detail ?? ''}`.trim()
    case 'joined':
      return `${who} joined`
    case 'left':
      return `${who} left`
    case 'ready':
      return `${who} is ready`
    case 'game':
      return `${who} changed the game to ${m.data.detail ?? ''}`.trim()
    case undefined:
      return ''
  }
}

/** A group header's line: "6 members · Max, Jonas, Mara, Lena, Tom and you". */
export function membersLine(members: readonly { id: string; name: string }[], myId: string): string {
  const others = members.filter(m => m.id !== myId).map(m => m.name)
  const names = members.some(m => m.id === myId) ? [...others, 'you'] : others
  const list = names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  return `${members.length} ${members.length === 1 ? 'member' : 'members'} · ${list}`
}

/** A chat row's second line: "You: …" for your own, "Max: …" in a lobby, the line alone in a DM. */
export function preview(chat: ChatSummary, myId: string): string {
  const last = chat.last
  if (!last) return chat.kind === 'lobby' ? 'Say hi to the lobby' : 'No messages yet'
  const line = lineOf(last, chat.kind)
  if (last.sender?.id === myId) return `You: ${line}`
  return chat.kind === 'dm' || !last.sender ? line : `${last.sender.name}: ${line}`
}

/** Unread messages across chats that aren't muted: the badge on the Chats button. */
export const unreadTotal = (chats: readonly ChatSummary[]): number => chats.reduce((n, c) => n + (c.muted ? 0 : c.unread), 0)

/** Chats whose name matches the search (ignoring case). */
export const filterChats = (chats: readonly ChatSummary[], q: string): ChatSummary[] => {
  const term = q.trim().toLowerCase()
  return term === '' ? [...chats] : chats.filter(c => c.title.toLowerCase().includes(term))
}

/** The quick replies under a thread (Chat, Chat-Phone boards) and in a lobby (Lobby-Chat). */
export const DM_REPLIES = ['On my way', 'Ready', 'Rematch?', 'Good game'] as const
export const GROUP_REPLIES = ['In', 'Out', 'Running late', 'Good game'] as const
export const LOBBY_REPLIES = ['Ready', 'One sec', 'Let’s go', 'Good game'] as const
/** One-tap reactions during a match (Match-Chat, Match-Chat-Phone boards). */
export const MATCH_REACTIONS = ['Nice shot!', 'Unlucky', 'Shot!', 'Good game'] as const
/** The quick-reactions popover behind the smiley. */
export const EMOJI = ['🎯', '🔥', '👏', '😂', '😅', '😮', '👍', '🙏', '💯', '🍻'] as const

type CardSide = { name: string; score: string; won: boolean }
/**
 * A shared game's card (Match shared on the Chat board): the sharer's seat against the best other
 * one and a rules line; for a shared leg also who won it and their numbers.
 */
export type ShareCard = { left: CardSide; right: CardSide | null; line: string; leg: { title: string; numbers: string } | null }

export function shareCard(p: ChatSharePreview, sharedByMe: boolean): ShareCard {
  const byPlace = [...p.players].sort((a, b) => a.placement - b.placement)
  const mine = p.players.at(p.seat) ?? byPlace[0]
  const other = byPlace.find(x => x !== mine) ?? null
  const x01 = p.mode === 'x01'
  const side = (seat: ChatSharePreview['players'][number]): CardSide => ({
    name: seat === mine && sharedByMe ? 'You' : seat.name,
    score: x01 ? String(seat.legsWon ?? 0) : ordinal(seat.placement),
    won: seat.placement === 1,
  })
  const avgs =
    x01 && mine.average !== undefined
      ? `avg ${mine.average.toFixed(1)}${other?.average !== undefined ? ` vs ${other.average.toFixed(1)}` : ''}`
      : ''
  const leg = p.leg
  return {
    left: side(mine),
    right: other && side(other),
    line: [gameTitle(p.mode), rulesOf(p.mode, p.config, p.players.length), avgs].filter(Boolean).join(' · '),
    leg: leg
      ? {
          title: `Leg ${leg.index + 1} · won by ${leg.winner === p.seat && sharedByMe ? 'you' : (p.players.at(leg.winner)?.name ?? '')}`,
          numbers: `${plural(leg.darts, 'dart')} · avg ${leg.average.toFixed(1)} · checkout ${leg.checkout}`,
        }
      : null,
  }
}

/** The two lists merged by id (a later copy replaces an earlier one), oldest first. */
export function mergeMessages(a: readonly ChatMessage[], b: readonly ChatMessage[]): ChatMessage[] {
  const map = new Map(a.map(m => [m.id, m]))
  for (const m of b) map.set(m.id, m)
  return [...map.values()].sort((x, y) => Number(x.id) - Number(y.id))
}

export const nowIso = (): string => new Date().toISOString()

/** A send's own id (the server returns the same message for a retry). getRandomValues, as randomUUID needs a secure context. */
export function newClientId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')
}

/** A lobby chat's line: a message (grouped as in a thread) or something that happened in the lobby. */
export type LobbyItem = Extract<ThreadItem, { kind: 'message' }> | { kind: 'event'; key: string; activity: LobbyActivity }

/**
 * A lobby's chat (Lobby-Chat board): its messages and its history (joined, ready, the game changed,
 * …) in time order, oldest first. An event ends a run of one person's lines.
 */
export function lobbyTimeline(messages: readonly ChatMessage[], activity: readonly LobbyActivity[], myId: string, now: Date): LobbyItem[] {
  const events = activity.map(a => ({ at: Date.parse(a.at), item: { kind: 'event' as const, key: `event-${a.id}`, activity: a } }))
  const lines = threadItems(messages, myId, now).flatMap(i =>
    i.kind === 'message' ? [{ at: Date.parse(i.message.createdAt), item: i }] : [],
  )
  const merged = [...events, ...lines].sort((a, b) => a.at - b.at).map(x => x.item)
  return merged.map((item, i) => {
    if (item.kind === 'event') return item
    const prev = merged.at(i - 1)
    const next = merged.at(i + 1)
    return { ...item, first: item.first || i === 0 || prev?.kind === 'event', last: item.last || next?.kind === 'event' }
  })
}
