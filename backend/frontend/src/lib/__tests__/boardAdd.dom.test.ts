import { describe, it, expect, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'
import type { Board } from '$lib/api'
import BoardChips from '../components/boards/BoardChips.svelte'
import VisionHint from '../components/boards/VisionHint.svelte'

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

const boards = [{ id: 'b1', name: 'Pi', online: true }] as Board[]
const chips = (installHref?: string | null) => {
  app = mount(BoardChips, {
    target: document.body,
    props: { boards, selectedId: 'b1', justPairedId: null, onselect() {}, onpair() {}, installHref },
  })
  flushSync()
}

describe('Add a board', () => {
  it('links to the Install page when Vision is on', () => {
    chips('#/settings/boards?install')
    const a = document.querySelector('a')!
    expect(a.textContent).toContain('Add a board')
    expect(a.getAttribute('href')).toBe('#/settings/boards?install')
  })

  it('keeps the Pair board button otherwise', () => {
    chips(null)
    expect(document.querySelector('a')).toBeNull()
    expect(document.body.textContent).toContain('Pair board')
  })
})

describe('Vision hint', () => {
  it('points at the Update bridge button when an update is offered', () => {
    app = mount(VisionHint, { target: document.body, props: { updateAvailable: true } })
    flushSync()
    expect(document.body.textContent).toContain('Use Update bridge above')
  })
  it('asks to update the bridge when none is offered', () => {
    app = mount(VisionHint, { target: document.body, props: { updateAvailable: false } })
    flushSync()
    expect(document.body.textContent).toContain('Update the bridge to the latest version')
  })
})
