// Admin user management: list accounts, set their role (admin, moderator, none), give them XP, ban them (schema/api-v1.yaml, tag admin).
import { api, type AdminUser, type AdminUserActivity, type UserAuditEntry } from '$lib/api'
import type { BanCategory } from '$shared/bans.js'
import { banLine } from '$lib/bans'
import { LOCALE, plural } from '$lib/fmt'
import { isBanCategory } from '$shared/bans.js'
import { createRequestGuard } from '$lib/requestGuard'
import { xpForLevel } from '$shared/progression.js'
import type { BadgeVariant } from '$lib/components/ui/badge/index.js'

export type { AdminUser, AdminUserActivity }

/** Every account matching `q` (blank: everyone), newest first, at most 50. Null: the request failed. */
export async function listUsers(q: string): Promise<AdminUser[] | null> {
  const res = await api.GET('/api/admin/users', { params: { query: q ? { q } : {} } })
  return res.data?.users ?? null
}

/**
 * A search whose result always reflects the latest `search(q)` call, even if the server answers
 * out of order: a quick retype can leave an older request in flight after a newer one, and
 * without this guard its (stale) result could land last and overwrite the current query's result.
 * `fetch` is `listUsers` by default; overridable so the ordering itself is testable without a
 * network call.
 */
export function createUserSearch(
  onResult: (users: AdminUser[] | null) => void,
  fetch: (q: string) => Promise<AdminUser[] | null> = listUsers,
) {
  const requests = createRequestGuard()
  return {
    search(q: string): void {
      const token = requests.start()
      const apply = (result: AdminUser[] | null) => {
        if (requests.isCurrent(token)) onResult(result)
      }
      // A network error or an unreadable answer rejects: a failure like any other, or the list stays loading for good
      void fetch(q).then(apply, () => apply(null))
    },
  }
}

export type Role = AdminUser['role']

/** The small labels next to a name in the list: role, ban and an unverified email, in that order. */
type Label = { label: string; variant: NonNullable<BadgeVariant> }
export function userLabels(user: Pick<AdminUser, 'role' | 'ban' | 'emailVerified'>): Label[] {
  const out: Label[] = []
  if (user.role === 'admin') out.push({ label: 'Admin', variant: 'host' })
  if (user.role === 'moderator') out.push({ label: 'Moderator', variant: 'alpha' })
  if (user.ban) out.push({ label: 'Banned', variant: 'banned' })
  if (!user.emailVerified) out.push({ label: 'Unverified', variant: 'bot' })
  return out
}

/** Which accounts the list shows: the filter above it. */
export const USER_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'admin', label: 'Admins' },
  { id: 'moderator', label: 'Moderators' },
  { id: 'banned', label: 'Banned' },
  { id: 'unverified', label: 'Unverified' },
] as const
export type UserFilter = (typeof USER_FILTERS)[number]['id']

export const matchesFilter = (user: Pick<AdminUser, 'role' | 'ban' | 'emailVerified'>, f: UserFilter): boolean =>
  f === 'all' ? true : f === 'banned' ? user.ban !== null : f === 'unverified' ? !user.emailVerified : user.role === f

/** Set a role (null: none). On a refusal (the last admin, or a 404 if they were just removed), the message to show inline. */
export async function setUserRole(id: string, role: Role): Promise<{ user: AdminUser } | { error: string }> {
  const res = await api.PUT('/api/admin/users/{id}/role', { params: { path: { id } }, body: { role } })
  return res.data ? { user: res.data } : { error: res.error.error }
}

/** The role changes the row menu offers: every role the account doesn't have. */
export function roleActions(current: Role): { role: Role; label: string }[] {
  return [
    { role: 'admin' as const, label: 'Make admin' },
    { role: 'moderator' as const, label: 'Make moderator' },
    { role: null, label: current === 'admin' ? 'Demote' : 'Remove role' },
  ].filter(a => a.role !== current)
}

/** The confirmation for giving `user` a role: what changes for them, and whether it takes something away. */
export function roleChange(
  user: Pick<AdminUser, 'name' | 'role'>,
  role: Role,
  isSelf: boolean,
): { title: string; body: string; confirm: string; danger: boolean } {
  const losesAdmin = user.role === 'admin' && role !== 'admin'
  const lose = losesAdmin && isSelf ? " You'll lose access to the admin pages." : ''
  if (role === 'admin') {
    return {
      title: 'Make admin?',
      body: `${user.name} will be able to manage users, feature flags, games and the system.`,
      confirm: 'Make admin',
      danger: false,
    }
  }
  if (role === 'moderator') {
    return {
      title: 'Make moderator?',
      body: `${user.name} will be able to look at any game and invalidate it, and nothing else of the admin tools.${losesAdmin ? ' They lose their admin access.' : ''}${lose}`,
      confirm: 'Make moderator',
      danger: losesAdmin,
    }
  }
  return {
    title: user.role === 'admin' ? 'Remove admin access?' : 'Remove moderator access?',
    body:
      user.role === 'admin'
        ? `${user.name} won't be able to manage users, feature flags or games anymore.${lose}`
        : `${user.name} won't be able to look at or invalidate games anymore.`,
    confirm: user.role === 'admin' ? 'Demote' : 'Remove',
    danger: true,
  }
}

