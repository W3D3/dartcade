import { afterEach, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import ProfileCard from '../components/progress/ProfileCard.svelte'
import type { PlayerProfile } from '../progress/profiles'
import { DEFAULT_EQUIPPED, SUPPORTER_PERK } from '$shared/progression.js'

const profile = (badge: string): PlayerProfile => ({
  id: 'u1',
  name: 'Anna',
  memberSince: '2026-01-01T00:00:00Z',
  relation: 'stranger',
  avatar: { kind: 'none' },
  look: { ...DEFAULT_EQUIPPED, badge },
  level: 7,
  ranked: [],
  streak: null,
  average: null,
  averageLegs: 0,
  country: null,
  favourite: null,
  matches: 0,
  headToHead: null,
  playsMost: [],
  recent: [],
  xp: null,
  ban: null,
})

let shown: ReturnType<typeof mount> | null = null
afterEach(() => {
  if (shown) void unmount(shown)
  shown = null
  document.body.innerHTML = ''
})

function card(badge: string): HTMLElement {
  const target = document.createElement('div')
  document.body.append(target)
  shown = mount(ProfileCard, { target, props: { profile: profile(badge) } })
  flushSync()
  return target
}

describe('Supporter badge on the profile card', () => {
  it('shows next to the name once worn', () => {
    const el = card(SUPPORTER_PERK)
    const chip = [...el.querySelectorAll('span')].find(s => s.textContent === 'Supporter')
    expect(chip).toBeDefined()
    expect(chip?.getAttribute('title')).toBe('Supports Dartcade with a donation')
  })

  it('shows nothing while it is not worn, so a donor is never outed', () => {
    expect(card('badge.none').textContent).not.toContain('Supporter')
  })
})
