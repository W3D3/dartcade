import { describe, expect, it } from 'vitest'
import { seatPresent } from './seatPresence.js'

describe('seatPresent', () => {
  it.each([
    // (a) your own board and (b) another account's board alike: its bridge scores you, your phone is only a remote
    ['board online, screen closed', { bot: false, boardOnline: true, screenOpen: false }, true],
    // (c) a remote game whose seat's board dropped: you type the darts, so your screen must be there
    ['board offline, screen open', { bot: false, boardOnline: false, screenOpen: true }, true],
    ['board offline, screen closed', { bot: false, boardOnline: false, screenOpen: false }, false],
    // (d) manual entry: the screen is the scorer
    ['no board, screen open', { bot: false, boardOnline: false, screenOpen: true }, true],
    ['no board, screen closed', { bot: false, boardOnline: false, screenOpen: false }, false],
    ["a bot, its host's screen closed", { bot: true, boardOnline: false, screenOpen: false }, true],
  ])('%s → present %s', (_, link, present) => {
    expect(seatPresent(link)).toBe(present)
  })
})