/** Mark an account's email verified or unverified. On a refusal (a 404 if they were just removed), the message to show inline. */
export async function setVerified(id: string, verified: boolean): Promise<{ user: AdminUser } | { error: string }> {
  const res = await api.PUT('/api/admin/users/{id}/verified', { params: { path: { id } }, body: { verified } })
  return res.data ? { user: res.data } : { error: res.error.error }
}

export type XpGrant = { xp: number; level: number; unlocked: string[] }

/** Give an account XP (to test unlocks). On a refusal, the message to show inline. */
export async function grantXp(id: string, amount: number): Promise<{ grant: XpGrant } | { error: string }> {
  const res = await api.POST('/api/admin/users/{id}/xp', { params: { path: { id } }, body: { amount } })
  return res.data ? { grant: res.data } : { error: res.error.error }
}

/** Give the Supporter badge (`supporter`) or take it back, with the admin's note for the audit log. */
export async function setSupporter(id: string, supporter: boolean, note: string): Promise<{ user: AdminUser } | { error: string }> {
  const res = await api.PUT('/api/admin/users/{id}/supporter', { params: { path: { id } }, body: { supporter, note } })
  return res.data ? { user: res.data } : { error: res.error.error }
}

export type AuditEntry = UserAuditEntry

/** What admins did to an account or its games, newest first. Null: the request failed. */
export async function listUserAudit(id: string): Promise<AuditEntry[] | null> {
  const res = await api.GET('/api/admin/users/{id}/audit', { params: { path: { id } } })
  return res.data?.entries ?? null
}

const AUDIT_LABELS: Record<string, string> = {
  'user.ban': 'Banned',
  'user.unban': 'Unbanned',
  'user.grantXp': 'Gave XP',
  'user.supporter.grant': 'Gave the Supporter badge',
  'user.supporter.remove': 'Took back the Supporter badge',
  'user.impersonate': 'Viewed as them',
  'user.impersonate.request': 'Made a change while viewing as them',
  'user.impersonate.stop': 'Stopped viewing as them',
  'ranked.void': 'Voided a ranked game',
  'ranked.dequeue': 'Removed from the ranked queue',
  'ranked.adjust': 'Adjusted ranked rating',
  'ranked.reset': 'Reset ranked rating',
  'game.invalidate': 'Invalidated a game',
  'game.restore': 'Restored a game',
  'game.delete': 'Deleted a game',
}

/** "Banned", "Invalidated a game": the action in words; an unknown one shows as recorded. */
export function auditLabel(action: string): string {
  return AUDIT_LABELS[action] ?? action
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v)) : {})

/** A ban as one line: "Cheating until 1 Nov 2026 · note". Null for a detail without a known category. */
function banDetail(ban: Record<string, unknown>, note?: string | null): string | null {
  const category = str(ban.category)
  if (!category || !isBanCategory(category)) return null
  const until = str(ban.until)
  return [banLine({ category, until }), note].filter(Boolean).join(' · ')
}

/** The part of an entry that says what: the ban, the XP, the reason. Null for an unknown action or a detail without it. */
export function auditDetail(action: string, detail: unknown): string | null {
  const d = rec(detail)
  switch (action) {
    case 'user.ban':
      return banDetail(d, str(d.note))
    case 'user.unban':
      return d.was ? `Was: ${banDetail(rec(d.was)) ?? 'banned'}` : null
    case 'user.impersonate.request':
      return str(d.method) && str(d.route) ? `${str(d.method)} ${str(d.route)} (${String(d.status)})` : null
    case 'user.grantXp':
      return typeof d.amount === 'number' ? `+${d.amount.toLocaleString('en-US')} XP` : null
    case 'user.supporter.grant':
    case 'user.supporter.remove':
      return str(d.note)
    case 'ranked.void':
    case 'ranked.dequeue':
      return str(d.reason) && `Reason: ${str(d.reason)}`
    case 'ranked.adjust':
    case 'ranked.reset': {
      const [before, after] = [rec(d.before), rec(d.after)]
      const change =
        typeof before.rating === 'number' && typeof after.rating === 'number'
          ? `${str(d.mode) ?? ''} ${before.rating.toLocaleString('en-US')} → ${after.rating.toLocaleString('en-US')} RP${action === 'ranked.reset' ? ', placing again' : ''}`.trim()
          : null
      return [change, str(d.reason) && `Reason: ${str(d.reason)}`].filter(Boolean).join(' · ') || null
    }
    case 'game.invalidate':
      return str(d.reason) && `Reason: ${str(d.reason)}`
    case 'game.restore':
    case 'game.delete': {
      const reason = str(d.wasInvalidatedFor)
      return reason && `Had been invalidated: ${reason}`
    }
    default:
      return null
  }
}

