// Event rooms: a text and 2 to 4 decisions the party votes on. Each decision that gives something
// costs something (HP, gold), and one always walks on.
import type { SegmentItemId } from './segmentItems.js'

/**
 * What a decision does. `hp` heals (or, negative, hurts but never downs) every living hero; `gold` adds to (or,
 * negative, takes from) the shared purse; `artifact` gives each living hero a random one; `item` has the hero up
 * place one with a dart (the room's place scene).
 */
export type Outcome =
  | { kind: 'gold'; value: number }
  | { kind: 'hp'; value: number }
  | { kind: 'artifact' }
  | { kind: 'item'; item: SegmentItemId }

/** `cost`: gold the party must hold to choose it (the outcomes take it). */
export type Decision = { label: string; outcomes: Outcome[]; cost?: number }

/** The gold a decision needs the party to hold. */
export const costOf = (d: Decision): number => d.cost ?? 0

export type EventEntry = { title: string; text: string; decisions: [Decision, Decision, ...Decision[]] }

export const EVENTS = {
  shrine: {
    title: 'Cracked Shrine',
    text: 'A cracked shrine hums in the dark. A gem glows in its base.',
    decisions: [
      { label: 'Pray (heal 15)', outcomes: [{ kind: 'hp', value: 15 }] },
      {
        label: 'Pry out the gem (+30 gold, -10 HP)',
        outcomes: [
          { kind: 'gold', value: 30 },
          { kind: 'hp', value: -10 },
        ],
      },
      { label: 'Walk on', outcomes: [] },
    ],
  },
  forge: {
    title: 'Abandoned Forge',
    text: 'An abandoned forge, still warm. Two tools lie on the anvil: one of them can be set into the board.',
    decisions: [
      { label: 'Take the Whetstone Rune', outcomes: [{ kind: 'item', item: 'whetstoneRune' }] },
      { label: 'Take the Stone Wall', outcomes: [{ kind: 'item', item: 'stoneWall' }] },
    ],
  },
  gambler: {
    title: 'Bone Gambler',
    text: 'A skeleton rattles a cup of dice. "Blood for treasure," it grins.',
    decisions: [
      { label: 'Roll the bones (-10 HP each, an artifact each)', outcomes: [{ kind: 'hp', value: -10 }, { kind: 'artifact' }] },
      { label: 'Walk on', outcomes: [] },
    ],
  },
  well: {
    title: 'Wishing Well',
    text: 'Clear water at the bottom of an old well. Coins glint below the surface.',
    decisions: [
      {
        label: 'Toss in 25 gold (heal 30)',
        cost: 25,
        outcomes: [
          { kind: 'gold', value: -25 },
          { kind: 'hp', value: 30 },
        ],
      },
      {
        label: 'Fish out the coins (+20 gold, -5 HP)',
        outcomes: [
          { kind: 'gold', value: 20 },
          { kind: 'hp', value: -5 },
        ],
      },
      { label: 'Walk on', outcomes: [] },
    ],
  },
} as const satisfies Record<string, EventEntry>

export type EventId = keyof typeof EVENTS
export const isEventId = (id: string): id is EventId => Object.hasOwn(EVENTS, id)
export const EVENT_IDS: EventId[] = Object.keys(EVENTS).filter(isEventId)
