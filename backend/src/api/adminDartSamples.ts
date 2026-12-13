// The admin Dart samples page: training data for the dart detection model, its totals, a look at
// each sample's stills, and the download (schema/api-v1.yaml, tag admin): Board Manager samples as
// JPEGs and labels.jsonl, camera boards' as dartcade-vision datasets (detection/visionDataset.ts).
// Design: docs/superpowers/specs/2026-10-31-dart-detection-model-design.md,
// docs/superpowers/specs/2026-12-13-vision-training-export.md
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import { pack } from 'tar-stream'
import type { Database } from '../db/schema.js'
import { requireAdmin } from '../auth/admin.js'
import { requireAuth } from '../auth/middleware.js'
import {
  exportSamples,
  listSamples,
  newestSettledId,
  sampleStill,
  sampleStills,
  sampleTotals,
  visionDetails,
  type LabelledSample,
} from '../db/dartSamples.js'
import { VisionDataset, type TarEntry } from '../detection/visionDataset.js'
import { VisionMetaSchema } from '../detection/visionPairing.js'
import type { DetectionSource } from '../bridge-gw/connections.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & {
  db: Kysely<Database>
  /** DART_SAMPLES_MAX_GB in bytes; 0 when collection is off. */
  maxBytes: number
  now?: () => number
}

const PAGE = 50
/** Samples read per query while a download streams. */
const BATCH = 50
/** A dart is downloaded once its visit can no longer be corrected (Undo reopens only the last one). */
const SETTLE_MS = 60 * 60 * 1000

const toJson = (s: LabelledSample) => ({ ...s, capturedAt: s.capturedAt.toISOString() })

type Writer = {
  add: (batch: LabelledSample[], stills: Awaited<ReturnType<typeof sampleStills>>) => Promise<TarEntry[]>
  finish: () => TarEntry[]
}

export function adminDartSamplesApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db, maxBytes, now = Date.now } = opts
  const settledBefore = () => new Date(now() - SETTLE_MS)

  // The download's two formats: which samples, and how a batch of them becomes tar entries
  const formats: Record<'jpeg' | 'vision', { source: DetectionSource; suffix: string; writer: () => Writer }> = {
    jpeg: {
      source: 'board-manager',
      suffix: '',
      writer: () => {
        const labels: string[] = []
        return {
          add: (batch, stills) => {
            labels.push(...batch.map(s => JSON.stringify(toJson(s))))
            return Promise.resolve(stills.map(st => ({ name: `${st.sample_id}/${st.phase}-${st.cam}.jpg`, body: st.image })))
          },
          finish: () => [{ name: 'labels.jsonl', body: Buffer.from(labels.map(l => `${l}\n`).join('')) }],
        }
      },
    },
    vision: {
      source: 'cameras',
      suffix: '-vision',
      writer: () => {
        const dataset = new VisionDataset(new Date(now()))
        return {
          add: async (batch, stills) => {
            const details = await visionDetails(
              db,
              batch.map(s => s.id),
            )
            return batch.flatMap(s => {
              const d = details.get(s.id)
              const vision = VisionMetaSchema.safeParse(d?.vision)
              if (!d || !vision.success) return []
              return dataset.entries({ ...s, visitId: d.visitId, vision: vision.data, frames: stills.filter(st => st.sample_id === s.id) })
            })
          },
          finish: () => dataset.finish(),
        }
      },
    },
  }

  app.get<Route<'listAdminDartSamples'>>(
    '/api/admin/dart-samples',
    { preValidation: [requireAuth, requireAdmin], schema: fromSpec('listAdminDartSamples') },
    async req => {
      const [totals, settledNewestId, samples] = await Promise.all([
        sampleTotals(db),
        newestSettledId(db, settledBefore()),
        listSamples(db, { beforeId: req.query.before, label: req.query.label, limit: PAGE }),
      ])
      return {
        totals: { ...totals, maxBytes, newest: totals.newest?.toISOString() ?? null },
        settledNewestId,
        samples: samples.map(toJson),
      }
    },
  )

  app.get<Route<'getAdminDartSampleStill'>>(
    '/api/admin/dart-samples/:id/stills/:phase/:cam',
    { preValidation: [requireAuth, requireAdmin], schema: fromSpec('getAdminDartSampleStill') },
    async (req, reply) => {
      const { id, phase, cam } = req.params
      const image = await sampleStill(db, id, phase, cam)
      if (!image) return reply.code(404).send({ error: 'not found' })
      reply.header('content-type', image.subarray(1, 4).toString() === 'PNG' ? 'image/png' : 'image/jpeg')
      // A sample's stills never change
      reply.header('cache-control', 'private, max-age=31536000, immutable')
      return reply.send(image)
    },
  )

  // The reply is a stream, which the spec's binary body (typed as a Buffer) doesn't cover
  app.get<Omit<Route<'exportAdminDartSamples'>, 'Reply'>>(
    '/api/admin/dart-samples/export',
    { preValidation: [requireAuth, requireAdmin], schema: fromSpec('exportAdminDartSamples') },
    (req, reply) => {
      const { after, upTo, label, format = 'jpeg' } = req.query
      const tar = pack()
      const until = settledBefore()
      // Each entry resolves once the reader has taken it, so a big download never sits in memory
      const entry = (name: string, body: Buffer) =>
        new Promise<void>((resolve, reject) => {
          tar.entry({ name }, body, err => {
            if (err) reject(err)
            else resolve()
          })
        })
      const { source, suffix, writer } = formats[format]
      const out = writer()
      const write = async () => {
        let cursor = after
        for (;;) {
          const batch = await exportSamples(db, { afterId: cursor, upToId: upTo, label, source, limit: BATCH, settledBefore: until })
          if (batch.length === 0) break
          for (const e of await out.add(
            batch,
            await sampleStills(
              db,
              batch.map(s => s.id),
            ),
          ))
            await entry(e.name, e.body)
          cursor = batch[batch.length - 1]?.id
        }
        for (const e of out.finish()) await entry(e.name, e.body)
        tar.finalize()
      }
      write().catch((err: unknown) => {
        req.log.error({ err }, 'dart sample download failed')
        tar.destroy(err instanceof Error ? err : new Error(String(err)))
      })
      const name = `dart-samples-${after ?? '0'}-${upTo}${label ? `-${label}` : ''}${suffix}.tar`
      reply.header('content-type', 'application/x-tar')
      reply.header('content-disposition', `attachment; filename="${name}"`)
      return reply.send(tar)
    },
  )

  done()
}
