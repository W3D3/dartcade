// Tiny images generated in code for the art library tests: no real art is ever in the repository.
import { deflateSync, crc32 } from 'node:zlib'

const chunk = (type: string, data: Buffer): Buffer => {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(type, 4, 'latin1')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0)
  return Buffer.concat([head, data, crc])
}

/** A valid grey PNG of `w` x `h` pixels (8-bit grey, no interlace). */
export function makePng(w = 4, h = 4, extra: Buffer[] = []): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  const raw = Buffer.alloc((w + 1) * h, 0x80)
  for (let y = 0; y < h; y++) raw[y * (w + 1)] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    ...extra,
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export const pngChunk = chunk

/** A GIF89a of `w` x `h` with one frame per delay (in centiseconds); the frames are 1x1 and need no valid pixels to parse. */
export function makeGif(w = 4, h = 4, delaysCs: number[] = [10, 10]): Buffer {
  const parts: Buffer[] = []
  const lsd = Buffer.alloc(7)
  lsd.writeUInt16LE(w, 0)
  lsd.writeUInt16LE(h, 2)
  lsd[4] = 0x80 // a 2-colour global table
  parts.push(Buffer.from('GIF89a', 'latin1'), lsd, Buffer.alloc(6))
  for (const d of delaysCs) {
    const gce = Buffer.from([0x21, 0xf9, 4, 0, d & 0xff, d >> 8, 0, 0])
    const desc = Buffer.from([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0])
    parts.push(gce, desc, Buffer.from([2, 2, 0x44, 0x01, 0]))
  }
  parts.push(Buffer.from([0x3b]))
  return Buffer.concat(parts)
}
