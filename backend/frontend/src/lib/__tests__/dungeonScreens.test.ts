import { describe, expect, it } from 'vitest'
import { render } from 'svelte/server'
import type { DungeonGame, DungeonSummary } from '$lib/api/game-ws'
import MapScreen from '$lib/components/dungeon/MapScreen.svelte'
import PartyScreen from '$lib/components/dungeon/PartyScreen.svelte'
import RunSummary from '$lib/components/dungeon/RunSummary.svelte'
import EventScreen from '$lib/components/dungeon/EventScreen.svelte'
import PlaceScreen from '$lib/components/dungeon/PlaceScreen.svelte'
import TreasureScreen from '$lib/components/dungeon/TreasureScreen.svelte'
import { controls } from './dungeonFixtures'

const names = ['Christoph', 'Lena', 'Max']
const hero = (seat: number, classId: string | null, hp = 80) => ({
  seat,
  classId,
  healSegment: null,
  hp,
  maxHp: 80,
  block: 0,
  artifacts: classId ? ['pinCushion'] : [],
})
const game = (over: Partial<DungeonGame> = {}): DungeonGame => ({
  phase: 'setup',
  difficulty: 'medium',
  floors: 9,
  floor: 0,
  room: null,
  path: [],
  cleared: 0,
  map: { lanes: 5, floors: [] },
  votes: [null, null, null],
  voteDarts: [null, null, null],
  order: [0, 1, 2],
  currentPlayer: 0,
  nextPlayer: 0,
  winner: null,
  outcome: null,
  visitLocked: true,
  gold: 0,
  heroes: [hero(0, 'brawler'), hero(1, 'healer'), hero(2, null)],
  items: [],
  itemNames: {},
  artifacts: {},
  battle: null,
  trace: null,
  offers: null,
  shop: false,
  elite: false,
  taken: null,
  placing: null,
  event: null,
  lastEvent: null,
  lastHeal: null,
  lastReward: null,
  summary: null,
  currentVisitDarts: [],
  totalDarts: [0, 0, 0],
  totalVisits: [0, 0, 0],
  ...over,
})
const send = () => {}

describe('PartyScreen', () => {
  it('marks taken classes with their hero, offers the rest, and waits for whoever is still picking', () => {
    const out = render(PartyScreen, { props: { game: game(), names, mySeats: [0, 1, 2], host: true, viewOnly: false, send } }).body
    expect(out).toContain('Choose your hero')
    expect(out).toContain('Pick for Max')
    expect(out).toContain('Waiting for Max to pick a hero.')
    // Max has no class yet: the host can't start
    expect(out).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>)[\s\S])*Start run<\/button>/)
  })
  it('lets only the host change the run and start it', () => {
    const ready = game({ heroes: [hero(0, 'brawler'), hero(1, 'healer'), hero(2, 'archer')] })
    const guest = render(PartyScreen, { props: { game: ready, names, mySeats: [2], host: false, viewOnly: false, send } }).body
    expect(guest).not.toContain('Start run')
    expect(guest).toContain('Waiting for the host to start.')
    expect(render(PartyScreen, { props: { game: ready, names, mySeats: [], host: true, viewOnly: false, send } }).body).toContain(
      'Everyone is ready.',
    )
  })
})

