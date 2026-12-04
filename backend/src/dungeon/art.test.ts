import { describe, it, expect } from 'vitest'
import { makeGif, makePng, pngChunk } from '../test/artImages.js'
import { ArtError, ART_MAX_BYTES, etagOf, parseGif, parsePng } from './art.js'

describe('parsePng', () => {
  it('reads the size of a valid PNG', () => {
    expect(parsePng(makePng(48, 32))).toMatchObject({ width: 48, height: 32 })
  })

  it('refuses what is not a PNG, whatever its name or type', () => {
    expect(() => parsePng(makeGif())).toThrow(ArtError)
    expect(() => parsePng(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toThrow('not a PNG')
  })

  it('refuses a truncated, corrupt or padded file', () => {
    const png = makePng()
    expect(() => parsePng(png.subarray(0, png.length - 5))).toThrow('truncated')
    const flipped = Buffer.from(png)
    flipped[flipped.length - 20] ^= 0xff
    expect(() => parsePng(flipped)).toThrow('corrupt')
    expect(() => parsePng(Buffer.concat([png, Buffer.from('x')]))).toThrow('after the end')
  })

  it('refuses an animated PNG', () => {
    expect(() => parsePng(makePng(4, 4, [pngChunk('acTL', Buffer.alloc(8))]))).toThrow('animated PNG')
  })

  it('refuses a picture over 256 pixels or 128 KB', () => {
    expect(() => parsePng(makePng(257, 4))).toThrow('256 pixels')
    expect(() => parsePng(makePng(ART_MAX_BYTES, 1))).toThrow()
  })
})

describe('parseGif', () => {
  it('reads the size, the frames and the total play time', () => {
    expect(parseGif(makeGif(48, 48, [10, 20, 5]))).toMatchObject({ width: 48, height: 48, frames: 3, durationMs: 350 })
  })

  it('plays a 0 or 1 centisecond frame at 100 ms, as browsers do', () => {
    expect(parseGif(makeGif(4, 4, [0, 1])).durationMs).toBe(200)
  })

  it('refuses a truncated or corrupt GIF and a PNG', () => {
    const gif = makeGif()
    expect(() => parseGif(gif.subarray(0, gif.length - 1))).toThrow('truncated')
    expect(() => parseGif(gif.subarray(0, 20))).toThrow('truncated')
    expect(() => parseGif(makePng())).toThrow('not a GIF')
    expect(() => parseGif(Buffer.concat([gif, Buffer.from([0])]))).toThrow('after the end')
    expect(() => parseGif(makeGif(4, 4, []))).toThrow('corrupt')
  })

  it('refuses a GIF over 256 pixels', () => {
    expect(() => parseGif(makeGif(300, 10))).toThrow('256 pixels')
  })
})

it('hashes the bytes into an etag that changes with them', () => {
  expect(etagOf(makePng(4, 4))).not.toBe(etagOf(makePng(5, 4)))
  expect(etagOf(makePng(), makeGif())).toHaveLength(16)
})
