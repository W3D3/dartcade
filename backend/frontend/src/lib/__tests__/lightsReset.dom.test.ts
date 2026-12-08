import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, unmount, flushSync } from 'svelte'
import ResetButton from '../components/lights/ResetButton.svelte'

// bits-ui's portalled popover content doesn't render here; the panel's children are what matter
vi.mock('../components/lobby/PopoverPanel.svelte', () => ({
  default: ($$anchor: Comment, props: { children: (a: Comment) => void }) => props.children($$anchor),
}))

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

function open(trigger: string, resetAfterMs: number | undefined) {
  const onreset = vi.fn()
  app = mount(ResetButton, { target: document.body, props: { trigger, resetAfterMs, name: 'Turn changes', onreset } })
  flushSync()
  return onreset
}
const toggle = () => document.querySelector('[role="switch"]') as HTMLButtonElement
const trigger = () => document.querySelector('button[aria-label^="Reset the board after"]')!

describe('an effect’s reset of the board', () => {
  it('the seat colour shows its delay, switches off, and picks another delay', () => {
    const onreset = open('turn', 1500)
    expect(trigger().getAttribute('aria-label')).toBe('Reset the board after Turn changes: on, 1.5 s')
    expect(toggle().getAttribute('aria-checked')).toBe('true')
    ;([...document.querySelectorAll('[role="radio"]')].find(r => r.textContent.trim() === '2 s') as HTMLElement).click()
    expect(onreset).toHaveBeenLastCalledWith(2000)
    toggle().click()
    expect(onreset).toHaveBeenLastCalledWith(null)
  })

  it('an effect that is off switches on at the default delay', () => {
    const onreset = open('lobby', undefined)
    expect(trigger().getAttribute('aria-label')).toBe('Reset the board after Turn changes: off')
    toggle().click()
    expect(onreset).toHaveBeenCalledWith(1500)
  })

  it('an effect that plays with darts on the board is greyed out with the reason', () => {
    const onreset = open('bust', undefined)
    expect(toggle().disabled).toBe(true)
    expect(document.body.textContent).toContain('It plays while darts are on the board, and a reset would wipe them.')
    toggle().click()
    expect(onreset).not.toHaveBeenCalled()
  })

  it('the takeout pulse says it plays before the board is clear', () => {
    open('takeout.started', undefined)
    expect(document.body.textContent).toContain('during the takeout')
  })
})
