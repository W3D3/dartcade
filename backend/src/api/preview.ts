import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import { fromSpec } from './spec.js'
import type { Route } from './route.js'
import type { Preview } from '../preview.js'

export function previewApiPlugin(
  app: FastifyInstance,
  opts: FastifyPluginOptions & { preview: Preview },
  done: (err?: Error) => void,
): void {
  app.get<Route<'getPreview'>>('/api/preview', { schema: fromSpec('getPreview') }, () => ({ preview: opts.preview }))
  done()
}
