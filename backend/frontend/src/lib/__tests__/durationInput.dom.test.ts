import { describe, it, expect, afterEach, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import DurationInput from '../components/ui/duration-input/duration-input.svelte'
import { durationText, splitDuration } from '../components/ui/duration-input/duration'

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

function render(value: number, extra: { error?: string; max?: number } = {}) {
  const onchange = vi.fn()
  app = mount(DurationInput, { target: document.body, props: { value, onchange, ...extra } })
  flushSync()
  const field = (label: string) => document.querySelector<HTMLInputElement>(`input[id$="-${label}"]`)!
  return { onchange, h: field('h'), m: field('m'), s: field('s') }
}

const type = (el: HTMLInputElement, v: string) => {
  el.value = v
  el.dispatchEvent(new Event('input', { bubbles: true }))
  flushSync()
}
const key = (el: HTMLInputElement, k: string) => {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  flushSync()
}

describe('duration helpers', () => {
  it('splits and words a number of seconds', () => {
    expect(splitDuration(4530)).toEqual({ h: 1, m: 15, s: 30 })
    expect(durationText(4500)).toBe('1 h 15 min')
    expect(durationText(45)).toBe('45 s')
    expect(durationText(0)).toBe('0 s')
  })
})

describe('DurationInput', () => {
  it('shows hours, minutes and seconds and the total', () => {
    const { h, m, s } = render(4530)
    expect([h.value, m.value, s.value]).toEqual(['1', '15', '30'])
    expect(document.body.textContent).toContain('Total: 1 h 15 min 30 s')
  })

  it('has no native number spinners', () => {
    render(600)
    expect(document.querySelectorAll('input[type="number"]')).toHaveLength(0)
  })

  it('reports the total as digits are typed, ignoring other characters', () => {
    const { onchange, h, m } = render(600)
    type(h, '2x')
    expect(h.value).toBe('2')
    expect(onchange).toHaveBeenLastCalledWith(2 * 3600 + 600)
    type(m, '75')
    expect(onchange).toHaveBeenLastCalledWith(2 * 3600 + 75 * 60)
    expect(document.body.textContent).toContain('Total: 3 h 15 min')
  })

  it('carries into the other fields on blur', () => {
    const { m, h } = render(0)
    type(m, '75')
    m.dispatchEvent(new FocusEvent('blur'))
    flushSync()
    expect([h.value, m.value]).toEqual(['1', '15'])
  })

  it('steps with the arrow keys, PageUp and the buttons, and stops at the maximum', () => {
    const { onchange, m, s } = render(600, { max: 3600 })
    key(m, 'ArrowUp')
    expect(onchange).toHaveBeenLastCalledWith(660)
    key(s, 'ArrowDown')
    expect(onchange).toHaveBeenLastCalledWith(659)
    key(m, 'PageUp')
    key(m, 'PageUp')
    key(m, 'PageUp')
    key(m, 'PageUp')
    key(m, 'PageUp')
    key(m, 'PageUp')
    expect(onchange).toHaveBeenLastCalledWith(3600)
    document.querySelector<HTMLButtonElement>('button[aria-label="Decrease minutes"]')!.click()
    flushSync()
    expect(onchange).toHaveBeenLastCalledWith(3540)
  })

  it('shows an error in place of the total', () => {
    render(10, { error: 'Too short' })
    expect(document.querySelector('[role="alert"]')?.textContent).toBe('Too short')
    expect(document.body.textContent).not.toContain('Total:')
  })
})