describe('MapScreen', () => {
  const map: DungeonGame['map'] = {
    lanes: 5,
    floors: [
      [{ lane: 2, type: 'fight' }],
      [
        { lane: 1, type: 'elite' },
        { lane: 3, type: 'treasure' },
      ],
      [{ lane: 2, type: 'boss' }],
    ],
  }
  const props = {
    names,
    viewOnly: false,
    keypad: false,
    canThrow: true,
    locked: false,
    canUndo: false,
    next: { label: 'Next player', prominent: false, enabled: false },
    onUndo: send,
    onNext: send,
    onBoardClick: send,
    onDart: send,
  }
  it('the map banner lists the elite artifact and the dropped item next to the gold', () => {
    const g = game({
      phase: 'map',
      cleared: 3,
      itemNames: { stoneWall: 'Stone Wall' },
      lastReward: { gold: 30, artifact: true, item: 'stoneWall', cleared: 3 },
    })
    const out = render(MapScreen, { props: { ...props, game: g } }).body
    expect(out).toContain('+30 gold from the fight')
    expect(out).toContain('Elite reward: an artifact for every hero.')
    expect(out).toContain('Segment item found: Stone Wall.')
  })

  it('shows the map, the party, the two ways up and who voted for which', () => {
    const g = game({
      phase: 'map',
      map,
      floor: 1,
      room: 2,
      path: [2],
      votes: ['left', null, null],
      currentPlayer: 1,
      heroes: [hero(0, 'brawler'), hero(1, 'healer'), hero(2, 'archer')],
    })
    const out = render(MapScreen, { props: { ...props, game: g } }).body
    expect(out).toContain('Act 1 · Floor 1 cleared')
    expect(out).toContain('1 of 3 threw')
    expect(out).toContain('Lena throws')
    expect(out).toContain('data-side="left"')
    expect(out).toContain('Leading · 1 vote')
    expect(out).toContain('data-room="treasure" data-state="next"')
    expect(out).toContain('data-room="fight" data-state="here"')
    expect(out).toContain('You are here')
  })
  const voted = (over: Partial<DungeonGame> = {}) =>
    game({
      phase: 'map',
      map,
      floor: 1,
      room: 2,
      path: [2],
      votes: ['left', 'right', null],
      voteDarts: [{ x: -0.5, y: 0.2, dist: 0.54 }, { x: 0.02, y: 0.01, dist: 0.022 }, null],
      order: [1, 0, 2],
      heroes: [hero(0, 'brawler'), hero(1, 'healer'), hero(2, 'archer')],
      ...over,
    })
  it('takes the vote on the board only, one dart: no dart slots, no hit tile, Undo and Next', () => {
    // A device that picked the keypad in another game still gets the board here
    const next = { label: 'Next player', prominent: true, enabled: true }
    const out = render(MapScreen, { props: { ...props, keypad: true, canUndo: true, next, game: voted() } }).body
    expect(out).toContain('aria-label="Dartboard"')
    expect(out).not.toContain('aria-label="Single 20"')
    expect(out).not.toMatch(/aria-label="Dart \d/)
    expect(out).not.toContain('not thrown yet')
    expect(out).toContain('Undo')
    expect(out.match(/Next player/g)?.length).toBeGreaterThanOrEqual(2)
  })
  it('marks each hero who threw with their class icon on the board, named, and no dartcade green', () => {
    const body = render(MapScreen, { props: { ...props, game: voted() } }).body
    expect(body.match(/data-testid="vote-marker"/g)).toHaveLength(2)
    expect(body).toContain('aria-label="Christoph, Brawler: 92 mm from the bull"')
    expect(body).toContain('aria-label="Lena, Healer: on the bullseye"')
    // The board draws no dart of its own here, and the vote screen holds no accent (dartcade lime) class
    expect(body).not.toContain('data-last-dart')
    expect(body).not.toMatch(/\b(?:bg|text|border|ring|stroke|fill)-accent\b/)
    expect(body).not.toContain('var(--color-accent)')
  })
  it('shows the turn order, closest to the bull first, with its hint', () => {
    const body = render(MapScreen, { props: { ...props, game: voted() } }).body
    expect(body).toContain('Turn order')
    expect(body).toMatch(/aria-label="1: Lena"[\s\S]*aria-label="2: Christoph"[\s\S]*aria-label="3: Max"/)
    expect(body).toMatch(/Closest to the bull\s+throws\s+first/)
  })
})

describe('RunSummary', () => {
  const summary = (outcome: DungeonSummary['outcome']): DungeonSummary => ({
    outcome,
    difficulty: 'medium',
    floors: 5,
    cleared: outcome === 'victory' ? 5 : 3,
    gold: 207,
    earned: { items: 2, artifacts: 1 },
    path: [
      { lane: 2, type: 'fight' },
      { lane: 1, type: 'elite' },
    ],
    heroes: [
      {
        ...hero(0, 'brawler'),
        damage: 4820,
        bestVisit: 743,
        healed: 0,
        blocked: 210,
        bestDart: { number: 20, ring: 'double', damage: 660 },
        damageByFloor: [100, 300],
      },
      { ...hero(1, 'healer'), damage: 2310, bestVisit: 312, healed: 640, blocked: 95, bestDart: null, damageByFloor: [50] },
    ],
    best: {
      seat: 0,
      darts: [
        { number: 19, ring: 'single' },
        { number: 11, ring: 'single' },
        { number: 20, ring: 'double' },
      ],
      damage: 743,
      enemy: 'dungeonWarden',
    },
    xp: outcome === 'victory' ? 410 : outcome === 'defeat' ? 160 : 0,
  })
  it('a won run: the result, the totals, the MVP and the best visit', () => {
    const out = render(RunSummary, { props: { summary: summary('victory'), names, darts: [120, 123], timeMs: 41 * 60_000 + 12_000 } }).body
    expect(out).toContain('Victory')
    expect(out).toContain('5 / 5')
    expect(out).toContain('7,130')
    expect(out).toContain('243')
    expect(out).toContain('D20 · 660')
    expect(out).toContain('MVP')
    expect(out).toContain('Christoph · S19, S11, D20 · 743 damage to the Dungeon Warden')
    expect(out).toContain('Run worth 410 XP each')
    expect(out).toContain('2 items, 1 artifacts')
  })
  it('a run stored before fight rewards has no rewards tile', () => {
    const { earned: _, ...old } = summary('victory')
    const out = render(RunSummary, { props: { summary: old, names, darts: [0, 0] } }).body
    expect(out).toContain('Victory')
    expect(out).not.toContain('Fight rewards')
  })
  it('a lost or given-up run says so, and an unknown time is a dash', () => {
    expect(render(RunSummary, { props: { summary: summary('defeat'), names, darts: [0, 0] } }).body).toContain('Defeat')
    const given = render(RunSummary, { props: { summary: summary(null), names, darts: [0, 0] } }).body
    expect(given).toContain('Given up')
    expect(given).toContain('–')
    expect(given).not.toContain('Run worth')
  })
})

describe('the economy', () => {
  const choosing = { names, mySeats: [0, 1], host: false, viewOnly: false, send }
  const party = [hero(0, 'brawler'), hero(1, 'mage')]

  it('a shop prices each artifact, shuts what the party cannot pay for, shows what a hero bought and lets them leave', () => {
    const shop = game({
      phase: 'treasure',
      heroes: party,
      gold: 50,
      shop: true,
      offers: [['spikedBuckler', 'pinCushion'], null],
      taken: [['twinBuckler'], ['tinderbox', 'frostbiteDagger']],
    })
    const out = render(TreasureScreen, { props: { game: shop, ...choosing } }).body
    expect(out).toContain('Shop')
    expect(out).toContain('50 gold.')
    // Pin Cushion (common, 40) is a button, Spiked Buckler (rare, 90) is not
    expect(out).toMatch(/<button[^>]*aria-label="Pin Cushion, common, 40 gold/)
    expect(out).not.toMatch(/<button[^>]*aria-label="Spiked Buckler/)
    // the hero still shopping sees what they bought beside what is left
    expect(out.match(/>Bought</g)).toHaveLength(3)
    expect(out).toContain('Leave shop')
    expect(out).toContain('Bought Tinderbox, Frostbite Dagger')
  })

  it('a treasure has no prices and says who took nothing', () => {
    const treasure = game({ phase: 'treasure', heroes: party, offers: [['pinCushion'], null], taken: [[], []] })
    const out = render(TreasureScreen, { props: { game: treasure, ...choosing } }).body
    expect(out).not.toContain('data-testid="price"')
    expect(out).toContain('Take nothing')
    expect(out).toContain('Took nothing')
  })

  it('an event shuts a decision the party cannot pay for', () => {
    const well = game({ phase: 'event', heroes: party, gold: 10, event: { id: 'well', votes: [null, null] } })
    const out = render(EventScreen, { props: { game: well, ...choosing } }).body
    expect(out).toContain('The party has only 10 gold.')
    expect(out.match(/<button[^>]*disabled/g)).toHaveLength(1)
  })

  it('placing an item asks for a dart, then says where it went', () => {
    const before = game({
      phase: 'place',
      heroes: party,
      currentPlayer: 1,
      itemNames: { stoneWall: 'Stone Wall' },
      placing: { item: 'stoneWall', placed: null, fight: false },
    })
    const out = render(PlaceScreen, { props: { game: before, names, ...controls } }).body
    expect(out).toContain('Lena, throw one dart: the Stone Wall goes on the number you hit')
    // The visit panel (board, darts, Next) takes the dart, for a party that enters darts by hand
    expect(out).toContain('Next player')
    const after = { ...before, placing: { item: 'stoneWall', placed: { number: 1, item: 'stoneWall' }, fight: false } }
    expect(render(PlaceScreen, { props: { game: after, names, ...controls } }).body).toMatch(
      /The Stone Wall sits on .*1.*Take your darts out/s,
    )
  })

  it("a fight's item says it was found; an event's does not", () => {
    const found = game({
      phase: 'place',
      heroes: party,
      itemNames: { stoneWall: 'Stone Wall' },
      placing: { item: 'stoneWall', placed: null, fight: true },
    })
    expect(render(PlaceScreen, { props: { game: found, names, ...controls } }).body).toContain('Segment item found: Place the Stone Wall')
    const event = { ...found, placing: { item: 'stoneWall', placed: null, fight: false } }
    expect(render(PlaceScreen, { props: { game: event, names, ...controls } }).body).not.toContain('Segment item found')
  })

  it('an elite reward is titled and says the elite is down', () => {
    const elite = game({ phase: 'treasure', heroes: party, elite: true, offers: [['pinCushion'], null], taken: [[], []] })
    const out = render(TreasureScreen, { props: { game: elite, ...choosing } }).body
    expect(out).toContain('Elite reward')
    expect(out).toContain('The elite is down')
  })
})
