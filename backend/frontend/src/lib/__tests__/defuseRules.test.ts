import { describe, expect, it, vi } from 'vitest'

const flags: Record<string, number> = {}
vi.mock('../flags.js', async () => {
  const { readable } = await import('svelte/store')
  return { numberFlag: (key: string, fallback: number) => readable(fallback, set => set(flags[key] ?? fallback)) }
})

const { defuseRules } = await import('../defuse/view.js')
const range = { min: 2, max: 40 }
const BOMB = { wires: ['grey' as const], colours: [], ranges: { grey: range, blue: range, yellow: range }, timeS: 60 }

describe('the rules line of a Bomb Defusal lobby', () => {
  const lobby = { difficulty: 'normal' as const, custom: BOMB }

  it('shows the preset time the flag has', () => {
    flags['defuse.time.normal'] = 300
    expect(defuseRules(lobby, 1)).toContain('5:00')
  })

  it('shows the default for a value the game would not accept', () => {
    flags['defuse.time.normal'] = 100
    expect(defuseRules(lobby, 1)).toContain('6:30')
  })

  it('shows a started game its stored time', () => {
    flags['defuse.time.normal'] = 300
    expect(defuseRules({ ...lobby, presetTimeS: 120 }, 1)).toContain('2:00')
  })
})
