import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import type { DungeonGame } from '$lib/api/game-ws'
import { INTENT_IDS } from '$shared/dungeon/content/enemies'
import { DEFAULT_CONTENT } from '$shared/dungeon/content/overrides.js'
import { resolveVisit } from '$shared/dungeon/resolve'
import { attackFxOf } from '$lib/dungeon/attackFx'
import { TURN_CAP_MS } from '$lib/dungeon/turnPlayer.svelte'
import type { Hit } from '$shared/dungeon/hit'
import DungeonBattleHost from './DungeonBattleHost.svelte'
import { dart, game, hero, skeleton, slime, view } from './dungeonFixtures'

// In the browser: each dart of the open visit plays as it lands (Dungeon-Pixel-Pop). S19 on the rune
// kills the Slime (weak to 19); S1 (the Healer's number) and S5 then hit the Skeleton.
const HITS: Hit[] = [
  { number: 19, ring: 'single', score: 19 },
  { number: 1, ring: 'single', score: 1 },
  { number: 5, ring: 'single', score: 5 },
]
const SEGMENTS = [dart('S19', 19, 1, 19), dart('S1', 1, 1, 1), dart('S5', 5, 1, 5)]

/** The snapshot once the first `n` darts landed (`hits` to throw others). */
function after(n: number, hits = HITS): DungeonGame {
  const r = resolveVisit({
    seat: 0,
    visit: hits.slice(0, n),
    heroes: [hero(0, { healSegment: 1 }), hero(1)],
    enemies: [slime, skeleton],
    items: [{ number: 19, item: 'whetstoneRune' }],
    gold: 0,
    content: DEFAULT_CONTENT,
  })
  const enemies = r.enemies.map(view)
  return game({
    trace: r.trace,
    currentVisitDarts: SEGMENTS.slice(0, n),
    visitLocked: n === 3,
    battle: { ...game().battle!, target: enemies.find(e => e.hp > 0)?.uid ?? null, enemies },
  })
}

function setup(initial: DungeonGame, onNext = () => {}) {
  const target = document.createElement('div')
  document.body.append(target)
  const app = mount(DungeonBattleHost, { target, props: { initial, onNext } })
  flushSync()
  const q = (sel: string) => target.querySelector(sel)
  const all = (sel: string) => [...target.querySelectorAll(sel)]
  return {
    target,
    set: (g: DungeonGame) => {
      app.set(g)
      flushSync()
    },
    // In steps, so the effects that start each next beat run between them as in a browser
    tick: (ms: number) => {
      for (let t = 0; t < ms; t += 25) {
        vi.advanceTimersByTime(25)
        flushSync()
      }
    },
    number: () => q('[data-testid="dart-pop-number"]')?.textContent.trim() ?? null,
    pop: () => q('[data-testid="dart-pop"]'),
    rows: () => all('[data-testid="row-damage"]').map(e => e.textContent.trim()),
    front: () => q('[data-front="true"] .truncate')?.textContent,
    shot: () => q('[data-testid="battle-stage"] canvas')?.getAttribute('data-shot') ?? null,
    done: () => {
      void unmount(app)
      target.remove()
    },
  }
}

const damage = (n: number, i: number) => String(after(n).trace!.darts[i].damage)

