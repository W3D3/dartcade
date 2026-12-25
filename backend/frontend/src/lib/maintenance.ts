// The maintenance notice an admin posts (#/admin/maintenance): fetched at start, polled once a minute
// (signed-out pages too) and replaced at once by the /ws/me push (lib/lobby/sockets.ts). What the
// banner and the chip show is `bannerState`, pure, from the notice and the clock.
import { derived, readable, writable } from 'svelte/store'
import { api } from '$lib/api'
import type { components } from '$lib/api/schema'
import { dayMonth, hourMinute, weekday } from '$lib/fmt'
import { sessionStore } from '$lib/returnTo'
import { noticeShown } from '$shared/maintenance'

export type Notice = components['schemas']['MaintenanceNotice']

/** notice: no window start; upcoming: before it; soon: its last 15 minutes, when the banner can't be dismissed; live: inside it. */
export type Phase = 'notice' | 'upcoming' | 'soon' | 'live'

export type BannerState = {
  notice: Notice
  phase: Phase
  /** "Planned maintenance: Sat 28 Dec, 02:00 to 04:00 (your time)", or null without a window. */
  window: string | null
  /** "in 3 h 20 min", "Maintenance in progress", or null without a start. */
  status: string | null
  dismissible: boolean
}

export const SOON_MS = 15 * 60_000
const POLL_MS = 60_000
const DISMISSED_KEY = 'dartcade.maintenance.dismissed'

const at = (d: Date) => `${weekday(d)} ${dayMonth(d)}, ${hourMinute(d)}`
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** The planned window in the viewer's time zone, or null without one. */
export function windowLine(n: Notice): string | null {
  const start = n.startsAt ? new Date(n.startsAt) : null
  const end = n.endsAt ? new Date(n.endsAt) : null
  if (start && end) {
    const to = sameDay(start, end) ? hourMinute(end) : at(end)
    return `Planned maintenance: ${at(start)} to ${to} (your time)`
  }
  if (start) return `Planned maintenance: ${at(start)} (your time)`
  if (end) return `Until ${at(end)} (your time)`
  return null
}

/** Time left, rounded up to the minute: "45 min", "3 h 20 min", "2 d 4 h". */
export function untilText(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`
  return h % 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${Math.floor(h / 24)} d`
}

export function bannerState(n: Notice | null, now: number): BannerState | null {
  if (!n || !noticeShown(n, new Date(now))) return null
  const start = n.startsAt ? Date.parse(n.startsAt) : null
  const phase: Phase = start === null ? 'notice' : now >= start ? 'live' : start - now <= SOON_MS ? 'soon' : 'upcoming'
  const status = start === null ? null : phase === 'live' ? 'Maintenance in progress' : `in ${untilText(start - now)}`
  return { notice: n, phase, window: windowLine(n), status, dismissible: phase !== 'soon' }
}

/** The notice as the server last said; null: none. */
export const maintenanceNotice = writable<Notice | null>(null)

/** Now, ticking every 15 s while something reads it. */
export const clock = readable(Date.now(), set => {
  set(Date.now())
  const id = setInterval(() => set(Date.now()), 15_000)
  return () => clearInterval(id)
})

function readDismissed(): string | null {
  try {
    return sessionStore()?.getItem(DISMISSED_KEY) ?? null
  } catch {
    return null
  }
}

// The version (updatedAt) this tab dismissed: an edited notice shows again
const dismissedVersion = writable(readDismissed())

/** Hides the banner for this notice's version, for this browser session. */
export function dismissNotice(n: Notice): void {
  dismissedVersion.set(n.updatedAt)
  try {
    sessionStore()?.setItem(DISMISSED_KEY, n.updatedAt)
  } catch {
    // Blocked storage: dismissed until the page reloads
  }
}

/** What to show now; `hidden`: dismissed, so only the chip shows it. */
export const maintenance = derived([maintenanceNotice, clock, dismissedVersion], ([n, now, dismissed]) => {
  const state = bannerState(n, now)
  return state && { ...state, hidden: state.dismissible && dismissed === state.notice.updatedAt }
})

async function refresh(): Promise<void> {
  const res = await api.GET('/api/maintenance').catch(() => null)
  if (res?.data) maintenanceNotice.set(res.data.notice ?? null)
}

let started = false
/** Fetches the notice and polls it once a minute while the tab is visible; App.svelte calls it once. */
export function startMaintenance(): void {
  if (started) return
  started = true
  void refresh()
  setInterval(() => {
    if (!document.hidden) void refresh()
  }, POLL_MS)
}
