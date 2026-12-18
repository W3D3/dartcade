import { describe, it, expect } from 'vitest'
import { legRow } from '$lib/__tests__/fixtures/coachLegRow'
import { checkoutRate, coachFound, gameLine, groupByGame, legsLine, legWhen, needsAnotherPage, shouldRefresh, vsLine } from './list'

describe('vsLine', () => {
  it('names the opponents, or Solo without one', () => {
    expect(vsLine(['Lena'])).toBe('vs Lena')
    expect(vsLine(['Max', 'Sophie'])).toBe('vs Max, Sophie')
    expect(vsLine([])).toBe('Solo')
  })
})

describe('legWhen', () => {
  // Wednesday 5 Nov 2025, evening
  const now = new Date(2025, 10, 5, 22, 0)
  const at = (day: number, h = 21, m = 14) => new Date(2025, 10, day, h, m).toISOString()

  it('gives the time today, then Yesterday', () => {
    expect(legWhen(at(5), now)).toBe('Today 21:14')
    expect(legWhen(at(4), now)).toBe('Yesterday')
  })

  it('gives the weekday from 2 to 6 days ago, the date beyond', () => {
    expect(legWhen(at(3), now)).toBe('Mon')
    expect(legWhen(new Date(2025, 9, 30, 21, 0).toISOString(), now)).toBe('Thu')
    expect(legWhen(new Date(2025, 9, 29, 21, 0).toISOString(), now)).toBe('29 Oct')
  })
})

describe('coachFound', () => {
  const row = { missedDoubles: 0, badSetups: 0, lowVisits: 0, clean: false }

  it('pills missed doubles red, then bad setups and low visits yellow, with singulars', () => {
    expect(coachFound({ ...row, missedDoubles: 2, badSetups: 1, lowVisits: 4 })).toEqual([
      { label: '2 missed doubles', tone: 'bad' },
      { label: '1 bad setup', tone: 'weak' },
      { label: '4 low visits', tone: 'weak' },
    ])
    expect(coachFound({ ...row, missedDoubles: 1, lowVisits: 1 })).toEqual([
      { label: '1 missed double', tone: 'bad' },
      { label: '1 low visit', tone: 'weak' },
    ])
  })

  it('shows a clean leg as its green pill alone, even with a lone missed double', () => {
    expect(coachFound({ ...row, clean: true })).toEqual([{ label: 'Clean leg', tone: 'lime' }])
    expect(coachFound({ ...row, missedDoubles: 1, clean: true })).toEqual([{ label: 'Clean leg', tone: 'lime' }])
  })

  it('is empty with nothing found', () => {
    expect(coachFound(row)).toEqual([])
  })
})

describe('asking again while reviews are built', () => {
  it('asks while games are pending, and stops at 0', () => {
    expect(shouldRefresh(3, false)).toBe(true)
    expect(shouldRefresh(0, false)).toBe(false)
  })

  it('never asks while a request is still running (no overlap)', () => {
    expect(shouldRefresh(3, true)).toBe(false)
  })

  it('fetches pages until it has the rows the user had open, keeping their Show more', () => {
    expect(needsAnotherPage(40, 80, 'c2')).toBe(true)
    expect(needsAnotherPage(80, 80, 'c3')).toBe(false)
    expect(needsAnotherPage(40, 15, 'c2')).toBe(false)
    // the list got shorter than what was open: stop at its end
    expect(needsAnotherPage(40, 80, null)).toBe(false)
  })
})

describe('groupByGame', () => {
  it('keeps the games in the order they come, each with its legs in order', () => {
    const rows = [legRow('g2', 2), legRow('g2', 1), legRow('g1', 0), legRow('g2', 0)]
    const games = groupByGame(rows)
    expect(games.map(g => g.gameId)).toEqual(['g2', 'g1'])
    // A leg of the first game arriving later (the next page) joins it
    expect(games[0].legs.map(l => l.leg)).toEqual([2, 1, 0])
    expect(games[1].legs.map(l => l.leg)).toEqual([0])
  })

  it('carries the game fields of its first leg', () => {
    const [game] = groupByGame([legRow('g1', 1, { gameWon: false, legsWon: 1, legsPlayed: 3, lobby: 'Friday darts' })])
    expect(game).toMatchObject({ gameId: 'g1', gameWon: false, legsWon: 1, legsPlayed: 3, lobby: 'Friday darts', opponents: ['Lena'] })
  })

  it('gives nothing for no rows', () => {
    expect(groupByGame([])).toEqual([])
  })
})

describe('gameLine and legsLine', () => {
  const now = new Date(2025, 10, 5, 22, 0)

  it('names the lobby, the rules and when', () => {
    const [game] = groupByGame([legRow('g1', 0, { lobby: 'Friday darts' })])
    expect(gameLine(game, now)).toBe('Friday darts · 501 · Double out · First to 2 legs · Today 21:14')
  })

  it('says Ranked for a ranked game, whatever its lobby, and leaves out a missing lobby', () => {
    const [ranked] = groupByGame([legRow('g1', 0, { ranked: true, lobby: 'Queue' })])
    expect(gameLine(ranked, now)).toMatch(/^Ranked · 501/)
    const [plain] = groupByGame([legRow('g1', 0)])
    expect(gameLine(plain, now)).toMatch(/^501 · /)
  })

  it('counts the legs won of the legs played', () => {
    expect(legsLine({ legsWon: 1, legsPlayed: 3 })).toBe('1 of 3 legs won')
    expect(legsLine({ legsWon: 0, legsPlayed: 1 })).toBe('0 of 1 leg won')
  })
})

describe('checkoutRate', () => {
  it('gives checkouts out of the darts thrown with a one-dart finish on, toned like the Doubling letter', () => {
    expect(checkoutRate({ dartsAtDouble: 84, checkouts: 34 })).toEqual({
      value: '40%',
      sub: '34 checkouts from 84 darts with a one-dart finish on',
      tone: 'excellent',
    })
    expect(checkoutRate({ dartsAtDouble: 4, checkouts: 1 })).toMatchObject({
      value: '25%',
      sub: '1 checkout from 4 darts with a one-dart finish on',
      tone: 'good',
    })
    expect(checkoutRate({ dartsAtDouble: 10, checkouts: 1 })).toMatchObject({ value: '10%', tone: 'weak' })
    expect(checkoutRate({ dartsAtDouble: 1, checkouts: 0 })).toEqual({
      value: '0%',
      sub: '0 checkouts from 1 dart with a one-dart finish on',
      tone: 'bad',
    })
  })

  it('shows a dash before any such dart, never a division by zero', () => {
    expect(checkoutRate({ dartsAtDouble: 0, checkouts: 0 })).toEqual({
      value: '–',
      sub: 'no darts with a one-dart finish on yet',
      tone: 'plain',
    })
  })
})
