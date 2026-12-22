import { describe, it, expect, afterEach } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import AdminUserCell from '../components/admin/AdminUserCell.svelte'
import type { AdminUser } from '$lib/admin/users'
import { DEFAULT_EQUIPPED } from '$shared/progression.js'

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

const base: AdminUser = {
  id: 'u1',
  name: 'Lena',
  email: 'lena@example.test',
  emailVerified: true,
  role: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  lastLoginAt: null,
  avatar: { kind: 'none' },
  equipped: { ...DEFAULT_EQUIPPED, name: 'name.gold', frame: 'frame.gold' },
  country: 'AT',
  average: 61.2,
  bridges: { connected: 0, total: 0 },
  ban: null,
  supporter: false,
}

function render(user: AdminUser) {
  app = mount(AdminUserCell, { target: document.body, props: { user, expanded: false, ontoggle: () => {} } })
  flushSync()
  return document.body
}

describe('AdminUserCell', () => {
  it('shows the player as the profile does: framed picture, styled name, flag and average', () => {
    const body = render(base)
    expect(body.textContent).toContain('Lena')
    expect(body.querySelector('[style*="color"]')?.textContent).toBe('Lena')
    expect(body.querySelector('[aria-label="X01 average 61.2 · class 60+"]')).not.toBeNull()
    expect(body.querySelector('img[title="Austria"]')).not.toBeNull()
    // the equipped frame draws its ring round the picture
    expect(body.querySelector('span[aria-hidden="true"][style*="mask"]')).not.toBeNull()
  })

  it('has no average badge and no flag without them', () => {
    const body = render({ ...base, country: null, average: null })
    expect(body.querySelector('[aria-label^="X01 average"]')).toBeNull()
    expect(body.querySelector('img')).toBeNull()
  })

  it('labels each state next to the name, and says what the ban is', () => {
    const body = render({
      ...base,
      role: 'moderator',
      emailVerified: false,
      ban: { category: 'cheating', until: null, note: 'aimbot' },
    })
    const labels = [...body.querySelectorAll('span')].map(s => s.textContent.trim())
    for (const l of ['Moderator', 'Banned', 'Unverified']) expect(labels).toContain(l)
    expect(body.textContent).toContain('aimbot')
  })
})
