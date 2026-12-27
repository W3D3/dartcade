import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { ADMIN_CATEGORIES, ADMIN_TOOLS, toolGroupsFor, toolsFor } from './tools'

describe('toolsFor', () => {
  it('shows an admin every tool', () => {
    expect(toolsFor({ isAdmin: true })).toEqual(ADMIN_TOOLS)
  })

  it('shows a moderator only the game, chat, course report and queue tools', () => {
    expect(toolsFor({ isAdmin: false }).map(t => t.href)).toEqual([
      '/admin/games',
      '/admin/chat',
      '/admin/minigolf/reports',
      '/admin/ranked',
    ])
  })

  it('shows nobody nothing', () => {
    expect(toolsFor(null)).toEqual([])
  })
})

describe('toolGroupsFor', () => {
  it("groups an admin's tools in category order, every tool once", () => {
    const groups = toolGroupsFor({ isAdmin: true })
    expect(groups.map(g => g.category)).toEqual([...ADMIN_CATEGORIES])
    expect(groups.flatMap(g => g.tools).toSorted((a, b) => a.href.localeCompare(b.href))).toEqual(
      ADMIN_TOOLS.toSorted((a, b) => a.href.localeCompare(b.href)),
    )
  })

  it('shows a moderator only their tools and hides the empty categories', () => {
    const groups = toolGroupsFor({ isAdmin: false })
    expect(groups.map(g => g.category)).toEqual(['Moderation'])
    expect(groups[0].tools.map(t => t.href)).toEqual(['/admin/games', '/admin/chat', '/admin/minigolf/reports', '/admin/ranked'])
  })

  it('shows nobody nothing', () => {
    expect(toolGroupsFor(null)).toEqual([])
  })
})

describe('the Dungeons & Darts tool', () => {
  it('is one hub card in Labs: the other tools are tabs of its page', () => {
    const cards = ADMIN_TOOLS.filter(t => t.href.startsWith('/admin/dungeon'))
    expect(cards).toMatchObject([{ href: '/admin/dungeon', title: 'Dungeons & Darts', category: 'Labs' }])
    expect(cards[0].moderator).toBeUndefined()
  })
})

describe('the router', () => {
  // Pages reached from a card (a detail page or a sub-page), not cards of their own.
  const NOT_CARDS = ['/admin', '/admin/games/:id', '/admin/activity/games', '/admin/minigolf/courses/:id', '/admin/minigolf/holes/:id']

  it('has a hub card for every admin page, or lists it as reached from another', () => {
    const app = readFileSync(new URL('../../App.svelte', import.meta.url), 'utf8')
    const routes = [...app.matchAll(/^\s*'(\/admin[^']*)':/gm)].map(m => m[1].replace(/\/:\w+\?$/, ''))
    const hrefs = new Set(ADMIN_TOOLS.map(t => t.href))
    expect(routes.length).toBeGreaterThan(10)
    expect(routes.filter(r => !hrefs.has(r) && !NOT_CARDS.includes(r))).toEqual([])
    expect([...hrefs].filter(h => !routes.includes(h))).toEqual([])
  })
})
