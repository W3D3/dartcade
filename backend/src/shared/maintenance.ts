// The maintenance notice's rules, shared by the API (api/maintenance.ts) and the SPA (the admin
// form, the banner).
import { CONTROL_CHARS } from './names.js'

export const MAINTENANCE_MAX = 280

export type NoticeInput = { message: string; startsAt?: string | null; endsAt?: string | null }

/** The message as stored: one line, NFC, no control characters, trimmed. */
export function cleanNoticeMessage(raw: string): string {
  return raw.normalize('NFC').replace(/\s+/g, ' ').replace(new RegExp(CONTROL_CHARS.source, 'g'), '').trim()
}

/** What is wrong with a notice about to be saved, or null. `now` rejects a window already over. */
export function noticeProblem(n: NoticeInput, now: Date): string | null {
  const message = cleanNoticeMessage(n.message)
  if (!message) return 'Write a message'
  if (Array.from(message).length > MAINTENANCE_MAX) return `At most ${MAINTENANCE_MAX} characters`
  const starts = n.startsAt ? Date.parse(n.startsAt) : null
  const ends = n.endsAt ? Date.parse(n.endsAt) : null
  if (Number.isNaN(starts) || Number.isNaN(ends)) return 'Not a valid date and time'
  if (starts !== null && ends !== null && ends <= starts) return 'The end must be after the start'
  if (ends !== null && ends <= now.getTime()) return 'The end has already passed'
  return null
}

/** Whether players still see a notice: until it is cleared or its end has passed. */
export const noticeShown = (n: { endsAt?: string | Date | null }, now: Date): boolean =>
  !n.endsAt || new Date(n.endsAt).getTime() > now.getTime()
