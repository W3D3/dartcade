// Checks an uploaded art library image (Dungeons & Darts artifact icons) before it is stored. Only PNG and
// GIF are taken, told by their bytes: the signature, then every chunk or block up to the end, so a truncated
// or corrupt file is refused. No decoder is needed, so nothing here can be tricked into decoding a bomb.
import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'

export const ART_MAX_BYTES = 128 * 1024
export const ART_MAX_SIDE = 256
/** Library size cap, in images. */
export const ART_MAX_IMAGES = 500
/** A frame delay of 0 or 1 centisecond plays at 10, as browsers do. */
const MIN_DELAY_CS = 10

export type ArtImage = { width: number; height: number; bytes: number }
export type GifInfo = ArtImage & { frames: number; durationMs: number }

export class ArtError extends Error {}

const fail = (why: string): never => {
  throw new ArtError(why)
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function checkSize(width: number, height: number, bytes: number): void {
  if (bytes > ART_MAX_BYTES) fail(`image is over ${ART_MAX_BYTES / 1024} KB`)
  if (width < 1 || height < 1 || width > ART_MAX_SIDE || height > ART_MAX_SIDE) fail(`image must be 1 to ${ART_MAX_SIDE} pixels each way`)
}

export function parsePng(b: Buffer): ArtImage {
  if (b.length < 8 || !b.subarray(0, 8).equals(PNG_SIGNATURE)) return fail('not a PNG')
  let pos = 8
  let width = 0
  let height = 0
  let first = true
  let sawData = false
  for (;;) {
    if (pos + 12 > b.length) return fail('truncated PNG')
    const len = b.readUInt32BE(pos)
    const type = b.toString('latin1', pos + 4, pos + 8)
    if (len > b.length || pos + 12 + len > b.length) return fail('truncated PNG')
    const data = b.subarray(pos + 8, pos + 8 + len)
    if (crc32(b.subarray(pos + 4, pos + 8 + len)) !== b.readUInt32BE(pos + 8 + len)) return fail('corrupt PNG')
    if (first) {
      if (type !== 'IHDR' || len !== 13) return fail('not a PNG')
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      checkSize(width, height, b.length)
      first = false
    } else if (type === 'acTL' || type === 'fcTL' || type === 'fdAT') {
      return fail('animated PNG is not accepted: upload a GIF for an animation')
    } else if (type === 'IDAT') sawData = true
    pos += 12 + len
    if (type === 'IEND') break
  }
  if (!sawData) return fail('corrupt PNG')
  if (pos !== b.length) return fail('data after the end of the PNG')
  return { width, height, bytes: b.length }
}

export function parseGif(b: Buffer): GifInfo {
  const head = b.toString('latin1', 0, 6)
  if (b.length < 13 || (head !== 'GIF87a' && head !== 'GIF89a')) return fail('not a GIF')
  const width = b.readUInt16LE(6)
  const height = b.readUInt16LE(8)
  checkSize(width, height, b.length)
  const need = (n: number) => (n > b.length ? fail('truncated GIF') : n)
  const table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0)
  let pos = need(13 + table(b.readUInt8(10)))
  let frames = 0
  let delayCs = 0
  let durationCs = 0
  // Skips a run of data sub-blocks, each led by its length, up to the 0 that ends it
  const skipBlocks = (): void => {
    for (;;) {
      const n = b.readUInt8(need(pos + 1) - 1)
      pos += 1 + n
      if (n === 0) return
      need(pos)
    }
  }
  for (;;) {
    const marker = b.readUInt8(need(pos + 1) - 1)
    pos += 1
    if (marker === 0x3b) break
    if (marker === 0x21) {
      const label = b.readUInt8(need(pos + 1) - 1)
      pos += 1
      if (label === 0xf9) {
        need(pos + 6)
        delayCs = b.readUInt16LE(pos + 2)
      }
      skipBlocks()
    } else if (marker === 0x2c) {
      need(pos + 9)
      const fw = b.readUInt16LE(pos + 4)
      const fh = b.readUInt16LE(pos + 6)
      if (fw > width || fh > height) return fail('corrupt GIF')
      const flags = b.readUInt8(pos + 8)
      pos = need(pos + 9 + table(flags) + 1)
      skipBlocks()
      frames += 1
      durationCs += delayCs <= 1 ? MIN_DELAY_CS : delayCs
      delayCs = 0
    } else return fail('corrupt GIF')
  }
  if (frames === 0) return fail('corrupt GIF')
  if (pos !== b.length) return fail('data after the end of the GIF')
  return { width, height, bytes: b.length, frames, durationMs: durationCs * 10 }
}

export const etagOf = (...parts: Buffer[]): string => {
  const h = createHash('sha256')
  for (const p of parts) h.update(p)
  return h.digest('hex').slice(0, 16)
}
