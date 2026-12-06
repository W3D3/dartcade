import { describe, expect, it } from 'vitest'
import { render } from 'svelte/server'
import BattleScreen from '$lib/components/dungeon/BattleScreen.svelte'
import HpBar from '$lib/components/dungeon/HpBar.svelte'
import EventScreen from '$lib/components/dungeon/EventScreen.svelte'
import RestScreen from '$lib/components/dungeon/RestScreen.svelte'
import RunEndScreen from '$lib/components/dungeon/RunEndScreen.svelte'
import TreasureScreen from '$lib/components/dungeon/TreasureScreen.svelte'
import { dungeonSlots } from '$lib/dartSlots'
import { choosesFor, enemyChips, enemyTurnLines, eventOutcomeLines, fresh, litPath, traceLines } from '$lib/dungeon/battle'

import { controls, dart, fight, game, names, resolved, send, skeleton, slime, view } from './dungeonFixtures'

describe('the battle log', () => {
  it('writes each dart with what fired, the damage and the kill, then the total', () => {
    const lines = traceLines(resolved.trace, 'Lena', [view(slime), view(skeleton)])
    expect(lines[0]).toBe('Lena throws S19. Whetstone Rune +10, Crystal Ball +15, Weak x2: 88 damage to Slime, killed.')
    expect(lines.some(l => l.includes('killed'))).toBe(true)
    expect(lines.at(-1)).toBe(`Visit: ${resolved.trace.total} damage.`)
    expect(lines.join(' ')).not.toMatch(/wasted|overkill/i)
  })
  it('says who the enemies hit and what block took', () => {
    const log = {
      actions: [
        {
          uid: 'e0',
          id: 'slimeSlam',
          fx: 'slimeSlam',
          name: 'Slime Slam',
          hits: [
            { seat: 0, blocked: 4, damage: 2 },
            { seat: 1, blocked: 0, damage: 6 },
          ],
          block: 0,
          summoned: null,
          stunned: false,
        },
      ],
      burns: [{ uid: 'e1', damage: 3 }],
      blockBefore: [4, 0],
    }
    expect(enemyTurnLines(log, names, [view(slime), view(skeleton)])).toEqual([
      'Slime uses Slime Slam: Lena takes 2 (4 blocked), Max takes 6.',
      'Skeleton burns for 3.',
    ])
  })
  it('says the block an enemy raised and the enemy it summoned', () => {
    const warden = { uid: 'e0', kind: 'dungeonWarden', name: 'Dungeon Warden' }
    const log = {
      actions: [
        { uid: 'e0', id: 'stoneSkin', fx: 'stoneSkin', name: 'Stone Skin', hits: [], block: 40, summoned: null, stunned: false },
        {
          uid: 'e0',
          id: 'summonSkeleton',
          fx: 'summonSkeleton',
          name: 'Summon Skeleton',
          hits: [],
          block: 0,
          summoned: 'e1',
          stunned: false,
        },
      ],
      burns: [],
      blockBefore: [0],
    }
    expect(enemyTurnLines(log, names, [warden, { uid: 'e1', kind: 'skeleton', name: 'Skeleton' }])).toEqual([
      'Dungeon Warden uses Stone Skin: 40 block.',
      'Dungeon Warden uses Summon Skeleton: a Skeleton steps in front.',
    ])
  })
  it("names an event's decision and what it placed", () => {
    expect(
      eventOutcomeLines({ id: 'forge', decision: 1, cleared: 3, items: [{ number: 5, item: 'stoneWall' }], artifacts: [] }, names),
    ).toEqual(['The party chose: Take the Stone Wall.', 'Stone Wall is now on 5.'])
  })
})

describe('the last event', () => {
  it('is news until the party clears another room', () => {
    const lastEvent = { id: 'shrine', decision: 0, cleared: 2, items: [], artifacts: [] }
    expect(fresh(lastEvent, { cleared: 2 })).toBe(lastEvent)
    expect(fresh(lastEvent, { cleared: 3 })).toBeNull()
  })
})

