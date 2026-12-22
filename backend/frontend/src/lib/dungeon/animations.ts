// The animation registry the admin playground's lab (#/admin/dungeon/animations) plays. A new animation
// is one entry in `ANIMATIONS` and it shows up in the lab: an id, a label, a category, a description, the
// parameters it takes (the lab builds its panel from them) and `play`, which drives the lab's stage through
// `LabScene` on the lab's clock. Hit effects need no entry of their own: one is made for every `FxKind`
// in `FX` (lib/dungeon/fx/effects.ts), so a new kind appears here by itself (with a line in `KINDS`); the enemy
// attacks come from `ATTACK_FX` (lib/dungeon/attackFx.ts), each played as a one-action enemy turn.
import { ENEMIES, intentsOf, type IntentId } from '$shared/dungeon/content/enemies'
import { ATTACK_FX, attackFxOf } from './attackFx'
import { FX, fxMs, type FxKind, type FxOptions } from './fx/effects'
import { PAL } from './fx/pixelfx'
import type { FxClock } from './fx/clock'

export const CATEGORIES = ['hit', 'attack', 'status', 'pop', 'boss', 'screen', 'ui'] as const
export type Category = (typeof CATEGORIES)[number]

export type Param =
  | { type: 'number'; label: string; min: number; max: number; step?: number; default: number }
  | { type: 'select'; label: string; options: readonly string[]; default: string }
  | { type: 'bool'; label: string; default: boolean }
export type Params = Record<string, Param>
export type Values = Record<string, number | string | boolean>

export const defaultsOf = (params: Params): Values => Object.fromEntries(Object.entries(params).map(([k, p]) => [k, p.default]))

/** Keeps what `values` says for each parameter the entry has, clamped to its range, and the default for the rest. */
export function normalize(params: Params, values: Values = {}): Values {
  const out: Values = {}
  for (const [k, p] of Object.entries(params)) {
    const v = values[k]
    if (p.type === 'number') out[k] = typeof v === 'number' && Number.isFinite(v) ? Math.min(p.max, Math.max(p.min, v)) : p.default
    else if (p.type === 'select') out[k] = typeof v === 'string' && p.options.includes(v) ? v : p.default
    else out[k] = typeof v === 'boolean' ? v : p.default
  }
  return out
}

/** Something on the stage: enemy or hero number `i` (0 to 3). */
export type Target = { enemy: number } | { hero: number }

/** What an entry can ask of the stage. The lab's controller implements it on its own state and clock. */
export interface LabScene {
  /** A pixel effect on a target, through the stage's own effect layer. */
  fx(kind: FxKind, at: Target, opts?: FxOptions): void
  /** Burn and Chill on enemy `i`: its plate chips. */
  status(enemy: number, s: { burn: number; chilled: boolean }): void
  /** A real trace of three darts of this visit popping dart by dart over the enemies and stacking in This visit. */
  playVisit(visit: Visit, done: () => void): () => void
  /** Enemy `by` acting `intent` on the first `heroes` heroes, played as the enemies' turn plays it. */
  /** `stunned`: the enemy skips it, as a stunned enemy does. */
  attack(intent: IntentId, by: number, heroes: number, stunned: boolean, done: () => void): () => void
  /** One of the room and run screens in place of the stage. */
  screen(name: ScreenName): void
  /** Back to the plain stage. */
  clear(): void
}

export const SCREENS = ['boss', 'treasure', 'elite', 'shop', 'place', 'rest', 'victory', 'defeat'] as const
export type ScreenName = (typeof SCREENS)[number]
export const VISITS = {
  'Three S20': [
    [20, 1],
    [20, 1],
    [20, 1],
  ],
  'Three T20': [
    [20, 3],
    [20, 3],
    [20, 3],
  ],
  'D20, T19, miss': [
    [20, 2],
    [19, 3],
    [0, 0],
  ],
  // Against a Clockmaster in front (its clock starts on 1): the clock moves to 2, 4, 5 and the third hit stuns it
  'S1, D2, S4 (stuns a Clockmaster)': [
    [1, 1],
    [2, 2],
    [4, 1],
  ],
} as const
export type Visit = keyof typeof VISITS
const isVisit = (v: unknown): v is Visit => typeof v === 'string' && Object.hasOwn(VISITS, v)
const visitOf = (v: unknown): Visit => (isVisit(v) ? v : 'Three T20')
const isFxKind = (k: string): k is FxKind => Object.hasOwn(FX, k)
const isIntent = (k: string): k is IntentId => Object.hasOwn(ATTACK_FX, k)

export type Handle = { stop(): void; done: Promise<void> }
export type LabCtx = { clock: FxClock; scene: LabScene }

export type Animation = {
  id: string
  label: string
  category: Category
  description: string
  params: Params
  /** The enemy intents (content/enemies.ts) this entry stands for. */
  attacks?: readonly IntentId[]
  play(ctx: LabCtx, p: Values): Handle
}

