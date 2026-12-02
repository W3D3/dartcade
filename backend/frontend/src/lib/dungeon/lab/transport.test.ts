import { describe, expect, it } from 'vitest'
import { INITIAL, transport, type TransportAction } from './transport'

const run = (...a: TransportAction[]) => a.reduce(transport, INITIAL)

describe('transport', () => {
  it('plays, pauses, resumes without restarting and stops', () => {
    const p = run({ t: 'play' })
    expect(p).toMatchObject({ status: 'playing', run: 1 })
    expect(run({ t: 'play' }, { t: 'pause' })).toMatchObject({ status: 'paused', run: 1 })
    expect(run({ t: 'play' }, { t: 'pause' }, { t: 'play' })).toMatchObject({ status: 'playing', run: 1 })
    expect(run({ t: 'play' }, { t: 'stop' }).status).toBe('idle')
  })

  it('replays from any state as a new run', () => {
    expect(run({ t: 'play' }, { t: 'finished' }, { t: 'replay' })).toMatchObject({ status: 'playing', run: 2 })
  })

  it('a step from the start begins paused; from playing it pauses', () => {
    expect(run({ t: 'step' })).toMatchObject({ status: 'paused', run: 1 })
    expect(run({ t: 'play' }, { t: 'step' })).toMatchObject({ status: 'paused', run: 1 })
  })

  it('finishing ends the run, or starts the next one with loop on', () => {
    expect(run({ t: 'play' }, { t: 'finished' }).status).toBe('done')
    expect(run({ t: 'loop' }, { t: 'play' }, { t: 'finished' })).toMatchObject({ status: 'playing', run: 2 })
    expect(run({ t: 'stop' }, { t: 'finished' }).status).toBe('idle')
  })

  it('keeps the speed across runs', () => {
    expect(run({ t: 'speed', speed: 0.25 }, { t: 'replay' }).speed).toBe(0.25)
  })
})
