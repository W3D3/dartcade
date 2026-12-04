import { describe, expect, it } from 'vitest'
import { diagnosticsText } from './boardDiagnostics.js'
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