describe('board and slots', () => {
  it('lights the ring a dart hit: one wedge for a treble, both single beds for a single, nothing for a miss', () => {
    expect(litPath(20, 'treble')?.match(/Z/g)).toHaveLength(1)
    expect(litPath(20, 'single')?.match(/Z/g)).toHaveLength(2)
    expect(litPath(0, 'miss')).toBeNull()
  })
  it('shows the score until the visit resolved, then the damage', () => {
    const darts = [dart('S19', 19, 1, 19)]
    expect(dungeonSlots({ darts, damage: null })[0].points).toBe('19')
    expect(dungeonSlots({ darts, damage: [44] })[0].points).toBe('44 dmg')
    expect(dungeonSlots({ darts, damage: null })).toHaveLength(3)
  })
  it('lets the host or the seat’s controller choose, never the big screen', () => {
    expect(choosesFor(1, { mySeats: [1], host: false, viewOnly: false })).toBe(true)
    expect(choosesFor(1, { mySeats: [0], host: true, viewOnly: false })).toBe(true)
    expect(choosesFor(1, { mySeats: [0], host: false, viewOnly: false })).toBe(false)
    expect(choosesFor(1, { mySeats: [1], host: true, viewOnly: true })).toBe(false)
  })
})

describe('enemyChips', () => {
  it('shows the defences in short and the statuses only while they are on', () => {
    expect(
      enemyChips({ ...view(skeleton), weak: [{ ring: 'double' }], immune: [{ number: 7 }, { number: 3 }] }).map(c => [c.kind, c.value]),
    ).toEqual([
      ['weak', 'D'],
      ['immune', '7·3'],
    ])
    const hurt = enemyChips({ ...view(skeleton), weak: [], immune: [], resist: [{ ring: 'bull' }], chilled: true, burn: 10 })
    expect(hurt.map(c => [c.kind, c.value])).toEqual([
      ['resist', 'B'],
      ['chill', ''],
      ['burn', '10'],
    ])
    expect(hurt[2]?.entry.title).toBe('Burn')
    expect(hurt[2]?.entry.text).toContain('10 damage at the end of each round')
  })
})

describe('HP bars', () => {
  it('at 0 HP show only the empty track: no fill, no heal', () => {
    const out = render(HpBar, { props: { hp: 0, maxHp: 60, gain: 10 } }).body
    expect(out).toContain('role="meter"')
    expect(out).not.toContain('width:')
  })
  it('a dead enemy has no HP bar', () => {
    const meters = (enemies: (typeof slime)[]) =>
      render(BattleScreen, { props: { ...fight(game({ battle: { ...game().battle!, enemies: enemies.map(view) } })) } }).body.match(
        /aria-label="HP"/g,
      )?.length ?? 0
    expect(meters([slime, skeleton]) - meters([{ ...slime, hp: 0 }, skeleton])).toBe(1)
  })
})

