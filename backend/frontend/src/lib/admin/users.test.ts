import { describe, it, expect } from 'vitest'
import {
  auditDetail,
  createUserSearch,
  joinedDate,
  lastLoginText,
  compareLastLogin,
  loadColumnVisibility,
  saveColumnVisibility,
  roleActions,
  roleChange,
  grantSummary,
  bridgesText,
  manualShare,
  userLabels,
  matchesFilter,
  type AdminUser,
} from './users'
import { DEFAULT_EQUIPPED } from '$shared/progression.js'

function user(id: string): AdminUser {
  return {
    id,
    name: id,
    email: `${id}@example.test`,
    emailVerified: false,
    role: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    lastLoginAt: null,
    avatar: { kind: 'none' },
    equipped: DEFAULT_EQUIPPED,
    country: null,
    average: null,
    bridges: { connected: 0, total: 0 },
    ban: null,
    supporter: false,
  }
}

describe('bridges and darts text', () => {
  it('shows connected out of paired', () => {
    expect(bridgesText({ connected: 1, total: 3 })).toBe('1 / 3')
  })

  it('gives the manual share of the darts', () => {
    expect(manualShare(0, 50)).toBe('none manual')
    expect(manualShare(1234, 5000)).toBe('1,234 manual (25%)')
  })
})

describe('joinedDate', () => {
  it('formats as day month year', () => {
    expect(joinedDate('2026-01-05T12:30:00.000Z')).toMatch(/^[56] Jan 2026, \d{2}:\d{2}$/)
  })

  it('is blank for a date that does not parse', () => {
    expect(joinedDate('not a date')).toBe('')
  })
})

describe('createUserSearch', () => {
  it("keeps the latest query's result even when an older request resolves after it", async () => {
    const pending = new Map<string, (users: AdminUser[] | null) => void>()
    const fetch = (q: string) =>
      new Promise<AdminUser[] | null>(resolve => {
        pending.set(q, resolve)
      })
    const results: (AdminUser[] | null)[] = []
    const search = createUserSearch(r => results.push(r), fetch)

    search.search('a')
    search.search('b')
    // The newer request ('b') answers first; the older, slower one ('a') answers late.
    pending.get('b')?.([user('bee')])
    pending.get('a')?.([user('ay')])
    await Promise.resolve()
    await Promise.resolve()

    expect(results).toEqual([[user('bee')]])
  })

  it('applies every result when requests resolve in order', async () => {
    const results: (AdminUser[] | null)[] = []
    const search = createUserSearch(
      r => results.push(r),
      q => Promise.resolve(q ? [user(q)] : []),
    )

    search.search('a')
    await Promise.resolve()
    search.search('b')
    await Promise.resolve()

    expect(results).toEqual([[user('a')], [user('b')]])
  })

  it('reports a request that throws (network error, unreadable answer) as a failure', async () => {
    const results: (AdminUser[] | null)[] = []
    const search = createUserSearch(
      r => results.push(r),
      () => Promise.reject(new TypeError('Failed to fetch')),
    )

    search.search('')
    await new Promise(r => setTimeout(r, 0))

    expect(results).toEqual([null])
  })
})

describe('lastLoginText', () => {
  it('formats a real last login like the joined column', () => {
    expect(lastLoginText('2026-01-05T12:30:00.000Z')).toMatch(/^[56] Jan 2026, \d{2}:\d{2}$/)
  })

  it('is an em dash for a user who never logged in', () => {
    expect(lastLoginText(null)).toBe('—')
  })
})

describe('compareLastLogin', () => {
  it('sorts real timestamps ascending', () => {
    expect(compareLastLogin('2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z')).toBeLessThan(0)
    expect(compareLastLogin('2026-01-02T00:00:00.000Z', '2026-01-01T00:00:00.000Z')).toBeGreaterThan(0)
  })

  it('always sorts a null (never logged in) after a real timestamp', () => {
    expect(compareLastLogin(null, '2026-01-01T00:00:00.000Z')).toBeGreaterThan(0)
    expect(compareLastLogin('2026-01-01T00:00:00.000Z', null)).toBeLessThan(0)
  })

  it('treats two nulls as equal', () => {
    expect(compareLastLogin(null, null)).toBe(0)
  })
})

describe('loadColumnVisibility', () => {
  const store = (value: string | null) => ({ getItem: () => value })

  it('is {} without storage or a stored value', () => {
    expect(loadColumnVisibility(null)).toEqual({})
    expect(loadColumnVisibility(store(null))).toEqual({})
  })

  it('returns the stored visibility', () => {
    expect(loadColumnVisibility(store(JSON.stringify({ verified: false, email: true })))).toEqual({ verified: false, email: true })
  })

  it('ignores a value that is not a column-id-to-boolean map', () => {
    expect(loadColumnVisibility(store('not json'))).toEqual({})
    expect(loadColumnVisibility(store(JSON.stringify(['verified'])))).toEqual({})
    expect(loadColumnVisibility(store(JSON.stringify({ verified: 'no' })))).toEqual({})
  })
})

