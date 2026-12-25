import { describe, it, expect, vi } from 'vitest'

const put = vi.hoisted(() => vi.fn())
vi.mock('$lib/api', () => ({ api: { PUT: put } }))

import { emptyForm, saveMaintenance } from './maintenance'

const form = { ...emptyForm(), message: 'Down tonight' }

describe('saveMaintenance', () => {
  it('returns the saved notice', async () => {
    const saved = { notice: { message: 'Down tonight', tone: 'warning', updatedAt: 'v1' } }
    put.mockResolvedValueOnce({ data: saved, error: undefined })
    expect(await saveMaintenance(form)).toEqual(saved)
  })
  it("returns the server's reason when it refuses", async () => {
    put.mockResolvedValueOnce({ data: undefined, error: { error: 'The end has already passed' } })
    expect(await saveMaintenance(form)).toBe('The end has already passed')
  })
  it('returns a message for an error that is not JSON (a proxy 502 while the server restarts)', async () => {
    put.mockResolvedValueOnce({ data: undefined, error: '<html>502 Bad Gateway</html>' })
    expect(await saveMaintenance(form)).toBe('Could not save the notice.')
  })
})