describe('BattleScreen', () => {
  it("shows the Warden's moves in its bubble and its block on its plate", () => {
    const warden = { ...view(slime), kind: 'dungeonWarden', block: 30 }
    const bubble = (intent: (typeof warden)['intent']) =>
      render(BattleScreen, { props: { ...fight(game({ battle: { ...game().battle!, enemies: [{ ...warden, intent }] } })) } }).body
    const move = { pierce: false, then: null }
    expect(bubble({ ...move, kind: 'block', id: 'stoneSkin', fx: 'stoneSkin', name: 'Stone Skin', value: 40 })).toContain(
      'Stone Skin. It raises 40 Block that soaks your darts',
    )
    expect(bubble({ ...move, kind: 'summon', id: 'summonSkeleton', fx: 'summonSkeleton', name: 'Summon Skeleton', value: null })).toContain(
      'Summon Skeleton. It calls another enemy to the front of the line',
    )
    const windUp = bubble({
      ...move,
      kind: 'none',
      id: 'gatherPower',
      fx: 'gatherPower',
      name: 'Gather Power',
      value: null,
      then: { id: 'wardenSlam', name: 'Warden Slam', value: 20 },
    })
    expect(windUp).toContain('Gather Power. It does nothing this round and hits nobody. Next round: Warden Slam for 20.')
    expect(windUp).toContain('aria-label="Block 30"')
    expect(bubble({ ...move, kind: 'attack', id: 'boneJab', fx: 'boneJab', name: 'Bone Jab', value: 13 })).toContain(
      'Bone Jab. When the heroes have thrown, it hits every living hero for 13',
    )
  })

  it('shows whose visit it is, the enemies with intent, status and defences', () => {
    const out = render(BattleScreen, {
      props: { ...fight(game({ battle: { ...game().battle!, enemies: [{ ...view(slime), burn: 4, chilled: true }, view(skeleton)] } })) },
    }).body
    expect(out).toContain('Lena throws')
    expect(out).toContain('Round 2')
    expect(out).toContain('Slime Slam. When the heroes have thrown, it hits every living hero for 6')
    expect(out).toContain('Burn. 4 damage at the end of each round')
    expect(out).toContain('Chill. Its next attack does 50% less damage')
    expect(out).toContain('Weak. Doubles: darts there deal x2 damage.')
    expect(out).toContain('Immune. 7: darts there deal no damage at all.')
    expect(out).toContain('Pin Cushion. Each dart on the same segment')
    expect(out).not.toMatch(/wasted|overkill/i)
  })
  it('lights each thrown dart and shows each landed dart’s damage in its slot', () => {
    const darts = [dart('S19', 19, 1, 19), dart('D20', 20, 2, 40), dart('Miss', 0, 0, 0)]
    const out = render(BattleScreen, {
      props: { ...fight(game({ visitLocked: true, trace: resolved.trace, currentVisitDarts: darts })) },
    }).body
    expect(out.match(/data-testid="lit-segment"/g)).toHaveLength(2)
    expect(out).toContain(`${resolved.trace.darts[0].damage} dmg`)
    // The darts play in the browser; the plain trace is there from the start
    expect(out).toContain(`Visit: ${resolved.trace.total} damage.`)
    expect(out).not.toMatch(/wasted|overkill/i)
  })
  it('marks the first enemy still standing as the front one', () => {
    const after = { ...game().battle!, target: 'e1', enemies: [{ ...view(slime), hp: 0 }, view(skeleton)] }
    const out = render(BattleScreen, { props: { ...fight(game({ battle: after })) } }).body
    expect(out.match(/data-front="true"[^>]*>[\s\S]*?<span class="truncate[^"]*">([^<]+)</)?.[1]).toBe('Skeleton')
  })
  it('marks the boss and shows the last enemy turn', () => {
    const lastEnemyTurn = {
      actions: [
        {
          uid: 'e0',
          id: 'slimeSlam',
          fx: 'slimeSlam',
          name: 'Slime Slam',
          hits: [{ seat: 1, blocked: 0, damage: 9 }],
          block: 0,
          summoned: null,
          stunned: false,
        },
      ],
      burns: [],
      blockBefore: [0, 0],
    }
    const out = render(BattleScreen, { props: { ...fight(game({ battle: { ...game().battle!, room: 'boss', lastEnemyTurn } })) } }).body
    expect(out).toContain('Boss')
    expect(out).toContain('Slime uses Slime Slam: Max takes 9.')
  })
  it('opens the boss fight behind its entrance until the first dart', () => {
    const boss = { ...game().battle!, room: 'boss' as const, round: 1, enemies: [{ ...view(slime), kind: 'dungeonWarden' }] }
    const intro = render(BattleScreen, { props: { ...fight(game({ battle: boss, trace: null })) } }).body
    expect(intro).toContain('data-testid="dungeon-boss"')
    expect(intro).toContain('Opens with Slime Slam')
    expect(intro).not.toContain('lit-segment')
    const thrown = render(BattleScreen, {
      props: { ...fight(game({ battle: boss, trace: null, currentVisitDarts: [dart('S19', 19, 1, 19)] })) },
    }).body
    expect(thrown).not.toContain('data-testid="dungeon-boss"')
  })
  it('hides Undo and Next on the big screen', () => {
    const out = render(BattleScreen, { props: { ...fight(game()), viewOnly: true } }).body
    expect(out).not.toContain('Next player')
  })
})

describe('room screens', () => {
  const offers = [['pinCushion', 'twinBuckler'], ['pinCushion']]
  it('treasure: my seat can take a card, another seat only shows its choice', () => {
    const out = render(TreasureScreen, {
      props: { game: game({ phase: 'treasure', battle: null, offers }), names, mySeats: [0], host: false, viewOnly: false, send },
    }).body
    expect(out).toContain('Choosing now: tap one')
    expect(out).toContain('Choosing now<')
    expect(out.match(/<button type="button" data-testid="offer"/g)).toHaveLength(2)
    expect(out.match(/data-testid="offer"/g)).toHaveLength(3)
    expect(out).toContain('Pin Cushion')
  })
  it('rest: the hero up heals by the visit so far, capped at max HP', () => {
    const out = render(RestScreen, {
      props: {
        game: game({ phase: 'rest', battle: null, currentVisitDarts: [dart('T20', 20, 3, 60)], lastHeal: { seat: 1, amount: 7 } }),
        names,
        ...controls,
      },
    }).body
    expect(out).toContain('Lena throws · Heal')
    expect(out).toContain('+10')
    expect(out).toContain('Healed +7 HP')
  })
  it('event: the text, the decisions with their voters, and a vote for my seat that has not voted', () => {
    const g = game({ phase: 'event', battle: null, event: { id: 'shrine', votes: [null, 2] } })
    const out = render(EventScreen, { props: { game: g, names, mySeats: [0], host: false, viewOnly: false, send } }).body
    expect(out).toContain('A cracked shrine hums')
    expect(out).toContain('1 of 2 voted')
    expect(out).toContain('Lena votes')
    expect(out.match(/<button[^>]*disabled/g)).toBeNull()
    const watching = render(EventScreen, { props: { game: g, names, mySeats: [], host: false, viewOnly: false, send } }).body
    expect(watching).toContain('waiting for the party')
    expect(watching.match(/<button[^>]*disabled/g)).toHaveLength(3)
  })
  const ended = (outcome: 'victory' | 'defeat', xp: number) => ({
    outcome,
    difficulty: 'medium' as const,
    floors: 5,
    cleared: 5,
    gold: 0,
    earned: { items: 0, artifacts: 0 },
    path: [],
    heroes: [],
    best: null,
    xp,
  })
  it('victory shows the XP each hero gets and the deciding visit, and waits for Finish', () => {
    const won = game({ phase: 'ended', outcome: 'victory', winner: 0, battle: null, trace: resolved.trace, summary: ended('victory', 655) })
    const finish = { ...controls, next: { label: 'Finish', prominent: true, enabled: true } }
    const out = render(RunEndScreen, { props: { game: won, names, ...finish } }).body
    expect(out).toContain('Victory')
    expect(out).toContain('655 XP')
    expect(out).toContain('run worth, each hero')
    expect(out).toContain('the next two half')
    expect(out).toContain('Finish')
    expect(out).toContain('Lena throws S19')
    expect(render(RunEndScreen, { props: { game: won, names, ...finish, viewOnly: true } }).body).not.toContain('Finish')
  })
  it('defeat says the party fell and what XP it keeps', () => {
    const out = render(RunEndScreen, {
      props: { game: game({ phase: 'ended', outcome: 'defeat', battle: null, summary: ended('defeat', 240) }), names, ...controls },
    }).body
    expect(out).toContain('Defeated')
    expect(out).toContain('The party fell on floor')
    expect(out).toContain('This run is worth 240 XP to each hero.')
    expect(out).toContain('the next two half')
    const unpaid = render(RunEndScreen, {
      props: { game: game({ phase: 'ended', outcome: 'defeat', battle: null, summary: ended('defeat', 0) }), names, ...controls },
    }).body
    expect(unpaid).not.toContain('This run is worth')
  })
})
