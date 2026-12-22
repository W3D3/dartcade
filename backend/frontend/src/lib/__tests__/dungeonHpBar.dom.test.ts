import { afterEach, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import HpBar from '$lib/components/dungeon/HpBar.svelte'
import { hpLabel } from '$lib/dungeon/hpLabel'

const open: (() => void)[] = []
afterEach(() => open.splice(0).forEach(f => f()))

function bar(props: Record<string, unknown>) {
  const target = document.createElement('div')
  document.body.append(target)
  const app = mount(HpBar, { target, props: props as never })
  open.push(() => {
    void unmount(app)
    target.remove()
  })
  flushSync()
  return target.querySelector<HTMLElement>('[role="meter"]')!
}

describe('HP bar text', () => {
  it('draws current / max inside the one meter, with the outline class', () => {
    const m = bar({ hp: 56, maxHp: 80 })
    const t = m.querySelector('.hp-text')!
    expect(t.textContent).toBe('56 / 80')
    expect(m.getAttribute('aria-valuenow')).toBe('56')
    expect(m.getAttribute('aria-valuemax')).toBe('80')
    expect(m.getAttribute('aria-valuetext')).toBe('56 of 80')
  })
  it('keeps "0 / 60" and no fill at 0 HP, even with a heal pending', () => {
    const m = bar({ hp: 0, maxHp: 60, gain: 10 })
    expect(m.querySelector('[data-testid="hp-text"]')!.textContent).toBe('0 → 10 / 60')
    expect(m.querySelectorAll('[style*="width"]').length).toBe(0)
  })
  it('marks the HP a dart is about to take at the end of the bar, never past what is left', () => {
    const losing = (props: Record<string, unknown>) => bar(props).querySelector<HTMLElement>('[data-testid="hp-losing"]')
    expect(losing({ hp: 60, maxHp: 80, loss: 20 })?.style.cssText).toBe('left: 50%; width: 25%;')
    expect(losing({ hp: 10, maxHp: 80, loss: 30 })?.style.cssText).toBe('left: 0%; width: 12.5%;')
    expect(losing({ hp: 60, maxHp: 80 })).toBeNull()
  })
  it('keeps a ghost of the HP that drains after the bar once a hit lands', () => {
    expect(bar({ hp: 60, maxHp: 80 }).querySelector<HTMLElement>('[data-testid="hp-ghost"]')?.style.width).toBe('75%')
  })
  it('a bare strip (the block bar) has no text', () => {
    expect(bar({ hp: 5, maxHp: 5, label: false }).querySelector('.hp-text')).toBeNull()
  })
})

describe('hpLabel', () => {
  it('shows current / max when it fits', () => {
    expect(hpLabel(56, 80)).toBe('56 / 80')
    expect(hpLabel(1440, 1440)).toBe('1440 / 1440')
  })
  it('drops the max on the narrow variant and when it would overflow', () => {
    expect(hpLabel(56, 80, { narrow: true })).toBe('56 / 80')
    expect(hpLabel(560, 800, { narrow: true })).toBe('560')
    expect(hpLabel(1440, 1440, { narrow: true })).toBe('1440')
  })
  it('shows a pending heal as the total it leads to', () => {
    expect(hpLabel(20, 80, { gain: 10 })).toBe('20 → 30 / 80')
    expect(hpLabel(1000, 1440, { gain: 100, narrow: true })).toBe('1100')
  })
})
