import { describe, expect, it } from 'vitest'
import { CHAT_RULES, cleanGroupName, cleanMessage, dmPair } from './chat.js'

describe('cleanMessage', () => {
  it('trims, normalises and keeps new lines, at most two in a row', () => {
    expect(cleanMessage('  hi\r\nthere\n\n\n\nyou  ')).toBe('hi\nthere\n\nyou')
    expect(cleanMessage('über')).toBe('über')
  })

  it('drops control characters and refuses what is left empty', () => {
    expect(cleanMessage('a\u0000b\u001bc\u007f')).toBe('abc')
    expect(cleanMessage(' \t\u0000 ')).toBeNull()
  })

  it('counts characters, not UTF-16 units', () => {
    expect(cleanMessage('🎯'.repeat(CHAT_RULES.maxLength))).not.toBeNull()
    expect(cleanMessage('a'.repeat(CHAT_RULES.maxLength + 1))).toBeNull()
  })

  it('keeps markup as plain text', () => {
    expect(cleanMessage('<b>hi</b>')).toBe('<b>hi</b>')
  })
})

it('orders a DM pair the way the table keeps it', () => {
  expect(dmPair('b', 'a')).toEqual(['a', 'b'])
  expect(dmPair('a', 'b')).toEqual(['a', 'b'])
})

describe('cleanGroupName', () => {
  it('keeps one line and refuses empty or too long names', () => {
    expect(cleanGroupName('  Tuesday\n  crew ')).toBe('Tuesday crew')
    expect(cleanGroupName(' \n ')).toBeNull()
    expect(cleanGroupName('x'.repeat(CHAT_RULES.groupNameMax))).toHaveLength(CHAT_RULES.groupNameMax)
    expect(cleanGroupName('x'.repeat(CHAT_RULES.groupNameMax + 1))).toBeNull()
  })
})
