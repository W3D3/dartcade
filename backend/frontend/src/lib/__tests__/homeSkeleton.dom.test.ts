import { afterEach, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'

// Home's cards while their request is out: the card's skeleton, never its "nothing here" line, then the rows.
const reply = vi.hoisted(() => ({ resolve: (_: unknown) => {} }))
vi.mock('$lib/api', () => ({ api: { GET: () => new Promise(r => (reply.resolve = r)) } }))

const RecentCard = (await import('$lib/components/home/RecentCard.svelte')).default

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  document.body.innerHTML = ''
  vi.useRealTimers()
})

it('shows the skeleton, not the empty line, until the games arrive', async () => {
  vi.useFakeTimers()
  app = mount(RecentCard, { target: document.body })
  flushSync()
  const card = document.querySelector('section[aria-label="Jump back in"]')!
  expect(card.querySelector('[role="status"].invisible')).not.toBeNull()
  vi.advanceTimersByTime(200)
  flushSync()
  expect(card.querySelector('[role="status"]:not(.invisible)')?.querySelectorAll('.animate-skeleton').length).toBeGreaterThan(0)
  expect(card.textContent).not.toContain('No games yet')

  reply.resolve({
    data: {
      games: [
        {
          id: 'g1',
          mode: 'x01',
          config: { startScore: 501, inMode: 'straight', outMode: 'double', firstTo: 3 },
          createdAt: '2026-10-26T18:00:00Z',
          finishedAt: '2026-10-26T18:30:00Z',
          board: null,
          mySeat: 0,
          invalidated: false,
          players: [
            {
              seat: 0,
              name: 'Me',
              userId: 'me',
              bot: null,
              placement: 1,
              stats: {},
              throwPosition: 0,
              forfeited: false,
              avatar: { kind: 'none' },
            },
          ],
        },
      ],
    },
  })
  await vi.runAllTimersAsync()
  flushSync()
  expect(card.querySelector('[aria-busy="true"]')).toBeNull()
  expect(card.querySelectorAll('li')).toHaveLength(1)
})
