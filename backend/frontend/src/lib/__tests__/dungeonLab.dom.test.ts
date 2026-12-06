import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import AnimationLab from '$lib/components/dungeon/lab/AnimationLab.svelte'
import { ANIMATIONS } from '$lib/dungeon/animations'
import { fxMs, reducedMotion } from '$lib/dungeon/fx/effects'
import { dungeonAudio } from '$lib/dungeon/audio/session.svelte'
import { LabController } from '$lib/dungeon/lab/controller.svelte'

// The lab in the browser: playing an entry drives the game's own stage components on the lab's clock
describe('the animation lab', () => {
  let target: HTMLElement
  let app: ReturnType<typeof mount>
  let ctl: LabController
  const click = (sel: string | HTMLElement) => {
    const el = typeof sel === 'string' ? target.querySelector<HTMLElement>(sel) : sel
    el?.click()
    flushSync()
  }
  const button = (name: string) =>
    [...target.querySelectorAll('button')].find(b => b.textContent.trim().startsWith(name) || b.getAttribute('aria-label') === name)!
  // 60 frames a second on the lab's clock, and the DOM's own timers
  const advance = (ms: number) => {
    for (let t = 0; t < ms; t += 16) {
      if (ctl.t.status === 'playing') ctl.pump(0.016)
      vi.advanceTimersByTime(16)
      flushSync()
    }
  }
  const pops = () => target.querySelectorAll('[data-testid="dart-pop"]').length

  beforeEach(() => {
    vi.useFakeTimers()
    history.replaceState(null, '', '#/admin/dungeon/animations')
    target = document.createElement('div')
    document.body.append(target)
    ctl = new LabController()
    app = mount(AnimationLab, { target, props: { ctl } })
    flushSync()
  })
  afterEach(() => {
    void unmount(app)
    target.remove()
    vi.useRealTimers()
  })

  it('lists the animations, filters them and says which is picked', () => {
    expect(target.querySelectorAll('[data-testid="lab-entry"]').length).toBeGreaterThan(10)
    const search = target.querySelector<HTMLInputElement>('input[type="search"]')!
    search.value = 'own sprite'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect([...target.querySelectorAll('[data-testid="lab-entry"]')].map(e => e.getAttribute('data-id'))).toEqual([
      'fx.chill',
      'fx.burn',
      'fx.scorch',
    ])
    click('[data-id="fx.burn"]')
    expect(target.querySelector('[aria-pressed="true"][data-id]')?.getAttribute('data-id')).toBe('fx.burn')
  })

  it('plays a hit effect on the stage, and a visit pops its darts one by one into This visit', async () => {
    click('[data-id="fx.crit"]')
    click(button('Play'))
    advance(100)
    expect(target.querySelector('[data-testid="battle-stage"] canvas')?.getAttribute('data-shot')).toBe('crit')
    advance(2000)
    // the run's promise chain settles in a few microtasks
    for (let i = 0; i < 10; i++) await Promise.resolve()
    flushSync()
    expect(target.querySelector('[data-testid="lab-readout"]')?.textContent).toContain('done')

    const search = target.querySelector<HTMLInputElement>('input[type="search"]')!
    search.value = ''
    search.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    click('[data-id="pop.visit"]')
    click(button('Replay'))
    advance(400)
    expect(pops()).toBe(1)
    expect(target.querySelectorAll('[data-testid="visit-row"]').length).toBe(1)
    advance(8000)
    expect(pops()).toBe(0)
    expect(target.querySelectorAll('[data-testid="visit-row"]').length).toBe(3)
  })

  // The lab's clock stops with the run: an effect still playing then froze on the stage (Gather Power's charge)
  it("lets every attack's pixel effects play out before the run ends", async () => {
    for (const a of ANIMATIONS.filter(x => x.attacks)) {
      click(`[data-id="${a.id}"]`)
      click(button('Replay'))
      const ends = new Map<number, number>()
      for (let i = 0; i < 400 && ctl.t.status === 'playing'; i++) {
        advance(16)
        for (let j = 0; j < 10; j++) await Promise.resolve()
        flushSync()
        for (const c of ctl.cues) if (!ends.has(c.id)) ends.set(c.id, ctl.clock.time + fxMs(c.kind) / 1000)
      }
      expect(ctl.t.status, a.id).toBe('done')
      expect(ctl.clock.time + 0.02, a.id).toBeGreaterThanOrEqual(Math.max(0, ...ends.values()))
    }
  })

  it('steps one frame at a time and stops', () => {
    click('[data-id="fx.hit"]')
    click(button('Step'))
    const readout = () => target.querySelector('[data-testid="lab-readout"]')!.textContent
    expect(readout()).toContain('paused · frame 1')
    click(button('Step'))
    click(button('Step'))
    expect(readout()).toContain('frame 3')
    advance(1000)
    expect(readout()).toContain('frame 3')
    click(button('Stop'))
    expect(readout()).toContain('idle')
  })

  it('forces the reduced-motion path and puts it back', () => {
    const box = [...target.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find(i =>
      i.closest('label')?.textContent.includes('Reduced'),
    )!
    box.checked = true
    box.dispatchEvent(new Event('change', { bubbles: true }))
    flushSync()
    expect(reducedMotion()).toBe(true)
    click('[data-id="pop.visit"]')
    click(button('Replay'))
    expect(target.querySelector('[data-testid="battle-stage"]')).not.toBeNull()
    expect(pops()).toBe(0)
    expect(target.querySelectorAll('[data-testid="visit-row"]').length).toBe(3)
    box.checked = false
    box.dispatchEvent(new Event('change', { bubbles: true }))
    flushSync()
    expect(reducedMotion()).toBe(false)
  })

  it('keeps its address in step with the state', () => {
    click('[data-id="fx.chill"]')
    expect(location.hash).toContain('/admin/dungeon/animations?s=')
    expect(decodeURIComponent(atob(location.hash.split('s=')[1].replaceAll('-', '+').replaceAll('_', '/')))).toContain('fx.chill')
  })

  it('does not grow after 100 replays', () => {
    click('[data-id="pop.visit"]')
    click(button('Replay'))
    advance(8000)
    const nodes = target.querySelectorAll('*').length
    for (let i = 0; i < 100; i++) {
      click(button('Replay'))
      advance(700)
    }
    advance(8000)
    expect(target.querySelectorAll('*').length).toBe(nodes)
    expect(pops()).toBe(0)
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1)
  })

  // The sounds play where the picture does: on the players' own beats, so a skipped animation has none
  it('sounds a visit and an enemy attack as they play', () => {
    const play = vi.spyOn(dungeonAudio, 'play').mockImplementation(() => undefined)
    const played = () => play.mock.calls.map(c => c[0])
    click('[data-id="pop.visit"]')
    click(button('Replay'))
    advance(8000)
    expect(played().filter(id => id === 'dart.treble')).toHaveLength(3)
    expect(played()).toContain('fx.hit')
    play.mockClear()
    click('[data-id="attack.boneSlash"]')
    click(button('Replay'))
    advance(4000)
    expect(played().slice(0, 2)).toEqual(['telegraph', 'fx.slash'])
    play.mockRestore()
  })
})
