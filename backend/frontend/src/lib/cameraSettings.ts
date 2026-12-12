// The Camera settings card's model: the bridge's report, the owner's unsaved choice, and what Save sends.
import type { BoardCameras, CameraSettings } from './api'

export type CameraReport = NonNullable<BoardCameras['cameras']>
export type CameraSize = CameraSettings['size']

export const SIZES: CameraSize[] = ['640x360', '960x540', '1280x720', '1920x1080']
const FPS = [15, 20, 25, 30]

/** The settings the bridge runs with now, as a draft to edit. */
export function draftOf(r: CameraReport): CameraSettings {
  return { cameras: [...r.cameras], fps: r.fps, lock: r.lock, size: isSize(r.size) ? r.size : '1280x720' }
}

/** A size the app offers; a calibration made at another size reports its own. */
export function isSize(s: string): s is CameraSize {
  return SIZES.some(size => size === s)
}

/** Every camera on the machine, the chosen ones first in scoring order, then the rest. */
export function rows(r: CameraReport, d: CameraSettings) {
  const byInput = new Map(r.devices.map(dev => [dev.input, dev]))
  const chosen = d.cameras.map(input => byInput.get(input) ?? { input, name: input, calibrated: false })
  const rest = r.devices.filter(dev => !d.cameras.includes(dev.input))
  return [...chosen, ...rest].map(dev => ({
    ...dev,
    position: d.cameras.indexOf(dev.input), // -1: not chosen
    lock: r.locks.find(l => l.input === dev.input)?.summary ?? null,
  }))
}

export function toggle(d: CameraSettings, input: string): CameraSettings {
  const cameras = d.cameras.includes(input) ? d.cameras.filter(c => c !== input) : [...d.cameras, input]
  return { ...d, cameras }
}

/** Moves a chosen camera one place up (-1) or down (1) in the scoring order. */
export function move(d: CameraSettings, input: string, by: -1 | 1): CameraSettings {
  const cameras = [...d.cameras]
  const i = cameras.indexOf(input)
  const j = i + by
  if (i < 0 || j < 0 || j >= cameras.length) return d
  ;[cameras[i], cameras[j]] = [cameras[j], cameras[i]]
  return { ...d, cameras }
}

/** The frame rates to offer: the usual ones, plus the bridge's own when it was set by hand. */
export function fpsChoices(current: number): number[] {
  return FPS.includes(current) ? FPS : [...FPS, current].sort((a, b) => a - b)
}

export function changed(r: CameraReport, d: CameraSettings): boolean {
  const now = draftOf(r)
  return now.fps !== d.fps || now.lock !== d.lock || now.size !== d.size || now.cameras.join('\n') !== d.cameras.join('\n')
}