describe('saveColumnVisibility', () => {
  it('stores the visibility as JSON', () => {
    const data = new Map<string, string>()
    const store = { setItem: (k: string, v: string) => data.set(k, v) }
    saveColumnVisibility(store, { verified: false })
    expect(JSON.parse([...data.values()][0])).toEqual({ verified: false })
  })

  it('does not throw when storage is unavailable or blocked', () => {
    expect(() => saveColumnVisibility(null, { verified: false })).not.toThrow()
    const throwing = {
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(() => saveColumnVisibility(throwing, { verified: false })).not.toThrow()
  })
})

describe('roleActions', () => {
  it('offers every role the account does not have', () => {
    expect(roleActions(null).map(a => a.label)).toEqual(['Make admin', 'Make moderator'])
    expect(roleActions('moderator').map(a => a.label)).toEqual(['Make admin', 'Remove role'])
    expect(roleActions('admin').map(a => a.label)).toEqual(['Make moderator', 'Demote'])
  })
})

describe('roleChange', () => {
  const ann = { name: 'Ann' }
  it('says what an admin may do', () => {
    expect(roleChange({ ...ann, role: null }, 'admin', false)).toMatchObject({ title: 'Make admin?', danger: false })
  })

  it('a moderator may only look at and invalidate games', () => {
    const c = roleChange({ ...ann, role: null }, 'moderator', false)
    expect(c).toMatchObject({ title: 'Make moderator?', confirm: 'Make moderator', danger: false })
    expect(c.body).toContain('invalidate')
  })

  it('warns when making an admin a moderator takes admin away, and you lose the pages if it is you', () => {
    const other = roleChange({ ...ann, role: 'admin' }, 'moderator', false)
    expect(other).toMatchObject({ danger: true })
    expect(other.body).toContain('lose their admin access')
    expect(other.body).not.toContain("You'll lose")
    expect(roleChange({ ...ann, role: 'admin' }, 'moderator', true).body).toContain("You'll lose access to the admin pages")
  })

  it('removing a role names the one being removed', () => {
    expect(roleChange({ ...ann, role: 'admin' }, null, true)).toMatchObject({
      title: 'Remove admin access?',
      confirm: 'Demote',
      danger: true,
    })
    expect(roleChange({ ...ann, role: 'admin' }, null, true).body).toContain("You'll lose access")
    expect(roleChange({ ...ann, role: 'moderator' }, null, false)).toMatchObject({ title: 'Remove moderator access?', confirm: 'Remove' })
  })
})

describe('grantSummary', () => {
  it('says the new level, total and unlock count', () => {
    expect(grantSummary({ xp: 58800, level: 50, unlocked: ['a', 'b'] })).toBe('Now level 50 · 58,800 XP · 2 new unlocks')
    expect(grantSummary({ xp: 1000, level: 4, unlocked: ['a'] })).toBe('Now level 4 · 1,000 XP · 1 new unlock')
  })
})

describe('auditDetail', () => {
  it('shows the reason of a void and of a queue removal', () => {
    expect(auditDetail('ranked.void', { mode: '1v1', reason: 'board fault' })).toBe('Reason: board fault')
    expect(auditDetail('ranked.dequeue', { mode: '1v1', reason: null })).toBeNull()
  })

  it('words a rating change with its reason', () => {
    const detail = { mode: '1v1', reason: 'bad seed', before: { rating: 1200 }, after: { rating: 1500 } }
    expect(auditDetail('ranked.adjust', detail)).toBe('1v1 1,200 → 1,500 RP · Reason: bad seed')
    expect(auditDetail('ranked.reset', detail)).toBe('1v1 1,200 → 1,500 RP, placing again · Reason: bad seed')
  })

  it('says what each known action did', () => {
    expect(auditDetail('user.ban', { category: 'cheating', note: 'typed-in 180s', until: null })).toBe(
      'Closed for cheating · typed-in 180s',
    )
    expect(auditDetail('user.unban', { was: null })).toBeNull()
    expect(auditDetail('user.unban', { was: { category: 'cheating', until: null } })).toBe('Was: Closed for cheating')
    expect(auditDetail('user.grantXp', { amount: 10000 })).toBe('+10,000 XP')
    expect(auditDetail('user.impersonate.request', { method: 'POST', route: '/api/friends/:id', status: 200 })).toBe(
      'POST /api/friends/:id (200)',
    )
    expect(auditDetail('game.invalidate', { reason: 'bot play' })).toBe('Reason: bot play')
    expect(auditDetail('game.delete', { wasInvalidatedFor: 'bot play' })).toBe('Had been invalidated: bot play')
  })

  it('shows nothing for an unknown action or a detail it cannot read', () => {
    expect(auditDetail('user.impersonate', {})).toBeNull()
    expect(auditDetail('user.ban', null)).toBeNull()
    expect(auditDetail('game.invalidate', { reason: null })).toBeNull()
  })
})

describe('labels and the filter', () => {
  const banned = { ...user('b'), emailVerified: true, ban: { category: 'cheating' as const, until: null, note: null } }
  const admin = { ...user('a'), emailVerified: true, role: 'admin' as const }
  const mod = { ...user('m'), role: 'moderator' as const }

  it('names the role, a ban and an unverified email, in that order', () => {
    expect(userLabels(admin).map(l => l.label)).toEqual(['Admin'])
    expect(userLabels(mod).map(l => l.label)).toEqual(['Moderator', 'Unverified'])
    expect(userLabels(banned)).toEqual([{ label: 'Banned', variant: 'banned' }])
    expect(userLabels({ ...user('ok'), emailVerified: true })).toEqual([])
  })

  it('keeps the accounts a filter is for', () => {
    const all = [banned, admin, mod]
    expect(all.filter(u => matchesFilter(u, 'all'))).toHaveLength(3)
    expect(all.filter(u => matchesFilter(u, 'admin'))).toEqual([admin])
    expect(all.filter(u => matchesFilter(u, 'moderator'))).toEqual([mod])
    expect(all.filter(u => matchesFilter(u, 'banned'))).toEqual([banned])
    expect(all.filter(u => matchesFilter(u, 'unverified'))).toEqual([mod])
  })
})
