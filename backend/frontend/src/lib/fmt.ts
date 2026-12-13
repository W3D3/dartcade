// Small formatting helpers shared across the app.
import { DAY_MS } from '$shared/time'

/** The locale every date and number in the app is formatted in. */
export const LOCALE = 'en-GB'

// Fixed 3-letter abbreviations: Intl's "short" month can render "Sept" depending on ICU data/locale.
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Midnight of the date's day, local time, in ms. */
export const startOfDay = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** Whole calendar days from `d`'s day to `now`'s day: 0 today, 1 yesterday (rounded, so a DST day is still one). */
export const calendarDaysAgo = (d: Date, now: Date): number => Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS)

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** "Mon". Fixed like MONTHS, so ICU data can't change it. */
export const weekday = (d: Date): string => WEEKDAYS[d.getDay()]

/** "24 Sep". */
export const dayMonth = (d: Date): string => `${d.getDate()} ${MONTHS[d.getMonth()]}`

/** "today", "yesterday", "3 days ago" (calendar days). */
export function daysAgo(d: Date, now: Date): string {
  const n = calendarDaysAgo(d, now)
  return n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`
}

/** "68.4"; "–" for nothing to show. */
export const dec1 = (n: number | null | undefined): string => (n == null ? '–' : n.toFixed(1))

/** "07". */
export const pad2 = (n: number): string => String(n).padStart(2, '0')

export { ordinal } from '$shared/ordinal'

/** "1 leg", "3 legs", "2 people". */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const graphemes = new Intl.Segmenter()

/** A name's initial for its avatar: "C", an emoji whole, or "?" for a blank name. */
export const initial = (name: string): string =>
  graphemes.segment(name.trim())[Symbol.iterator]().next().value?.segment.toUpperCase() ?? '?'

/** "Lena", "Lena and Max", "Lena, Max and Tom". */
export const joinNames = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
