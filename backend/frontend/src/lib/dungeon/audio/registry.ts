// The sounds of Dungeons & Darts as data, in one place like ATTACK_FX: every sound effect and music track by a
// stable id. The files are found by id (assets.ts): drop `<id>.ogg` (or .mp3, .wav) next to the placeholders
// in lib/assets/dungeon/audio/ and it plays instead. A new sound is one entry here plus a file;
// `registry.test.ts` fails for an entry without a file and for an id the game uses that is not listed.

export type Sfx = {
  label: string
  group: string
  /** 0-1 at the sfx bus's full volume. */
  volume: number
  /** Random pitch shift, as a fraction either way (0.05: up or down by up to 5%), so a repeat sounds alive. */
  pitch: number
  /** Random volume loss, as a fraction (0.1: up to 10% quieter). */
  vary: number
  /** At most this many play at once; a new one past it cuts the oldest. */
  maxVoices: number
  /** Music dips under it: to this share of its volume, for this long (ms). */
  duck?: { to: number; ms: number }
}

const sfx = (group: string, label: string, o: Partial<Omit<Sfx, 'group' | 'label'>> = {}): Sfx => ({
  group,
  label,
  volume: 0.8,
  pitch: 0.04,
  vary: 0.1,
  maxVoices: 3,
  ...o,
})
const ui = (label: string, o?: Partial<Sfx>) => sfx('Interface', label, { pitch: 0.02, vary: 0.05, ...o })
const dart = (label: string, o?: Partial<Sfx>) => sfx('Darts', label, { maxVoices: 3, ...o })
const fx = (label: string, o?: Partial<Sfx>) => sfx('Effects', label, o)
const game = (label: string, o?: Partial<Sfx>) => sfx('Game', label, o)

export const SFX = {
  'ui.click': ui('Click'),
  'ui.hover': ui('Hover', { volume: 0.4, maxVoices: 1 }),
  'ui.toggle': ui('Toggle'),
  'ui.open': ui('Popup open'),
  'ui.close': ui('Popup close'),

  'dart.single': dart('Dart: single'),
  'dart.double': dart('Dart: double'),
  'dart.treble': dart('Dart: treble'),
  'dart.bull': dart('Dart: bull'),
  'dart.miss': dart('Dart: miss', { volume: 0.6 }),
  'dart.outside': dart('Dart: outside the board', { volume: 0.5 }),

  'pop.tick': sfx('Pop', 'A number ticks', { volume: 0.5, pitch: 0.08, maxVoices: 4 }),
  'pop.thunk': sfx('Pop', 'A multiplier thunks', { volume: 0.8 }),
  'pop.chime': sfx('Pop', 'Big damage chimes', { volume: 0.7, maxVoices: 2 }),

  'hit.weak': sfx('Hits', 'Weak spot hit'),
  'hit.resist': sfx('Hits', 'Resisted'),
  'hit.immune': sfx('Hits', 'Immune'),
  kill: sfx('Hits', 'Enemy down', { maxVoices: 2 }),
  telegraph: sfx('Hits', 'An enemy shows its move', { volume: 0.5, maxVoices: 2 }),

  'fx.hit': fx('Effect: hit'),
  'fx.crit': fx('Effect: crit', { duck: { to: 0.6, ms: 400 } }),
  'fx.chill': fx('Effect: chill'),
  'fx.burn': fx('Effect: burn'),
  'fx.scorch': fx('Effect: burn ticks', { volume: 0.6 }),
  'fx.block': fx('Effect: block'),
  'fx.slash': fx('Effect: slash'),
  'fx.goo': fx('Effect: goo'),
  'fx.drain': fx('Effect: drain'),
  'fx.shield': fx('Effect: shield'),
  'fx.cleave': fx('Effect: cleave', { duck: { to: 0.6, ms: 400 } }),
  'fx.charge': fx('Effect: charge', { maxVoices: 1 }),
  'fx.shockwave': fx('Effect: shock wave', { volume: 1, maxVoices: 1, duck: { to: 0.35, ms: 900 } }),
  'fx.jab': fx('Effect: jab'),
  'fx.stone': fx('Effect: stone skin'),
  'fx.bones': fx('Effect: bones'),

  heal: game('Heal'),
  'artifact.common': game('Artifact (common, uncommon)', { volume: 0.5 }),
  'artifact.rare': game('Artifact (rare, epic)', { volume: 0.6 }),
  'artifact.legendary': game('Artifact (legendary)', { volume: 0.7, duck: { to: 0.6, ms: 600 } }),
  coin: game('Gold gained', { pitch: 0.06, maxVoices: 4 }),
  'treasure.pick': game('Treasure taken'),
  'shop.buy': game('Bought'),
  'shop.deny': game("Can't afford"),
  'item.place': game('Item placed'),
  'vote.cast': game('Vote cast'),
  'room.enter': game('Room entered'),
  'floor.change': game('Next floor', { duck: { to: 0.5, ms: 800 } }),
  'clock.move': game('Clock hand moves', { volume: 0.5 }),
  'clock.tick': game('Clock number hit', { volume: 0.6, pitch: 0.08 }),
  'clock.stun': game('Clock stunned', { volume: 0.8, maxVoices: 1 }),
  rest: game('Rest'),
  'event.choose': game('Event choice'),
  'hero.down': game('Hero knocked out', { maxVoices: 2 }),
  'boss.intro': game('Boss enters', { volume: 1, maxVoices: 1, duck: { to: 0.3, ms: 1800 } }),
  'run.win': game('Run won', { volume: 1, maxVoices: 1, duck: { to: 0.2, ms: 2500 } }),
  'run.lose': game('Run lost', { volume: 1, maxVoices: 1, duck: { to: 0.2, ms: 2500 } }),
} as const satisfies Record<string, Sfx>

