import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import { readable } from 'svelte/store'
import type { ChatSummary } from '$lib/api'

const user = (id: string) => ({ id, name: id, avatar: { kind: 'none' as const } })
const chatOf = (extra: Partial<ChatSummary>): ChatSummary => ({
  id: 'c1',
  kind: 'dm',
  title: 'lena',
  peer: user('lena'),
  members: null,
  lobbyId: null,
  gameId: null,
  last: null,
  unread: 0,
  muted: false,
  peerReadId: '0',
  canSend: true,
  ...extra,
})
const friend = (id: string) => ({
  ...user(id),
  friendsSince: '2026-01-01T00:00:00Z',
  status: { kind: 'online' },
  inYourLobby: false,
  invited: false,
})

const posted: { path: string; body: unknown }[] = []
vi.mock('$lib/api', () => ({
  api: {
    GET: (path: string) =>
      Promise.resolve(
        path === '/api/chat'
          ? {
              data: {
                chats: [
                  chatOf({}),
                  chatOf({
                    id: 'g1',
                    kind: 'group',
                    title: 'Tuesday crew',
                    peer: null,
                    peerReadId: null,
                    members: [user('ann'), user('max')],
                  }),
                  chatOf({ id: 'c3', title: 'tom', peer: user('tom'), canSend: false }),
                ],
              },
            }
          : { data: { users: [] } },
      ),
    POST: (path: string, o: { body?: object }) => {
      posted.push({ path, body: o.body })
      return Promise.resolve({
        data: { id: '9', chatId: 'x', kind: 'share', body: '', createdAt: new Date().toISOString(), removed: false },
        response: { ok: true },
      })
    },
    PUT: () => Promise.resolve({ data: chatOf({ id: 'c4', title: 'sam', peer: user('sam') }) }),
  },
}))
vi.mock('$lib/lobby/sockets', () => ({
  me: readable({ friends: { friends: [friend('lena'), friend('sam')], incoming: [], outgoing: [] } }),
}))

const { chat } = await import('$lib/chat/store.svelte')
const ShareDialog = (await import('$lib/components/chat/ShareDialog.svelte')).default

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  chat.reset()
  posted.length = 0
})

const targets = () => [...document.querySelectorAll<HTMLButtonElement>('[aria-label^="Share with"]')]
const target = (name: string) => targets().find(b => b.getAttribute('aria-label') === `Share with ${name}`)

describe('the share picker', () => {
  it('offers the groups and chats you can send in, then friends without a chat, and sends the leg', async () => {
    await chat.start('ann')
    app = mount(ShareDialog, { target: document.body, props: { gameId: 'g', leg: 2, onclose: () => {} } })
    flushSync()
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Share leg 3')
    expect(targets().map(b => b.getAttribute('aria-label'))).toEqual(['Share with lena', 'Share with Tuesday crew', 'Share with sam'])
    target('Tuesday crew')?.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('Shared with Tuesday crew.'))
    expect(posted).toMatchObject([{ path: '/api/chat/{chatId}/messages', body: { gameId: 'g', leg: 2 } }])
  })

  it('opens a DM with a friend you have no chat with', async () => {
    await chat.start('ann')
    app = mount(ShareDialog, { target: document.body, props: { gameId: 'g', onclose: () => {} } })
    flushSync()
    target('sam')?.click()
    await vi.waitFor(() => expect(document.body.textContent).toContain('Shared with sam.'))
    expect(posted[0].body).toMatchObject({ gameId: 'g' })
    expect(posted[0].body).not.toHaveProperty('leg', expect.anything())
  })
})
