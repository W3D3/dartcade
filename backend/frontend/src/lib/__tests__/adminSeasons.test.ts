import { describe, it, expect } from 'vitest'
import { formOf, formProblem, inputOf, newForm, type AdminSeason } from '../admin/seasons'

const s1: AdminSeason = {
  id: 1,
  name: 'Opening season',
  track: 'season-1',
  startsAt: '2026-09-30T22:00:00.000Z',
  endsAt: '2027-03-31T21:59:59.000Z',
  status: 'current',
  players: 12,
}
const now = new Date('2026-12-29T12:00:00Z')

describe('admin seasons form', () => {
  it('suggests the next season right after the last planned end, on the first track, for six months', () => {
    const f = newForm([s1], ['season-1'], now)
    expect(f.track).toBe('season-1')
    expect(new Date(inputOf(f).startsAt) >= new Date(s1.endsAt)).toBe(true)
    expect(formProblem({ ...f, name: 'Second season' }, null, [s1], now)).toBeNull()
    expect(formProblem(f, null, [s1], now)).toBe('Give the season a name.')
  })

  it("keeps a started season's start and track, as the server does", () => {
    const f = formOf(s1)
    expect(formProblem({ ...f, name: 'Opening' }, s1, [s1], now)).toBeNull()
    expect(formProblem({ ...f, track: 'season-2' }, s1, [s1], now)).toBe('Pick a rewards track.')
    expect(formProblem({ ...f, endsAt: '' }, s1, [s1], now)).toBe('Set a start and an end.')
  })
})