// The list doesn't carry an account's XP, so "level 50" is what level 50 costs from zero
export const XP_QUICK_AMOUNTS = [
  { label: '+1,000', amount: 1000 },
  { label: '+10,000', amount: 10_000 },
  { label: 'To level 50', amount: xpForLevel(50) },
]

/** "Now level 12 · 3,400 XP · 2 new unlocks", after a grant. */
export function grantSummary(g: XpGrant): string {
  const n = g.unlocked.length
  return `Now level ${g.level} · ${g.xp.toLocaleString('en-US')} XP · ${plural(n, 'new unlock')}`
}

export type RankedMode = '1v1' | '2v2'
export type RatingChange = { mode: RankedMode; reason: string } & ({ kind: 'set'; rating: number } | { kind: 'reset' })

/** Set an account's rating in a mode, or send it back to placement. On a refusal, the message to show inline. */
export async function changeRating(id: string, change: RatingChange): Promise<{ ok: true } | { error: string }> {
  const params = { path: { id } }
  const res =
    change.kind === 'set'
      ? await api.POST('/api/admin/users/{id}/ranked/adjust', {
          params,
          body: { mode: change.mode, rating: change.rating, reason: change.reason },
        })
      : await api.POST('/api/admin/users/{id}/ranked/reset', { params, body: { mode: change.mode, reason: change.reason } })
  return res.data ? { ok: true } : { error: res.error.error }
}

/** Ban an account (until: ISO end, null for good). On a refusal (yourself, an admin, a past end), the message to show inline. */
export async function banUser(
  id: string,
  body: { category: BanCategory; note: string | null; until: string | null },
): Promise<{ user: AdminUser } | { error: string }> {
  const res = await api.PUT('/api/admin/users/{id}/ban', { params: { path: { id } }, body })
  return res.data ? { user: res.data } : { error: res.error.error }
}

/** Lift an account's ban. */
export async function unbanUser(id: string): Promise<{ user: AdminUser } | { error: string }> {
  const res = await api.DELETE('/api/admin/users/{id}/ban', { params: { path: { id } } })
  return res.data ? { user: res.data } : { error: res.error.error }
}

/** "17 Oct 2026, 14:05", for the joined column. Blank for an unparsable date. */
export function joinedDate(iso: string): string {
  const d = new Date(iso)
  return isNaN(d.getTime())
    ? ''
    : d.toLocaleString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** The last login column's text: the joined-style date and time, or "—" for a user who never signed back in. */
export function lastLoginText(iso: string | null): string {
  return iso === null ? '—' : joinedDate(iso)
}

/** Sorts ISO timestamps ascending; a null (never logged in) always sorts after a real one, in either direction. */
export function compareLastLogin(a: string | null, b: string | null): number {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a < b ? -1 : 1
}

// v2: Verified became visible by default; bumped so that default applies once more, over any stored choice.
const USERS_COLUMNS_KEY = 'dartcade_admin_users_columns_v2'

function isVisibilityState(v: unknown): v is Record<string, boolean> {
  return !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(x => typeof x === 'boolean')
}

/** The users table's saved column visibility, or {} if there's none (or it doesn't parse). */
export function loadColumnVisibility(storage: Pick<Storage, 'getItem'> | null): Record<string, boolean> {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(USERS_COLUMNS_KEY) ?? 'null')
    return isVisibilityState(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export function saveColumnVisibility(storage: Pick<Storage, 'setItem'> | null, visibility: Record<string, boolean>): void {
  try {
    storage?.setItem(USERS_COLUMNS_KEY, JSON.stringify(visibility))
  } catch {
    // Storage full or blocked: visibility just doesn't persist
  }
}

/** One account's bridges, games and darts, for its expanded row. Null: the request failed. */
export async function loadUserActivity(id: string): Promise<AdminUserActivity | null> {
  const res = await api.GET('/api/admin/users/{id}/activity', { params: { path: { id } } })
  return res.data ?? null
}

/** "3 / 5" for the Bridges column: connected out of all paired. */
export const bridgesText = (b: AdminUser['bridges']): string => `${b.connected} / ${b.total}`

/** "12 manual (8%)": how much of `total` was typed in by hand; "none manual" when nothing was. */
export function manualShare(manual: number, total: number): string {
  if (manual === 0) return 'none manual'
  return `${manual.toLocaleString('en-US')} manual (${Math.round((manual / total) * 100)}%)`
}
