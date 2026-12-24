// A friend row opens the profile from anywhere: the name link stretches over the row (jsdom has no
// layout, so the stretch is checked by its classes), and every control in the row sits above it.
import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { readable } from 'svelte/store'

vi.mock('$lib/flags', () => ({ flag: () => readable(true), flagsLoaded: readable(true) }))
vi.mock('svelte-spa-router', () => ({ push: vi.fn() }))
vi.mock('$lib/components/friends/FriendMenu.svelte', () => import('./fixtures/Empty.svelte'))

const FriendRow = (await import('$lib/components/friends/FriendRow.svelte')).default
const friend = {
  id: 'lena',
  name: 'lena',
  avatar: { kind: 'none' as const },
  status: { kind: 'online' },
  inYourLobby: false,
  invited: false,
}

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

it('stretches the profile link over the row and keeps the action above it', () => {
  const oninvite = vi.fn()
  app = mount(FriendRow, {
    target: document.body,
    props: { friend: friend as never, action: 'invite', busy: false, oninvite, onjoin: vi.fn(), onremove: vi.fn() },
  })
  flushSync()
  const link = document.querySelector<HTMLAnchorElement>('a[href="#/profile/lena"]')!
  expect(link.className).toContain('after:absolute')
  expect(link.className).toContain('after:inset-0')
  expect(document.querySelector('li')!.className).toContain('relative')
  const invite = document.querySelector<HTMLButtonElement>('button')!
  expect(invite.className).toContain('relative')
  invite.click()
  expect(oninvite).toHaveBeenCalledOnce()
})
