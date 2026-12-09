import { describe, it, expect } from 'vitest'
import { formatCount } from './activity'
import { avgText, onlineSummary, peakInGameLine, peakLine } from './activityOnline'

describe('peakLine', () => {
  it('names the peak and when it was, in UTC', () => {
    expect(peakLine({ online: 1284, at: '2026-11-14T20:41:00.000Z' })).toBe(`Peak ${formatCount(1284)} · Sat 14 Nov, 20:41 UTC`)
  })
  it('has none without samples', () => {
    expect(peakLine(null)).toBeNull()
  })
})

describe('avgText', () => {
  it('drops a trailing .0', () => {
    expect(avgText(12)).toBe('12')
    expect(avgText(12.46)).toBe('12.5')
  })
})

describe('onlineSummary', () => {
  it('reads a bucket as online and playing numbers', () => {
    const b = { at: 'x', samples: 3, onlineMin: 2, onlineAvg: 4.5, onlineMax: 9, inGameAvg: 1, inGameMax: 2 }
    expect(onlineSummary(b)).toBe('online: most 9, avg 4.5, low 2; playing: most 2, avg 1')
  })
})

describe('peakInGameLine', () => {
  it('names the most playing and when', () => {
    expect(peakInGameLine({ inGame: 41, at: '2026-11-14T20:41:00.000Z' })).toBe('Most playing 41 · Sat 14 Nov, 20:41 UTC')
    expect(peakInGameLine(null)).toBeNull()
  })
})