/** A handle on something the scene plays until it calls `done`. */
export function started(play: (done: () => void) => () => void): Handle {
  let finish = () => {}
  const done = new Promise<void>(r => (finish = r))
  const stop = play(finish)
  return {
    stop: () => {
      stop()
      finish()
    },
    done,
  }
}

/** A set of things at times on the lab's clock, ended at `end`; `stop` cancels what has not happened. */
export function timeline(clock: FxClock, steps: [ms: number, fn: () => void][], end: number): Handle {
  const cancels: (() => void)[] = []
  let finish = () => {}
  const done = new Promise<void>(r => (finish = r))
  for (const [ms, fn] of steps) cancels.push(clock.after(ms, fn))
  cancels.push(clock.after(end, finish))
  return {
    stop() {
      cancels.forEach(c => c())
      finish()
    },
    done,
  }
}

const SIDE = ['enemy', 'hero'] as const
const targetParams = (side: 'enemy' | 'hero'): Params => ({
  side: { type: 'select', label: 'On', options: SIDE, default: side },
  index: { type: 'number', label: 'Number', min: 0, max: 3, step: 1, default: 0 },
})
export const targetOf = (p: Values): Target => (p.side === 'hero' ? { hero: Number(p.index) } : { enemy: Number(p.index) })

const PALETTES = ['default', ...Object.keys(PAL)]
const paletteOf = (name: string): string[] | undefined => (Object.hasOwn(PAL, name) ? PAL[name] : undefined)
const fxParams = (side: 'enemy' | 'hero'): Params => ({
  ...targetParams(side),
  palette: { type: 'select', label: 'Palette', options: PALETTES, default: 'default' },
  flip: { type: 'bool', label: 'Flip', default: false },
  seed: { type: 'number', label: 'Seed', min: 0, max: 9999, step: 1, default: 1 },
})
const optsOf = (p: Values): FxOptions => {
  const palette = paletteOf(String(p.palette))
  return { seed: Number(p.seed), flip: !!p.flip, ...(palette ? { palette } : {}) }
}

const KINDS: Record<FxKind, { note: string; category: Category }> = {
  hit: { note: "A dart's hit on an enemy.", category: 'hit' },
  crit: { note: 'A big or killing hit.', category: 'hit' },
  chill: { note: 'Chill lands on an enemy: frost over its own sprite.', category: 'status' },
  burn: { note: 'Burn lands on an enemy: flames licking its own sprite.', category: 'status' },
  scorch: { note: "Burn ticks in the enemies' turn: a short flare on its own sprite.", category: 'status' },
  block: { note: 'Block gained by a hero.', category: 'hit' },
  slash: { note: 'A bone-white slash in front of the hero it hits.', category: 'attack' },
  goo: { note: 'A splat of green goo on a hero.', category: 'attack' },
  drain: { note: 'Orbs drained from a hero, whipping back to the one who cast it.', category: 'attack' },
  shield: { note: 'A shield of light raised on the body of the one who casts it.', category: 'attack' },
  cleave: { note: 'A heavy crossing double cut.', category: 'attack' },
  charge: { note: 'Power gathering round the one who casts it: a telegraph.', category: 'attack' },
  shockwave: { note: "A slam's shock wave across the floor.", category: 'attack' },
  jab: { note: "The Warden's Bone Jab: a quick bone-white stab at each hero.", category: 'attack' },
  stone: { note: "The Warden's Stone Skin: a grey shield shimmering over the Warden.", category: 'attack' },
  bones: { note: 'A bone-white burst where a summoned skeleton rises.', category: 'attack' },
  stun: { note: 'Stars and birds circling a stunned enemy: the dart that stuns it, and the turn it skips.', category: 'status' },
}
const fxEntry = (kind: FxKind): Animation => ({
  id: `fx.${kind}`,
  label: `Effect: ${kind}`,
  category: KINDS[kind].category,
  description: `${KINDS[kind].note} The pixelfx effect the battle stage plays for \`${kind}\`.`,
  params: fxParams(kind === 'block' ? 'hero' : 'enemy'),
  play: ({ clock, scene }, p) => timeline(clock, [[0, () => scene.fx(kind, targetOf(p), optsOf(p))]], fxMs(kind)),
})

const INTENTS: readonly { id: string; name: string }[] = Object.values(ENEMIES).flatMap(e => intentsOf(e.pattern))
const attackEntry = (id: IntentId): Animation => {
  const look = attackFxOf(id)
  return {
    id: `attack.${id}`,
    label: `Attack: ${INTENTS.find(i => i.id === id)?.name ?? id}`,
    category: 'attack',
    attacks: [id],
    description: `What the enemies' turn plays for it (ATTACK_FX): the attacker's ${look.enemyAnim}, then \`${look.effect}\` on ${
      look.at === 'hero' ? 'each hero it hits' : look.at === 'floor' ? "the party's floor" : 'the attacker'
    }, shake ${look.react.shake}, hit-stop ${look.react.hitStopMs} ms${look.react.flinch ? ', the heroes flinch' : ''}.`,
    params: {
      enemy: { type: 'number', label: 'Attacker', min: 0, max: 3, step: 1, default: 0 },
      heroes: { type: 'number', label: 'Heroes hit', min: 1, max: 4, step: 1, default: 2 },
    },
    play: ({ scene }, p) => started(done => scene.attack(id, Number(p.enemy), Number(p.heroes), false, done)),
  }
}

