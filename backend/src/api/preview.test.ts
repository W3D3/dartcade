import { describe, it, expect } from 'vitest'
import { createFastify } from './fastify.js'
import { previewApiPlugin } from './preview.js'
import type { Preview } from '../preview.js'

const URL_145 = 'https://github.com/W3D3/dartcade/pull/145'

describe('GET /api/preview', () => {
  const get = async (preview: Preview) => {
    const app = createFastify()
    await app.register(previewApiPlugin, { preview })
    const res = await app.inject({ method: 'GET', url: '/api/preview' })
    return { status: res.statusCode, body: res.json() }
  }

  it('answers the pull request, signed out', async () => {
    expect(await get({ pr: 145, url: URL_145 })).toEqual({ status: 200, body: { preview: { pr: 145, url: URL_145 } } })
  })

  it('answers null in production', async () => {
    expect(await get(null)).toEqual({ status: 200, body: { preview: null } })
  })
})
