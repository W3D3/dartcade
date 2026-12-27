import { describe, expect, it } from 'vitest'
import { defuseTriggers } from './defuse.js'

const wires = (cut: number) => Array.from({ length: 3 }, (_, i) => ({ cut: i < cut }))
// oxlint-disable-next-line typescript/consistent-type-assertions -- a view cut to what the triggers read
const view = (x: object) => x as unknown as Parameters<typeof defuseTriggers>[1]
const v = (o: { cut?: number; bust?: boolean; outcome?: 'defused' | 'boom' | null }) =>
  view({
    wires: wires(o.cut ?? 0),
    visit: o.bust ? [{ wire: 0, points: 0, result: 'bust' }] : [],
    outcome: o.outcome ?? null,
    currentPlayer: 1,
  })

describe('Bomb Defusal lights', () => {
  it('flash a cut and the wrong wire for the thrower', () => {
    expect(defuseTriggers(v({}), v({ cut: 1 }))).toEqual([{ kind: 'defuse.cut', seat: 1 }])
    expect(defuseTriggers(v({}), v({ bust: true }))).toEqual([{ kind: 'defuse.bust', seat: 1 }])
    expect(defuseTriggers(v({ bust: true }), v({ bust: true }))).toEqual([])
  })
  it('end on defused or boom, once', () => {
    expect(defuseTriggers(v({ cut: 2 }), v({ cut: 3, outcome: 'defused' }))).toEqual([{ kind: 'defuse.defused' }])
    expect(defuseTriggers(v({}), v({ outcome: 'boom' }))).toEqual([{ kind: 'defuse.boom' }])
    expect(defuseTriggers(v({ outcome: 'boom' }), v({ outcome: 'boom' }))).toEqual([])
    expect(defuseTriggers(null, v({ cut: 1 }))).toEqual([])
  })
})
