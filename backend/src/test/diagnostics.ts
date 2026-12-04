import type { BridgeDiagnostics } from '../db/boardDiagnostics.js'

/** A bridge.diagnostics report as a bridge on Board Manager 2 sends it (synthetic). */
export const sampleDiagnostics: BridgeDiagnostics = {
  bridge_version: '0.19.1',
  os: 'windows',
  arch: 'amd64',
  run_mode: 'service',
  container: false,
  uptime_s: 3600,
  bm_version: '2.2.0',
  bm_flavour: 'desktop',
  bm_flavour_from: 'process',
  cameras: { count: 3, width: 1280, height: 720, fps: 30 },
  paths: {
    ws: { frames: 420, darts: 57, refused: 0, beds_upper: 0, beds_camel: 57, last_bed: 'singleInner' },
    poll: { frames: 1800, darts: 3, refused: 0, beds_upper: 0, beds_camel: 3, last_bed: 'double' },
  },
}
