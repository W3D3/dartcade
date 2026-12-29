// The season strip's words and numbers (Progress, Rewards boards): which season, when it started and
// ends, how far through it is and how many days are left. Dates are the viewer's own time.
import type { components } from '$lib/api/schema'
import { LOCALE } from '$lib/fmt'
import { TRACKS, isTrack, type TrackId } from '$shared/progression.js'

export type Season = components['schemas']['Season']

/** The season's rewards track; a track this page doesn't know yet (a newer server) reads as the first. */
export const trackOf = (s: Season): TrackId => (isTrack(s.track) ? s.track : TRACKS[0])

export type SeasonView = {
  /** 'SEASON 1' */
  badge: string
  name: string
  /** 'Season 1 · ends 31 Mar 2027' */
  line: string
  /** 'Started 1 Oct 2026' */
  started: string
  /** 'Ends 31 Mar 2027 · 23:59' */
  ends: string
  /** Whole days to the planned end; null once it has passed (the season runs until the next one starts). */
  daysLeft: number | null
  /** How far through the season `now` is, 0 to 100 */
  pct: number
  /** 'Level, XP and the rewards track start over in Season 2. Everything you unlocked stays yours.' */
  after: string
}

const DAY = 86_400_000
/** `timeZone`: the viewer's own when left out. */
export function seasonView(s: Season, now: Date, timeZone?: string): SeasonView {
  const day = (d: Date) => d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', timeZone })
  const time = (d: Date) => d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', timeZone })
  const start = new Date(s.startsAt)
  const end = new Date(s.endsAt)
  const left = end.getTime() - now.getTime()
  const pct = Math.round(Math.min(1, Math.max(0, (now.getTime() - start.getTime()) / (end.getTime() - start.getTime()))) * 100)
  return {
    badge: `SEASON ${s.id}`,
    name: s.name,
    line: `Season ${s.id} · ends ${day(end)}`,
    started: `Started ${day(start)}`,
    ends: `Ends ${day(end)} · ${time(end)}`,
    daysLeft: left > 0 ? Math.ceil(left / DAY) : null,
    pct,
    after: `Level, XP and the rewards track start over in Season ${s.id + 1}. Everything you unlocked stays yours.`,
  }
}