export type SfxId = keyof typeof SFX
export const isSfx = (id: string): id is SfxId => Object.hasOwn(SFX, id)
export const SFX_IDS = Object.keys(SFX).filter(isSfx)

export type Track = {
  label: string
  /** A bed that loops; the rest (the victory and defeat stingers) play once. */
  loop: boolean
  volume: number
}

export const MUSIC = {
  menu: { label: 'Menu and lobby', loop: true, volume: 0.8 },
  map: { label: 'Map', loop: true, volume: 0.8 },
  battle: { label: 'Battle', loop: true, volume: 0.8 },
  elite: { label: 'Elite battle', loop: true, volume: 0.85 },
  boss: { label: 'Boss battle', loop: true, volume: 0.9 },
  shop: { label: 'Shop', loop: true, volume: 0.8 },
  calm: { label: 'Rest, treasure and events', loop: true, volume: 0.7 },
  victory: { label: 'Victory', loop: false, volume: 0.9 },
  defeat: { label: 'Defeat', loop: false, volume: 0.9 },
} as const satisfies Record<string, Track>

export type TrackId = keyof typeof MUSIC
export const isTrack = (id: string): id is TrackId => Object.hasOwn(MUSIC, id)
export const TRACK_IDS = Object.keys(MUSIC).filter(isTrack)

/** The scenes of a run; each has one track. A scene without music would be a gap, so the map is total. */
export const SCENES = ['menu', 'map', 'battle', 'elite', 'boss', 'shop', 'rest', 'treasure', 'event', 'victory', 'defeat'] as const
export type Scene = (typeof SCENES)[number]

export const MUSIC_SCENE: Record<Scene, TrackId> = {
  menu: 'menu',
  map: 'map',
  battle: 'battle',
  elite: 'elite',
  boss: 'boss',
  shop: 'shop',
  rest: 'calm',
  treasure: 'calm',
  event: 'calm',
  victory: 'victory',
  defeat: 'defeat',
}