const visitParams: Params = { visit: { type: 'select', label: 'Visit', options: Object.keys(VISITS), default: 'Three T20' } }

export const ANIMATIONS: readonly Animation[] = [
  ...Object.keys(FX).filter(isFxKind).map(fxEntry),
  ...Object.keys(ATTACK_FX).filter(isIntent).map(attackEntry),
  {
    id: 'turn.stunned',
    label: 'Stunned: a skipped turn',
    category: 'attack',
    description: `A stunned enemy's turn (STUNNED in attackFx.ts): it reels with stars round its head and the action it showed (here the Clockmaster's Midnight Chime) does nothing.`,
    params: { enemy: { type: 'number', label: 'Enemy', min: 0, max: 3, step: 1, default: 0 } },
    play: ({ scene }, p) => started(done => scene.attack('midnightChime', Number(p.enemy), 0, true, done)),
  },
  {
    id: 'pop.visit',
    label: 'Dart pop (a visit)',
    category: 'pop',
    description:
      "A real trace of the engine, dart by dart (Dungeon-Pixel-Pop): each dart's number pops over the enemy, its modifiers drop in as chips, it lands with its pixel effect, a kill moves the bracket on, and This visit stacks the rows.",
    params: visitParams,
    play: ({ scene }, p) => started(done => scene.playVisit(visitOf(p.visit), done)),
  },
  {
    id: 'boss.intro',
    label: 'Boss entrance',
    category: 'boss',
    description: 'The Dungeon Warden under red spotlights, with its weak spots, HP and opening move.',
    params: {},
    play: ({ clock, scene }) => timeline(clock, [[0, () => scene.screen('boss')]], 3000),
  },
  {
    id: 'screen.treasure',
    label: 'Treasure reveal',
    category: 'screen',
    description: 'A treasure room: each hero is offered three artifacts to take.',
    params: {},
    play: ({ clock, scene }) => timeline(clock, [[0, () => scene.screen('treasure')]], 3000),
  },
  {
    id: 'screen.elite',
    label: 'Elite reward',
    category: 'screen',
    description: 'An elite fight is won: each hero picks one of three artifacts, at least one uncommon or better.',
    params: {},
    play: ({ clock, scene }) => timeline(clock, [[0, () => scene.screen('elite')]], 3000),
  },
  {
    id: 'screen.shop',
    label: 'Shop',
    category: 'screen',
    description: "A shop: each hero may buy as many of their two artifacts as the party's gold pays for, then leaves.",
    params: {},
    play: ({ clock, scene }) => timeline(clock, [[0, () => scene.screen('shop')]], 3000),
  },
  {
    id: 'screen.place',
    label: 'Placing an item',
    category: 'screen',
    description: "An event or a won fight gave a segment item: the next dart's number takes it.",
    params: {},
    play: ({ clock, scene }) => timeline(clock, [[0, () => scene.screen('place')]], 3000),
  },
  {
    id: 'screen.rest',
    label: 'Rest campfire glow',
    category: 'screen',
    description: 'The party around the campfire of a rest room.',
    params: {},
    play: ({ clock, scene }) => timeline(clock, [[0, () => scene.screen('rest')]], 3000),
  },
  ...(['victory', 'defeat'] as const).map((name): Animation => ({
    id: `screen.${name}`,
    label: name === 'victory' ? 'Victory' : 'Defeat',
    category: 'screen',
    description: name === 'victory' ? 'The run is won: confetti and the cheering party.' : 'The run is lost: the fallen party.',
    params: {},
    play: ({ clock, scene }) => timeline(clock, [[0, () => scene.screen(name)]], 3500),
  })),
  {
    id: 'status.badges',
    label: 'Status chips (Burn, Chill)',
    category: 'status',
    description: "An enemy's plate gaining Burn and Chill chips and losing them again.",
    params: {
      enemy: { type: 'number', label: 'Enemy', min: 0, max: 3, step: 1, default: 0 },
      burn: { type: 'number', label: 'Burn', min: 0, max: 99, step: 1, default: 12 },
      chilled: { type: 'bool', label: 'Chilled', default: true },
    },
    play: ({ clock, scene }, p) =>
      timeline(
        clock,
        [
          [0, () => scene.status(Number(p.enemy), { burn: Number(p.burn), chilled: !!p.chilled })],
          [2200, () => scene.status(Number(p.enemy), { burn: 0, chilled: false })],
        ],
        2600,
      ),
  },
]

export const animationById = (id: string): Animation | undefined => ANIMATIONS.find(a => a.id === id)
