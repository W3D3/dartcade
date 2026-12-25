import { afterEach, describe, expect, it } from 'vitest'
import { flushSync, mount, unmount, type Component } from 'svelte'
import BoardCard from '$lib/components/coach/BoardCard.svelte'
import DartPins from '$lib/components/coach/DartPins.svelte'
import { aimPoint } from '$lib/coach/board'
import { clampToView, toBoardPx } from '$lib/details/heatmap'
import type { CoachNote, ReviewDart } from '$shared/coach'

describe('the coach board pins', () => {
  let app: ReturnType<typeof mount> | null = null
  const open = <P extends Record<string, unknown>>(component: Component<P>, props: P) => {
    const host = document.createElement('div')
    document.body.append(host)
    app = mount(component, { target: host, props })
    flushSync()
    return host
  }
  afterEach(() => {
    if (app) void unmount(app)
    app = null
    document.body.replaceChildren()
  })

  const pinAt = (host: HTMLElement, id: number) => {
    const c = host.querySelector(`[data-pin="${id}"]`)!
    return { x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')) }
  }

  it('DartPins draws every pin at its given spot and a tag for each', () => {
    const pins = [0, 1, 2].map(id => ({ id, name: 'T20', x: 5, y: -100, hollow: false }))
    const host = open(DartPins, { pins })
    for (const p of pins) expect(pinAt(host, p.id)).toEqual({ x: 5, y: -100 })
    expect(host.querySelectorAll('[data-tag]')).toHaveLength(3)
    expect(host.querySelectorAll('[data-tag="selected"]')).toHaveLength(0)
  })

  it('DartPins marks the selected pin and its tag', () => {
    const pins = [0, 1].map(id => ({ id, name: 'S1', x: 0, y: -100 + id * 4, hollow: id === 0 }))
    const host = open(DartPins, { pins, selected: 1 })
    expect(host.querySelectorAll('[data-tag="selected"]')).toHaveLength(1)
    expect(host.querySelector('.ping')).not.toBeNull()
  })

  const dart = (name: string, bedAimId: string | null, coords: { x: number; y: number } | null): ReviewDart =>
    ({
      name,
      bedAimId,
      coords,
      left: 100,
      bust: false,
      delta: 0,
      closeness: null,
      class: { hit: true, target: null, miss: null },
    }) as unknown as ReviewDart

  it('BoardCard (the leg review and the sandbox) keeps each pin where its dart is, or at its bed without a position', () => {
    const darts = [dart('T20', null, { x: 0.03, y: 0.6 }), dart('T20', 'T20', null), dart('T20', 'T20', null)]
    const host = open(BoardCard, { darts })
    expect(pinAt(host, 0)).toEqual(clampToView(toBoardPx(darts[0].coords!)))
    const bed = clampToView(toBoardPx(aimPoint('T20')!))
    expect(pinAt(host, 1)).toEqual(bed)
    expect(pinAt(host, 2)).toEqual(bed)
  })

  it('BoardCard draws the miss labels with the same tag as the pins', () => {
    const note = {
      leg: 1,
      visit: 1,
      dart: 0,
      left: 40,
      darts: 1,
      thrown: 'S1',
      better: 'S17',
      betterAimId: 'SO17',
      aimed: null,
      cost: 0.2,
    } as unknown as CoachNote
    const host = open(BoardCard, { darts: [dart('S1', null, { x: 0.1, y: 0.5 })], note })
    expect(host.querySelectorAll('[data-tag="miss"]').length).toBeGreaterThan(0)
    expect(host.querySelectorAll('[data-tag="selected"]')).toHaveLength(1)
  })
})
