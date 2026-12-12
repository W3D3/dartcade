import type { z } from 'zod'
import type { components } from '../schema/api.js'
import type { CameraHealthMessageSchema } from '../schema/zod.js'
import { cameraVerdict } from '../shared/cameraHealth.js'

type CameraHealth = NonNullable<components['schemas']['Board']['cameraHealth']>
type CameraHealthData = z.infer<typeof CameraHealthMessageSchema>['data']

/** The cameras' health each camera-source bridge last sent (in memory, gone when the bridge drops). Absent: a Board Manager bridge, or offline. */
export class CameraHealthStore {
  private byBoard = new Map<string, CameraHealth>()

  /** Keeps the report; true when a camera's verdict changed, so the owner's pages should refetch. */
  set(boardId: string, data: CameraHealthData, receivedAt: Date): boolean {
    const next = toCameraHealth(data, receivedAt)
    const verdicts = (h: CameraHealth | undefined) => h?.cameras.map(c => c.verdict).join() ?? null
    const changed = verdicts(this.byBoard.get(boardId)) !== verdicts(next)
    this.byBoard.set(boardId, next)
    return changed
  }

  get(boardId: string): CameraHealth | null {
    return this.byBoard.get(boardId) ?? null
  }

  clear(boardId: string): void {
    this.byBoard.delete(boardId)
  }
}

export function toCameraHealth(d: CameraHealthData, receivedAt: Date): CameraHealth {
  return {
    receivedAt: receivedAt.toISOString(),
    fps: d.fps,
    calibratedAt: d.calibrated_at ?? null,
    detectorFailures: d.detector.failures,
    detectorError: d.detector.last_error ?? null,
    detectorErrorAt: d.detector.last_error_at ?? null,
    cameras: d.cameras.map(c => {
      const reading = {
        frameAgeMs: c.frame_age_ms,
        delayMs: c.delay_ms ?? null,
        unseen: c.unseen,
        stopped: c.stopped,
        drift: c.drift ? { checkedAt: c.drift.checked_at, mm: c.drift.mm ?? null, error: c.drift.error ?? null } : null,
      }
      return {
        index: c.index,
        input: c.input,
        verdict: cameraVerdict(reading),
        ...reading,
        darts: c.darts,
        fitMm: c.fit_mm ?? null,
        error: c.error ?? null,
      }
    }),
  }
}

export const cameraHealth = new CameraHealthStore()
