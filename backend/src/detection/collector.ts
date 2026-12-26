// Keeps camera darts as training data for the dart detection model: stills (Board Manager) or
// vision.sample parts (a camera board's own frames) and dart.detected events from the bridge go
// into a pairing, and each complete sample is stored when its board shares. Never in a game's way:
// every failure is logged and the sample dropped.
// Design: docs/superpowers/specs/2026-10-31-dart-detection-model-design.md,
// docs/superpowers/specs/2026-12-13-vision-training-export.md
import type { Warn } from '../log.js'
import type { DetectionSource } from '../bridge-gw/connections.js'
import type { FlagKey } from '../shared/flags.js'
import { z } from 'zod'
import { CAMS, SamplePairing, type Sample } from './pairing.js'
import { VisionPairing, type VisionPart } from './visionPairing.js'

/** The flags a source's samples need for the board's owner: both sources need the global one, Board Manager boards a flag of their own (off by default), camera boards the vision flag. */
export async function collectFlagsOn(source: DetectionSource, isOn: (key: FlagKey) => Promise<boolean>): Promise<boolean> {
  return (
    (await isOn('detection.collect.enabled')) &&
    (await isOn(source === 'cameras' ? 'boards.vision.enabled' : 'detection.collect.boardmanager.enabled'))
  )
}

type Opts = {
  /** Whether the board's samples are kept now (its setting, the flags for its owner). */
  shares: (boardId: string, source: DetectionSource) => Promise<boolean>
  save: (sample: Sample) => Promise<void>
  /** Sends samples.collect to the board's bridge, if it is connected and understands it. */
  tell: (boardId: string, enabled: boolean) => void
  warn: Warn
}

// Only the batch seq matters here; the event was checked against the schema when it was stored
const DartDetected = z.object({ source_seq: z.number().int().positive() })

export class SampleCollector {
  private pairing = new SamplePairing()
  private vision = new VisionPairing()

  constructor(private opts: Opts) {}

  /** A camera still from the bridge (only stills of the three cameras, fetched after an event). */
  still(boardId: string, still: { cam: number; source_seq?: number; previous_seq?: number }, jpeg: Buffer): void {
    if (!CAMS.some(cam => cam === still.cam) || !still.source_seq) return
    this.take(
      this.pairing.addStill(boardId, { cam: still.cam, sourceSeq: still.source_seq, previousSeq: still.previous_seq ?? null, jpeg }),
    )
  }

  /** One camera's part of a camera board's dart. */
  visionPart(boardId: string, part: VisionPart): void {
    this.take(this.vision.addPart(boardId, part))
  }

  /**
   * Tells the board's bridge whether to send its darts' frames (only a camera board does): after
   * its hello and when the owner changes the setting.
   * shortcut: a flag changed at #/admin/flags reaches a bridge on its next connect, not at once.
   */
  announce(boardId: string): void {
    this.opts.shares(boardId, 'cameras').then(
      enabled => this.opts.tell(boardId, enabled),
      (err: unknown) => this.opts.warn('samples.collect not sent', { boardId, err }),
    )
  }

  /** A stored bridge event; only dart.detected matters. */
  event(
    boardId: string,
    kind: string,
    data: unknown,
    bridgeEventId: string,
    { source, bmVersion }: { source: DetectionSource; bmVersion: string | null },
  ): void {
    if (kind !== 'dart.detected') return
    const dart = DartDetected.safeParse(data)
    if (!dart.success) return
    const pair = { sourceSeq: dart.data.source_seq, bridgeEventId, bmVersion }
    this.take(source === 'cameras' ? this.vision.addDart(boardId, pair) : this.pairing.addDart(boardId, pair))
  }

  /** The board's bridge is gone: what it sent before can't be paired with what it sends next. */
  clear(boardId: string): void {
    this.pairing.clear(boardId)
    this.vision.clear(boardId)
  }

  private take(sample: Sample | null): void {
    if (!sample) return
    this.store(sample).catch((err: unknown) => {
      this.opts.warn('dart sample not stored', { boardId: sample.boardId, bridgeEventId: sample.bridgeEventId, err })
    })
  }

  private async store(sample: Sample): Promise<void> {
    if (await this.opts.shares(sample.boardId, sample.vision ? 'cameras' : 'board-manager')) await this.opts.save(sample)
  }
}

/** DART_SAMPLES_MAX_GB: how much the stills may take (default 20 GB); 0 turns collection off. */
export function maxSampleBytes(env: NodeJS.ProcessEnv = process.env): number {
  const gb = Number(env.DART_SAMPLES_MAX_GB ?? 20)
  return Number.isFinite(gb) && gb > 0 ? Math.round(gb * 1024 ** 3) : 0
}