describe('damage per dart in the browser', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('pops the dart, stacks each modifier onto its number, drops it in and leaves nothing on the enemy', () => {
    vi.useFakeTimers()
    const s = setup(after(1))
    const seen = new Set<string>()
    for (let i = 0; i < 40 && s.pop(); i++) {
      if (s.number()) seen.add(s.number()!)
      s.tick(50)
    }
    // 19, +10 rune 29, +15 Crystal Ball 44, x2 weak 88: the number grows with each chip, then lands
    expect([...seen]).toEqual(['19', '29', '44', '88'])
    expect(s.pop(), 'nothing lingers once it landed').toBeNull()
    expect(s.rows()).toEqual([damage(1, 0)])
    expect(s.shot()).toBe('crit')
    s.done()
  })

  it('moves the target to the next enemy once the killing dart lands, before the next dart', () => {
    vi.useFakeTimers()
    const s = setup(after(1))
    expect(s.front(), 'the slime until the dart lands').toBe('Slime')
    s.tick(3000)
    expect(s.front()).toBe('Skeleton')
    s.tick(2000)
    s.set(after(2))
    expect(s.number(), 'the next dart pops at once').toBe('1')
    const chip = () => s.pop()?.querySelector('[data-testid="pop-chip"]') ?? null
    s.tick(200)
    expect(chip(), 'its pop holds before the first modifier').toBeNull()
    s.tick(200)
    expect(chip(), 'then the modifier stacks').not.toBeNull()
    s.tick(3000)
    expect(s.rows()).toEqual([damage(2, 0), damage(2, 1)])
    expect(s.front()).toBe('Skeleton')
    s.done()
  })

  it('catches up when darts land faster than they play, and drops none', () => {
    vi.useFakeTimers()
    const s = setup(after(1))
    s.set(after(2))
    s.set(after(3))
    // Played at full length this queue takes about 3.9 s; behind by two darts it runs faster
    s.tick(2200)
    expect(s.rows()).toEqual([damage(3, 0), damage(3, 1), damage(3, 2)])
    s.tick(2000)
    expect(s.pop()).toBeNull()
    expect(document.querySelector('[data-testid="visit-total"]')?.textContent.trim()).toBe(String(after(3).trace!.total))
    s.done()
  })

  it('snaps to a corrected dart without replaying the darts before it', () => {
    vi.useFakeTimers()
    const s = setup(after(2))
    expect(s.pop(), 'a visit opened mid-way shows where it is').toBeNull()
    const miss: Hit[] = [{ number: 0, ring: 'miss', score: 0 }, HITS[1]]
    const corrected = after(2, miss)
    s.set({ ...corrected, currentVisitDarts: [dart('Miss', 0, 0, 0), SEGMENTS[1]] })
    expect(s.pop()).toBeNull()
    expect(s.rows()).toEqual(corrected.trace!.darts.map(d => String(d.damage)))
    expect(s.front(), 'the slime is back once the kill is corrected away').toBe('Slime')
    s.done()
  })

  it('with reduced motion shows the result at once and pops nothing', () => {
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
    const s = setup(after(1))
    expect(s.pop()).toBeNull()
    expect(s.rows()).toEqual([damage(1, 0)])
    expect(s.front()).toBe('Skeleton')
    s.done()
  })

  it('plays Burn on the enemy when a dart burns it, and Chill when one chills it', () => {
    vi.useFakeTimers()
    const throwWith = (artifact: 'tinderbox' | 'frostbiteDagger', hit: Hit) => {
      const r = resolveVisit({
        seat: 0,
        visit: [hit],
        heroes: [hero(0, { artifacts: [artifact] }), hero(1)],
        enemies: [{ ...slime, hp: 400, maxHp: 400 }, skeleton],
        items: [],
        gold: 0,
        content: DEFAULT_CONTENT,
      })
      return game({
        trace: r.trace,
        currentVisitDarts: [dart('X', hit.number, hit.ring === 'treble' ? 3 : 2, hit.score)],
        battle: { ...game().battle!, enemies: r.enemies.map(view) },
      })
    }
    for (const [artifact, hit, kind] of [
      ['tinderbox', { number: 1, ring: 'treble', score: 3 }, 'burn'],
      ['frostbiteDagger', { number: 1, ring: 'double', score: 2 }, 'chill'],
    ] as const) {
      const s = setup(throwWith(artifact, hit))
      const kinds = new Set<string | null>()
      for (let i = 0; i < 80 && s.pop(); i++) {
        kinds.add(s.shot())
        s.tick(25)
      }
      expect(kinds.has(kind), `${kind} played`).toBe(true)
      s.done()
    }
  })

  it("plays the enemies' turn when the round goes up: each enemy acts, the hit lands on the hero, then it is over", () => {
    vi.useFakeTimers()
    const s = setup(game())
    const lastEnemyTurn = {
      actions: [
        {
          uid: 'e1',
          id: 'boneSlash',
          fx: 'boneSlash',
          name: 'Bone Slash',
          hits: [{ seat: 0, blocked: 0, damage: 8 }],
          block: 0,
          summoned: null,
          stunned: false,
        },
      ],
      burns: [],
      blockBefore: [0, 0],
    }
    s.set(game({ battle: { ...game().battle!, round: 3, lastEnemyTurn } }))
    const acting = () => s.target.querySelector('[data-acting]')?.getAttribute('data-acting') ?? null
    const seen = new Set<string | null>()
    let popped = false
    for (let i = 0; i < 60; i++) {
      seen.add(acting())
      popped ||= s.target.querySelector('[data-testid="turn-hit"]')?.textContent.includes('-8') ?? false
      s.tick(25)
    }
    expect(seen.has('lunge')).toBe(true)
    expect(popped).toBe(true)
    expect(acting(), 'nothing acts once the turn is over').toBeNull()
    expect(s.target.querySelector('[data-testid="turn-hit"]')).toBeNull()
    s.done()
  })

  it("ends every intent's enemy turn, a stance or a charge that hits nobody too", () => {
    vi.useFakeTimers()
    for (const id of INTENT_IDS) {
      const hits = attackFxOf(id).at === 'hero' || attackFxOf(id).at === 'floor' ? [{ seat: 0, blocked: 0, damage: 5 }] : []
      const lastEnemyTurn = {
        actions: [{ uid: 'e1', id, fx: id, name: id, hits, block: 0, summoned: null, stunned: false }],
        burns: [],
        blockBefore: [0, 0],
      }
      const s = setup(game())
      s.set(game({ battle: { ...game().battle!, round: 3, lastEnemyTurn } }))
      s.tick(400)
      expect(s.target.querySelector('[data-acting]'), `${id} acts`).not.toBeNull()
      s.tick(2500)
      expect(s.target.querySelector('[data-acting]'), `${id} is over`).toBeNull()
      expect(s.target.textContent, id).not.toContain('Tap to')
      s.done()
    }
  })

  it('ends a turn that would play longer than the cap at the cap', () => {
    vi.useFakeTimers()
    const actions = Array.from({ length: 40 }, () => ({
      uid: 'e1',
      id: 'wardenSlam',
      fx: 'wardenSlam',
      name: 'Warden Slam',
      hits: [{ seat: 0, blocked: 0, damage: 1 }],
      block: 0,
      summoned: null,
      stunned: false,
    }))
    const s = setup(game())
    s.set(game({ battle: { ...game().battle!, round: 3, lastEnemyTurn: { actions, burns: [], blockBefore: [0, 0] } } }))
    s.tick(TURN_CAP_MS - 200)
    expect(s.target.querySelector('[data-acting]')).not.toBeNull()
    s.tick(300)
    expect(s.target.querySelector('[data-acting]')).toBeNull()
    expect(s.target.textContent).not.toContain('Tap to')
    s.done()
  })

  it("skips the enemies' turn on a tap, and shows it as it ended with reduced motion", () => {
    vi.useFakeTimers()
    const lastEnemyTurn = {
      actions: [
        {
          uid: 'e1',
          id: 'wardenSlam',
          fx: 'wardenSlam',
          name: 'Warden Slam',
          hits: [{ seat: 0, blocked: 0, damage: 25 }],
          block: 0,
          summoned: null,
          stunned: false,
        },
      ],
      burns: [],
      blockBefore: [0, 0],
    }
    const s = setup(game())
    s.set(game({ battle: { ...game().battle!, round: 3, lastEnemyTurn } }))
    s.tick(400)
    document.body.click()
    s.tick(50)
    expect(s.target.querySelector('[data-acting]')).toBeNull()
    s.done()
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
    const r = setup(game())
    r.set(game({ battle: { ...game().battle!, round: 3, lastEnemyTurn } }))
    expect(r.target.querySelector('[data-acting]')).toBeNull()
    expect(r.target.querySelector('[data-testid="turn-hit"]')).toBeNull()
    r.done()
  })

  // Skipping changes the layout: on pointerdown it moved a phone's keypad before the click, so a tap on
  // Next hit another key or nothing
  it('lets a tap on Next land before it skips', () => {
    vi.useFakeTimers()
    const onNext = vi.fn()
    const s = setup(after(1), onNext)
    const nextButton = [...s.target.querySelectorAll('button')].find(b => b.textContent.includes('Next player'))
    expect(s.pop()).not.toBeNull()
    nextButton?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    flushSync()
    expect(s.pop(), 'nothing moves on pointerdown').not.toBeNull()
    nextButton?.click()
    flushSync()
    expect(onNext).toHaveBeenCalledOnce()
    expect(s.pop(), 'the click skips').toBeNull()
    s.done()
  })
})
