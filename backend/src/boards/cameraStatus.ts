// The camera source's cameras and settings per board: reported by its bridge (cameras.status),
// changed through it (cameras.configure). In memory, gone when the bridge drops; the bridge keeps
// the settings and reports them on every connect.
import type { components } from '../schema/api.js'
import type { z } from 'zod'
import type { CamerasStatusMessageSchema } from '../schema/zod.js'

export type CameraReport = NonNullable<components['schemas']['BoardCameras']['cameras']>
type CamerasStatusData = z.output<typeof CamerasStatusMessageSchema>['data']

export class CameraStatus {
  private byBoard = new Map<string, CameraReport>()

  /** null: unknown (no camera source, an old bridge, or offline). */
  get(boardId: string): CameraReport | null {
    return this.byBoard.get(boardId) ?? null
  }

  /** A cameras.status from the board's bridge. */
  report(boardId: string, data: CamerasStatusData): void {
    this.byBoard.set(boardId, { ...data, error: data.error ?? null, pending: false })
  }

  /** A cameras.configure went to the bridge: pending until it reports back. */
  sent(boardId: string): CameraReport | null {
    const r = this.byBoard.get(boardId)
    if (!r) return null
    const pending = { ...r, pending: true }
    this.byBoard.set(boardId, pending)
    return pending
  }

  clear(boardId: string): void {
    this.byBoard.delete(boardId)
  }
}

export const cameraStatus = new CameraStatus()
