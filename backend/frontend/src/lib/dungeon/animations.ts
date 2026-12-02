// The animation registry the admin playground's lab (#/admin/dungeon?tab=animations) plays. A new animation
// is one entry in `ANIMATIONS` and it shows up in the lab: an id, a label, a category, a description, the
// parameters it takes (the lab builds its panel from them) and `play`, which drives the lab's stage through
// `LabScene` on the lab's clock. Hit effects need no entry of their own: one is made for every `FxKind`
// in `FX` (lib/dungeon/fx/effects.ts), so a new kind appears here by itself; the enemy attacks in the content
// registries each need a line in `ATTACKS` (the test names the ones that lack one).
import { FX, type FxKind, type FxOptions } from './fx/effects'
import { PAL } from './fx/pixelfx'
import type { FxClock } from './fx/clock'

export const CATEGORIES = ['hit', 'attack', 'status', 'pop', 'fire', 'boss', 'screen', 'ui'] as const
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
  /** The damage numbers over enemy `i`, as the stage pops them (a list that grows pops its new numbers). */
  hits(enemy: number, list: number[]): void
  /** Burn and Chill on enemy `i`: its plate chips. */
  status(enemy: number, s: { burn: number; chilled: boolean }): void
  /** The damage popup (and the stage under it) playing a real trace of three darts of this visit. */
  playVisit(visit: Visit, done: () => void): () => void
  /** The Final damage card burning at this fire level. */
  fire(level: 1 | 2 | 3): void
  /** One of the room and run screens in place of the stage. */
  screen(name: ScreenName): void
  /** Back to the plain stage. */
  clear(): void
}

export const SCREENS = ['boss', 'treasure', 'rest', 'victory', 'defeat'] as const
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
} as const
export type Visit = keyof typeof VISITS
const isVisit = (v: unknown): v is Visit => typeof v === 'string' && Object.hasOwn(VISITS, v)
const visitOf = (v: unknown): Visit => (isVisit(v) ? v : 'Three T20')
const isFxKind = (k: string): k is FxKind => Object.hasOwn(FX, k)

export type Handle = { stop(): void; done: Promise<void> }
export type LabCtx = { clock: FxClock; scene: LabScene }

