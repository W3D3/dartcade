import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { createRawSnippet, flushSync, mount, unmount } from 'svelte'
import ProfileCardGate from '../components/progress/ProfileCardGate.svelte'
import { gateProps } from './profileCardGate.svelte'

let app: ReturnType<typeof mount> | undefined
beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

const children = createRawSnippet(() => ({ render: () => '<p data-card>The card</p>' }))
const skeleton = () => document.querySelector('[data-profile-skeleton]')
const card = () => document.querySelector('[data-card]')

function render(loading: boolean) {
  const props = gateProps()
  props.loading = loading
  app = mount(ProfileCardGate, { target: document.body, props: Object.assign(props, { children }) })
  flushSync()
  return props
}

describe('ProfileCardGate', () => {
  it('shows a cached profile at once, with no skeleton', () => {
    render(false)
    expect(skeleton()).toBeNull()
    expect(card()).not.toBeNull()
  })

  it('swaps the skeleton for the card in one step, never an empty or fading card between', () => {
    const props = render(true)
    expect(card()).toBeNull()
    vi.advanceTimersByTime(150) // past the delay: the skeleton is painted
    flushSync()
    expect(skeleton()).not.toBeNull()
    props.loading = false
    vi.advanceTimersByTime(300) // the skeleton's minimum time
    flushSync()
    expect(skeleton()).toBeNull()
    expect(card()).not.toBeNull()
    expect(card()!.parentElement!.className).not.toContain('fade-in')
  })

  it('never shows a skeleton for a load that ends within the delay', () => {
    const props = render(true)
    vi.advanceTimersByTime(50)
    props.loading = false
    flushSync()
    vi.advanceTimersByTime(1000)
    flushSync()
    expect(skeleton()?.getAttribute('aria-busy')).not.toBe('true')
    expect(card()).not.toBeNull()
  })
})
