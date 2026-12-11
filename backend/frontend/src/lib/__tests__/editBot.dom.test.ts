import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'
import EditBotModal from '../components/lobby/EditBotModal.svelte'
import type { LobbyPerson } from '../api/lobby-ws'

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

const bot = {
  id: 'b',
  userId: null,
  addedByUserId: 'lena',
  name: 'Bot Level 7',
  boardId: null,
  boardName: null,
  boardOwnerUserId: null,
  boardOnline: false,
  boardMovedBy: null,
  usualBoardName: null,
  plays: true,
  ready: true,
  team: null,
  presence: null,
  bot: { level: 7, speed: 'normal' },
  avatar: { kind: 'none' },
  handicap: null,
} satisfies LobbyPerson

const button = (name: string) =>
  [...document.querySelectorAll<HTMLElement>('button, [role="radio"]')].find(b => b.textContent.trim() === name)!

describe('EditBotModal', () => {
  it("opens on the bot's level and speed, and saves the speed picked", async () => {
    const onsave = vi.fn(() => Promise.resolve(true))
    const onclose = vi.fn()
    app = mount(EditBotModal, { target: document.body, props: { person: bot, onsave, onclose } })
    flushSync()
    expect(document.body.textContent).toContain('Edit Bot Level 7')
    expect(document.body.textContent).toContain('Level 7')
    button('Fast').click()
    flushSync()
    button('Save').click()
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled())
    expect(onsave).toHaveBeenCalledWith({ level: 7, speed: 'fast' })
  })

  it('stays open when saving was refused', async () => {
    const onclose = vi.fn()
    app = mount(EditBotModal, { target: document.body, props: { person: bot, onsave: () => Promise.resolve(false), onclose } })
    flushSync()
    button('Save').click()
    await new Promise(r => setTimeout(r, 20))
    expect(onclose).not.toHaveBeenCalled()
  })
})
