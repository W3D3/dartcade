// Chat's limits and the one rule for what a message may be (server and SPA).

export const CHAT_RULES = {
  /** Characters (code points) in one message. */
  maxLength: 500,
  /** Messages one person may send across all chats in `burstMs`. */
  burst: 20,
  burstMs: 30_000,
  /** The same text again in the same chat within this is refused. */
  repeatMs: 10_000,
  /** A typing push goes out at most this often per person and chat. */
  typingMs: 2_000,
  /** Messages per page of history. */
  page: 50,
  /** How long messages are kept: DMs, match chats; a closed lobby's chat goes after `lobbyClosedMs`. */
  dmKeepMs: 90 * 24 * 3600_000,
  gameKeepMs: 7 * 24 * 3600_000,
  lobbyClosedMs: 3600_000,
  /** Characters in a report's reason. */
  reasonMax: 500,
  /** People in a group chat, its creator included. */
  groupMax: 20,
  /** Characters in a group's name. */
  groupNameMax: 40,
} as const

// Control characters except the new line
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/g

/**
 * A message as stored: Unicode NFC, control characters dropped (new lines kept, at most two in a
 * row), trimmed. Null when nothing is left or it is longer than `maxLength`.
 */
export function cleanMessage(raw: string): string | null {
  const text = raw
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (text.length === 0 || Array.from(text).length > CHAT_RULES.maxLength) return null
  return text
}

/** A group's name as stored: cleaned like a message, on one line. Null when empty or too long. */
export function cleanGroupName(raw: string): string | null {
  const name = (cleanMessage(raw.replace(/\s+/g, ' ')) ?? '').trim()
  return name.length === 0 || Array.from(name).length > CHAT_RULES.groupNameMax ? null : name
}

/** The two people of a DM in the order the table keeps them. */
export function dmPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a]
}
