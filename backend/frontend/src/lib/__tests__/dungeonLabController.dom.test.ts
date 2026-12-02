import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LabController } from '$lib/dungeon/lab/controller.svelte'
import { defaultState } from '$lib/dungeon/lab/url'
import { SCENARIOS } from '$lib/dungeon/playground/presets'

describe('the lab controller', () => {
  beforeEach(() => void vi.stubGlobal('requestAnimationFrame', () => 1))
  afterEach(() => vi.unstubAllGlobals())

  // The run's promise chain settles in a few microtasks
  const settle = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve()
  }

  it('keeps playing the sequence, not the picked animation, after pause, play and a loop restart', async () => {
    const ctl = new LabController()
    const state = defaultState()
    state.seq = [
      { key: 0, id: 'fx.hit', values: {} },
      { key: 1, id: 'fx.burn', values: {} },
    ]
    ctl.load(state)
    ctl.send({ t: 'loop' })
    ctl.begin('sequence')
    ctl.pump(0.1)
    expect(ctl.seqAt).toBe(0)

    ctl.send({ t: 'pause' })
    ctl.send({ t: 'play' })
    // each item's end lets the run start the next one on a microtask, so settle between frames
    for (let i = 0; i < 400 && ctl.t.run === 1; i++) {
      ctl.pump(1 / 60)
      await settle()
    }

    // the loop restarted the run: still the sequence, from its first item
    expect(ctl.t.run).toBe(2)
    expect(ctl.t.status).toBe('playing')
    ctl.pump(0.1)
    expect(ctl.seqAt).toBe(0)
    ctl.destroy()
  })

  it('leaves a scenario for the picked cast and animations', () => {
    const ctl = new LabController()
    ctl.runScenario(SCENARIOS[0])
    expect(ctl.scenario?.name).toBe(SCENARIOS[0].name)
    ctl.send({ t: 'replay' })
    expect(ctl.scenario).toBeNull()

    for (const leave of [
      () => ctl.pick('fx.hit'),
      () => ctl.setHero(0, 'mage'),
      () => ctl.setEnemy(0, 'ghost'),
      () => ctl.resize('enemies', 1),
    ]) {
      ctl.runScenario(SCENARIOS[0])
      expect(ctl.scenario).not.toBeNull()
      leave()
      expect(ctl.scenario).toBeNull()
    }
    ctl.destroy()
  })
})
