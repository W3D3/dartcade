import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import ColorPicker from '../components/ui/color-picker/color-picker.svelte'
import { pickerProps } from './colorPicker.svelte'

// bits-ui's portalled popover content doesn't render in jsdom; the panel's children are what matter here
vi.mock('../components/lobby/PopoverPanel.svelte', () => ({
  default: ($$anchor: Comment, props: { children: (a: Comment) => void }) => props.children($$anchor),
}))

let app: ReturnType<typeof mount> | undefined
afterEach(() => {
  if (app) void unmount(app)
  app = undefined
  document.body.innerHTML = ''
})

function open(value = '#9b7bff', contrastWith?: string) {
  const props = pickerProps(value, contrastWith)
  app = mount(ColorPicker, { target: document.body, props })
  flushSync()
  return props
}
const hexField = () => document.querySelector<HTMLInputElement>('input.font-mono')!
const swatch = (name: string) => document.querySelector<HTMLButtonElement>(`[role="radio"][aria-label="${name}"]`)!
const typeHex = (text: string) => {
  hexField().value = text
  hexField().dispatchEvent(new Event('input', { bubbles: true }))
  flushSync()
}

describe('ColorPicker', () => {
  it('picks a preset swatch', () => {
    const props = open()
    swatch('Blue').click()
    flushSync()
    expect(props.value).toBe('#3fb6e8')
    expect(swatch('Blue').getAttribute('aria-checked')).toBe('true')
    expect(swatch('Violet').getAttribute('aria-checked')).toBe('false')
    expect(hexField().value).toBe('#3fb6e8')
  })

  it('takes a typed hex, with or without #, in lower case', () => {
    const props = open()
    typeHex('#A1B2C3')
    expect(props.value).toBe('#a1b2c3')
    typeHex('0f0f0f')
    expect(props.value).toBe('#0f0f0f')
  })

  it('refuses a hex that is not six digits and keeps the colour', () => {
    const props = open()
    for (const bad of ['#12345', '#12345g', 'red', '#1234567']) {
      typeHex(bad)
      expect(props.value).toBe('#9b7bff')
      expect(hexField().getAttribute('aria-invalid')).toBe('true')
      expect(document.body.textContent).toContain('Use six hex digits')
    }
    typeHex('#3fb6e8')
    expect(hexField().getAttribute('aria-invalid')).toBe('false')
  })

  it('moves the hue from the keyboard', () => {
    const props = open('#ff0000')
    const hue = document.querySelector<HTMLElement>('[role="slider"][aria-valuemax="360"]')!
    expect(hue.tabIndex).toBe(0)
    for (let i = 0; i < 12; i++) hue.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }))
    flushSync()
    expect(props.value).toBe('#00ff00')
  })

  it('warns when the colour is hard to read on the given surface', () => {
    open('#202020', '#151713')
    expect(document.querySelector('[role="status"]')?.textContent).toContain('Hard to read')
    void unmount(app!)
    document.body.innerHTML = ''
    open('#3fb6e8', '#151713')
    expect(document.querySelector('[role="status"]')).toBeNull()
  })
})
