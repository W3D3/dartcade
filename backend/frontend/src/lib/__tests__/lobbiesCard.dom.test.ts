import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'

// Friends' lobbies on Home: an invite-only lobby is listed as Private with nothing to join or watch.
const lobby = (over: object) => ({
  id: 'l',
  name: "Bob's lobby",
  hostName: 'Bob',
  private: false,
  state: 'open',
  mode: 'x01',
  sessionId: null,
  startScore: 501,
  people: 2,
  boards: 1,
  ...over,
})
const reply = vi.hoisted(() => ({ lobbies: [] as unknown[] }))
vi.mock('$lib/api', () => ({ api: { GET: () => Promise.resolve({ data: { lobbies: reply.lobbies } }) } }))
vi.mock('$lib/flags', async () => {
  const { readable } = await import('svelte/store')
  return { flag: () => readable(true) }
})

const LobbiesCard = (await import('$lib/components/home/LobbiesCard.svelte')).default

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
})

it('marks a private lobby and gives it no Join or Watch, while an open one keeps Join', async () => {
  reply.lobbies = [
    lobby({ id: 'a', name: 'Open one' }),
    lobby({ id: 'b', name: 'Private lobby', private: true }),
    lobby({ id: 'c', name: 'Private lobby', private: true, state: 'in_game' }),
  ]
  app = mount(LobbiesCard, { target: document.body })
  await vi.waitFor(() => expect(document.body.textContent).toContain('Private lobby'))
  flushSync()
  const rows = [...document.querySelectorAll('li')]
  expect(rows).toHaveLength(3)
  expect(rows[0].textContent).not.toContain('Private')
  expect(rows[0].querySelector('button[aria-label="Join Open one"]')).not.toBeNull()
  for (const row of rows.slice(1)) {
    expect(row.textContent).toContain('Private')
    expect(row.querySelector('button')).toBeNull()
  }
  expect(rows[2].textContent).toContain('In game')
})