export type Animation = {
  id: string
  label: string
  category: Category
  description: string
  params: Params
  /** The enemy attacks (by name in the content registries) this entry stands for. */
  attacks?: readonly string[]
  play(ctx: LabCtx, p: Values): Handle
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

const FX_MS = (kind: FxKind) => FX[kind].mod.meta.duration * 1000 + 100
const KIND_NOTE: Record<string, string> = {
  hit: "A dart's hit on an enemy.",
  crit: 'A big or killing hit.',
  chill: 'Chill lands on an enemy.',
  burn: 'Burn lands on an enemy.',
  block: 'Block gained by a hero.',
}
const fxEntry = (kind: FxKind): Animation => ({
  id: `fx.${kind}`,
  label: `Effect: ${kind}`,
  category: kind === 'chill' || kind === 'burn' ? 'status' : 'hit',
  description: `${KIND_NOTE[kind] ?? 'A pixel effect.'} The pixelfx effect the battle stage plays for \`${kind}\`.`,
  params: fxParams(kind === 'block' ? 'hero' : 'enemy'),
  play: ({ clock, scene }, p) => timeline(clock, [[0, () => scene.fx(kind, targetOf(p), optsOf(p))]], FX_MS(kind)),
})

/** What each enemy attack looks like in the lab. Every attack of an enemy in the content registries needs a line here. */
export const ATTACKS: Record<string, { fx: FxKind | null; palette?: string; note: string }> = {
  'Slime Slam': { fx: 'hit', note: 'A heavy hit on every hero.' },
  'Bone Slash': { fx: 'hit', note: 'A slash on every hero.' },
  'Soul Touch': { fx: 'hit', palette: 'ice', note: 'Ignores block: a cold touch on every hero.' },
  'Heavy Swing': { fx: 'crit', note: 'A heavy swing on every hero.' },
  'Warden Slam': { fx: 'crit', palette: 'fire', note: 'The boss slams every hero.' },
  'Raise Shield': { fx: null, note: 'No attack: the enemy only changes its stance (nothing plays yet).' },
  'Gather Power': { fx: null, note: 'No attack: the boss charges (nothing plays yet).' },
}
const attackEntry = ([name, a]: [string, (typeof ATTACKS)[string]]): Animation => ({
  id: `attack.${name.toLowerCase().replaceAll(' ', '-')}`,
  label: `Attack: ${name}`,
  category: 'attack',
  attacks: [name],
  description: `${a.note} What the game plays today is the hit on each hero the enemy turn lands.`,
  params: {
    enemy: { type: 'number', label: 'Attacker', min: 0, max: 3, step: 1, default: 0 },
    heroes: { type: 'number', label: 'Heroes hit', min: 1, max: 4, step: 1, default: 2 },
  },
  play: ({ clock, scene }, p) => {
    const { fx } = a
    if (!fx) return timeline(clock, [], 1400)
    const palette = a.palette ? paletteOf(a.palette) : undefined
    const hits = Array.from({ length: Number(p.heroes) }, (_, i): [number, () => void] => [
      200 + i * 120,
      () => scene.fx(fx, { hero: i }, palette ? { palette } : undefined),
    ])
    return timeline(clock, hits, 1400)
  },
})

const visitParams: Params = { visit: { type: 'select', label: 'Visit', options: Object.keys(VISITS), default: 'Three T20' } }

export const ANIMATIONS: readonly Animation[] = [
  ...Object.keys(FX).filter(isFxKind).map(fxEntry),
  ...Object.entries(ATTACKS).map(attackEntry),
  {
    id: 'pop.numbers',
    label: 'Damage numbers',
    category: 'pop',
    description: 'The numbers that pop up over an enemy for each dart and are gone after a second.',
    params: {
      enemy: { type: 'number', label: 'Enemy', min: 0, max: 3, step: 1, default: 0 },
      darts: { type: 'number', label: 'Darts', min: 1, max: 6, step: 1, default: 3 },
      damage: { type: 'number', label: 'Damage per dart', min: 1, max: 999, step: 1, default: 60 },
    },
    play: ({ clock, scene }, p) => {
      const numbers = Array.from({ length: Number(p.darts) }, (_, i) => Number(p.damage) + i * 10)
      const steps = numbers.map((_, i): [number, () => void] => [i * 350, () => scene.hits(Number(p.enemy), numbers.slice(0, i + 1))])
      return timeline(
        clock,
        [...steps, [Number(p.darts) * 350 + 1100, () => scene.hits(Number(p.enemy), [])]],
        Number(p.darts) * 350 + 1200,
      )
    },
  },
  {
    id: 'popup.visit',
    label: 'Damage popup (a visit)',
    category: 'pop',
    description:
      'The visit popup playing a real trace of the engine: a dart per row, its chips, the pixel effects and the numbers over the enemy.',
    params: visitParams,
    play: ({ scene }, p) => {
      let finish = () => {}
      const done = new Promise<void>(r => (finish = r))
      const stop = scene.playVisit(visitOf(p.visit), finish)
      return {
        stop: () => {
          stop()
          finish()
        },
        done,
      }
    },
  },
  ...([1, 2, 3] as const).map((level): Animation => ({
    id: `fire.level-${level}`,
    label: `Fire level ${level}`,
    category: 'fire',
    description: `The Final damage card burning at level ${level}: the visit total reached ${['', 'half', 'three quarters', 'all'][level]} of the front enemy's HP.`,
    params: {},
    play: ({ clock, scene }) => timeline(clock, [[0, () => scene.fire(level)]], 3200),
  })),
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
