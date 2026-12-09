// The Dungeons & Darts art library: images an admin uploads for artifact icons (schema/api-v1.yaml, tags dungeon
// and admin). Every upload goes through dungeon/art.ts, which tells PNG and GIF by their bytes and refuses
// the rest. Players only read: the list and the image bytes.
import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import { requireAdmin } from '../auth/admin.js'
import { requireAuth } from '../auth/middleware.js'
import { ArtError, ART_MAX_BYTES, ART_MAX_IMAGES, etagOf, parseGif, parsePng } from '../dungeon/art.js'
import { artBytes, deleteArt, insertArt, listArt, renameArt, type ArtRow } from '../db/dungeonArt.js'
import { ARTIFACTS } from '../shared/dungeon/content/artifacts.js'
import type { ArtifactDef } from '../shared/dungeon/content/artifactRules.js'
import { ART_SLUG, slugify } from '../shared/dungeon/artSlug.js'
import { ApiError } from './errors.js'
import { RATE } from './rateLimits.js'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'

type Opts = FastifyPluginOptions & { db: Kysely<Database>; maxImages?: number }

/** The artifact definitions that show a library image. */
const usesOf = (slug: string): string[] =>
  Object.entries<ArtifactDef>(ARTIFACTS)
    .filter(([, a]) => a.art === slug)
    .map(([id]) => id)

const toJson = (r: ArtRow) => ({ ...r, createdAt: r.createdAt.toISOString(), uses: usesOf(r.slug) })

/** base64 of at most `ART_MAX_BYTES` bytes; Buffer.from() would silently skip stray characters. */
function decode(b64: string, what: string): Buffer {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 !== 0) throw new ApiError(400, { error: `${what} is not base64` })
  const bytes = Buffer.from(b64, 'base64')
  if (bytes.length > ART_MAX_BYTES) throw new ApiError(400, { error: `${what} is over ${ART_MAX_BYTES / 1024} KB` })
  return bytes
}

export function adminDungeonArtApiPlugin(app: FastifyInstance, opts: Opts, done: (err?: Error) => void): void {
  const { db, maxImages = ART_MAX_IMAGES } = opts

  app.get<Route<'listDungeonArt'>>('/api/dungeon/art', { preValidation: requireAuth, schema: fromSpec('listDungeonArt') }, async () => ({
    items: (await listArt(db)).map(toJson),
    max: maxImages,
  }))

  app.get<Omit<Route<'getDungeonArtImage'>, 'Reply'>>(
    '/api/dungeon/art/:file',
    { preValidation: requireAuth, schema: fromSpec('getDungeonArtImage') },
    async (req, reply) => {
      const [slug = '', ext] = req.params.file.split('.')
      const form = ext === 'gif' ? 'gif' : 'png'
      const image = await artBytes(db, slug, form)
      if (!image) throw new ApiError(404, { error: 'no such image' })
      // The URL carries the etag (?v=), so it is cached for good; a request without it revalidates
      const cache = req.query.v === image.etag ? 'private, max-age=31536000, immutable' : 'private, no-cache'
      return reply
        .header('content-type', form === 'png' ? 'image/png' : 'image/gif')
        .header('x-content-type-options', 'nosniff')
        .header('content-security-policy', "default-src 'none'; sandbox")
        .header('etag', `"${image.etag}-${form}"`)
        .header('cache-control', cache)
        .send(image.bytes)
    },
  )

  app.post<Route<'uploadDungeonArt'>>(
    '/api/admin/dungeon/art',
    // 2 x 128 KB as base64, plus the names
    {
      preValidation: [requireAuth, requireAdmin],
      schema: fromSpec('uploadDungeonArt'),
      bodyLimit: 400 * 1024,
      config: { rateLimit: RATE.strict },
    },
    async (req, reply) => {
      const { name, png: pngB64, gif: gifB64 } = req.body
      const slug = req.body.slug ?? slugify(name)
      if (!ART_SLUG.test(slug)) throw new ApiError(400, { error: 'slug must be lower-case letters, digits and hyphens' })
      const png = decode(pngB64, 'png')
      const gif = gifB64 ? decode(gifB64, 'gif') : null
      let durationMs: number | null = null
      let size
      try {
        size = parsePng(png)
        if (gif) {
          const g = parseGif(gif)
          if (g.width !== size.width || g.height !== size.height) throw new ArtError('the GIF and the PNG differ in size')
          durationMs = g.durationMs
        }
      } catch (err) {
        if (err instanceof ArtError) throw new ApiError(400, { error: err.message })
        throw err
      }
      const row = await insertArt(
        db,
        {
          slug,
          name: name.trim(),
          png,
          gif,
          width: size.width,
          height: size.height,
          durationMs,
          etag: etagOf(png, gif ?? Buffer.alloc(0)),
          uploadedBy: req.userId,
        },
        maxImages,
      )
      if (row === 'exists') throw new ApiError(409, { error: `there is already an image called ${slug}` })
      if (row === 'full') throw new ApiError(409, { error: `the library holds at most ${maxImages} images` })
      return reply.code(201).send(toJson(row))
    },
  )

  app.patch<Route<'renameDungeonArt'>>(
    '/api/admin/dungeon/art/:slug',
    { preValidation: [requireAuth, requireAdmin], schema: fromSpec('renameDungeonArt') },
    async req => {
      const name = req.body.name.trim()
      if (!name) throw new ApiError(400, { error: 'name is empty' })
      const row = await renameArt(db, req.params.slug, name)
      if (!row) throw new ApiError(404, { error: 'no such image' })
      return toJson(row)
    },
  )

  app.delete<Route<'deleteDungeonArt'>>(
    '/api/admin/dungeon/art/:slug',
    { preValidation: [requireAuth, requireAdmin], schema: fromSpec('deleteDungeonArt') },
    async (req, reply) => {
      const uses = usesOf(req.params.slug)
      if (uses.length) throw new ApiError(409, { error: `used by ${uses.join(', ')}` })
      if (!(await deleteArt(db, req.params.slug))) throw new ApiError(404, { error: 'no such image' })
      return reply.code(204).send()
    },
  )

  done()
}
