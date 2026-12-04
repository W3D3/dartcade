import { describe, expect, it } from 'vitest'
import { clockSkewS, clockText, diagnosticsText } from './boardDiagnostics.js'
import { sampleDiagnostics } from '../test/diagnostics.js'

describe('diagnosticsText', () => {
  it('reads a report as lines to paste into a bug report', () => {
    expect(diagnosticsText('Living room', sampleDiagnostics, '2026-12-04T08:00:00.000Z', true)).toBe(
      [
        'Board: Living room (online)',
        'Reported: 2026-12-04T08:00:00.000Z',
        'Bridge: 0.19.1 on windows/amd64, service, up 1h 0m',
        'Board Manager: 2.2.0, Autodarts Desktop app (seen running on the bridge’s machine)',
        'Cameras: 3 at 1280×720, 30 fps',
        'Events socket: 420 frames, 57 darts, 0 refused; beds 0 Capitalised / 57 camelCase, last "singleInner"',
        'State poll: 1800 frames, 3 darts, 0 refused; beds 0 Capitalised / 3 camelCase, last "double"',
      ].join('\n'),
    )
  })

  it('says so when the bridge never reported', () => {
    expect(diagnosticsText('Garage', null, null, false)).toContain('No report from its bridge yet')
  })
})

describe('clockSkewS', () => {
  it('is how far ahead the bridge clock was, in seconds; null when the bridge did not say', () => {
    const at = new Date('2026-12-04T08:00:00Z')
    expect(clockSkewS({ ...sampleDiagnostics, sent_at: '2026-12-04T08:15:00.250Z' }, at)).toBe(900.3)
    expect(clockSkewS({ ...sampleDiagnostics, sent_at: '2026-12-04T07:59:58Z' }, at)).toBe(-2)
    expect(clockSkewS(sampleDiagnostics, at)).toBeNull()
  })
})

describe('clockText', () => {
  it('says how far off and which way, and calls a round trip in step', () => {
    expect(clockText(901.4)).toBe('15 min 1 s ahead of the server')
    expect(clockText(-120)).toBe('2 min behind the server')
    expect(clockText(-40)).toBe('40 s behind the server')
    expect(clockText(1.6)).toBe('in step with the server')
  })

  it('is a row of the copied text once the bridge says its time', () => {
    const text = diagnosticsText('Garage', { ...sampleDiagnostics, sent_at: '2026-12-04T08:15:00Z' }, '2026-12-04T08:00:00.000Z', true)
    expect(text).toContain('Clock: 15 min ahead of the server')
  })
})
