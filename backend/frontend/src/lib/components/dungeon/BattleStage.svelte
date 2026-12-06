<script lang="ts" module>
  import { Crosshair, Plus, Shield, Sparkles, Swords } from '@lucide/svelte'
  import type { ClassId } from '$shared/dungeon/content/classes'

  // The class icon on a hero's plate (Dungeon-Pixel-Battle: line icons, not sprites)
  const CLASS_ICON = { archer: Crosshair, brawler: Swords, healer: Plus, mage: Sparkles, guardian: Shield } as const satisfies Record<
    ClassId,
    unknown
  >
</script>

<script lang="ts">
  // The battle scene (Dungeon-Pixel-Battle, -Battle-Phone): the party on the left in seat order, the
  // enemies on the right, all on one floor. Each hero has a plate (name, class icon, block bar, HP bar)
  // and the thrower a bobbing arrow; each enemy its intent bubble over its head and a plate (name, HP,
  // icon chips for its defences and statuses), the front enemy gold brackets and a gold plate. While
  // a visit's darts play (Dungeon-Pixel-Pop), `hp` is each enemy's HP as far as they landed, each new
  // `cue` fires a pixel effect on a hero or an enemy, and `children` is the dart's number popping over
  // the enemies. `compact` is the phone's: small sprites, the hero plates as a name and bars under each,
  // the enemy plates as cards under the scene; there the scene stays pinned to the top of the screen
  // while it scrolls to the keypad, on a phone tall enough to keep the keypad's controls in reach too.
  import { ArrowDown } from '@lucide/svelte'
  import type { Snippet } from 'svelte'
  import type { DungeonGame } from '$lib/api/game-ws'
  import { enemyChips } from '$lib/dungeon/battle'
  import { intentEntry, termEntry } from '$lib/dungeon/glossary'
  import { isClassId } from '$shared/dungeon/content/classes'
  import { isEnemyId } from '$shared/dungeon/content/enemies'
  import { FX, type FxCue, type FxShot } from '$lib/dungeon/fx/effects'
  import type { FxClock } from '$lib/dungeon/fx/clock'
  import { FX_SCALE, spriteActor, type SpriteActor } from '$lib/dungeon/fx/spriteActor'
  import type { TurnView } from '$lib/dungeon/enemyTurn'
  import { untrack } from 'svelte'
  import { ALL_SPRITES, isSpriteId } from '$lib/dungeon/sprites'
  import FxLayer from './FxLayer.svelte'
  import ForestBackdrop from './ForestBackdrop.svelte'
  import HeroLoadout from './HeroLoadout.svelte'
  import HpBar from './HpBar.svelte'
  import IntentBadge from './IntentBadge.svelte'
  import PixelSprite from './PixelSprite.svelte'
  import StatusChip from './StatusChip.svelte'
  import Tip from './Tip.svelte'

  let {
    game,
    battle,
    names,
    hp = null,
    soaking = null,
    front,
    popAt = null,
    cues = [],
    turn = null,
    clock,
    compact = false,
    children,
  }: {
    game: DungeonGame
    battle: NonNullable<DungeonGame['battle']>
    names: string[]
    /** Each enemy's HP as the darts played so far have it; null shows the battle's. */
    hp?: Record<string, number> | null
    /** Block the darts still to play soak, by enemy (lib/dungeon/pop.ts); null: none. */
    soaking?: Record<string, number> | null
    /** The enemy marked as the front one: the first one still standing as the darts played so far have it. */
    front: string | null
    /** The enemy `children` (the dart's number popping) is drawn over, by id; the dead keep their slot and get nothing. */
    popAt?: string | null
    /** The pixel effects to play, newest last (each plays once). */
    cues?: readonly FxCue[]
    /** The enemies' turn as it plays (lib/dungeon/enemyTurn.ts): the heroes' bars, the enemy acting, the hits. */
    turn?: TurnView | null
    /** The animation lab's time source for the effect layer; the game has none. */
    clock?: FxClock
    compact?: boolean
    children?: Snippet
  } = $props()

  let root: HTMLElement | undefined = $state()
  const spots: Record<string, HTMLElement | undefined> = {}
  let shots = $state<FxShot[]>([])
  let placed = 0
  $effect(() => {
    const fresh = cues.filter(c => c.id > placed)
    if (!fresh.length || !root) return
    placed = Math.max(placed, ...fresh.map(c => c.id))
    const a = root.getBoundingClientRect()
    // the stage may be scaled (the animation lab's zoom): the effect layer's pixels are the stage's own
    const k = a.width / (root.offsetWidth || 1)
    const made = fresh.flatMap(c => {
      const at = shotAt(c, k)
      return at
        ? [
            {
              kind: c.kind,
              x: (at.x - a.left) / k,
              y: (at.y - a.top) / k,
              id: c.id,
              ...(at.actor ? { actor: at.actor } : {}),
              ...(c.opts ? { opts: c.opts } : {}),
            },
          ]
        : []
    })
    shots = [...untrack(() => shots).slice(-11), ...made]
  })

  // Where a cue plays: the sprite's middle, its feet (with the sprite for a body effect), or the middle of the party's floor
  function shotAt(cue: FxCue, k: number): { x: number; y: number; actor?: SpriteActor } | null {
    const spec = FX[cue.kind]
    if ('floor' in cue.at) {
      const party = root?.querySelector('[aria-label="Party"]')?.getBoundingClientRect()
      const floor = root ? root.getBoundingClientRect().top + (look.pad + look.room) * k : 0
      return party ? { x: party.left + party.width / 2, y: floor } : null
    }
    const el = spots['enemy' in cue.at ? `e:${cue.at.enemy}` : `h:${cue.at.hero}`]
    if (!el) return null
    const body = spec.feet ? bodyOf(cue, el, k) : null
    if (body) return { x: body.x, y: body.feet, ...(spec.body ? { actor: body.actor } : {}) }
    const b = el.getBoundingClientRect()
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
  }

  // A body effect's feet and the sprite it draws on, from the drawn sprite (its shadow rows below the feet)
  function bodyOf(cue: FxCue, el: HTMLElement, k: number) {
    const at = cue.at
    const id = 'enemy' in at ? battle.enemies.find(e => e.uid === at.enemy)?.sprite : 'hero' in at ? game.heroes[at.hero]?.classId : null
    const svg = el.querySelector('svg')
    if (!id || !svg || !isSpriteId(id)) return null
    const sprite = ALL_SPRITES[id]
    const r = svg.getBoundingClientRect()
    const px = r.width / sprite.w
    return { x: r.left + r.width / 2, feet: r.top + sprite.h * px, actor: spriteActor(id, sprite, px / k / FX_SCALE, 'enemy' in at) }
  }

  const hpOf = (uid: string, now: number) => hp?.[uid] ?? now
  // How the enemy acting in the enemies' turn moves now
  const animOf = (uid: string) => (turn?.acting?.uid === uid ? turn.acting.anim : turn?.rising?.uid === uid ? 'spawn' : undefined)
  // An enemy summoned by an action of the enemies' turn still to land: not on the stage (nor its plate) yet
  const offStage = (uid: string) => turn?.hidden.includes(uid) ?? false
  // An enemy's block as far as the darts and the enemies' turn played (a Stone Skin still to land shows none yet)
  const blockOf = (e: { uid: string; block: number }) => (turn?.unblocked.includes(e.uid) ? 0 : e.block + (soaking?.[e.uid] ?? 0))
  // The sprites' room above the floor and their sizes: the phone's, the full scene
  // The compact stage's sprites shrink with the screen's height and, below, with the width each of
  // the party's and the enemies' columns has (--uh, --ue, --ub: pixels per sprite pixel)
  let innerHeight = $state(800)
  const look = $derived(
    !compact
      ? { pad: 32, room: 250, hero: 5, enemy: 7, boss: 4 }
      : { pad: 8, room: innerHeight < 700 ? 76 : innerHeight < 860 ? 104 : 132, hero: 2.5, enemy: 3.5, boss: 2 },
  )
  const columns = $derived(game.heroes.length + battle.enemies.length)
  const fitVars = $derived(
    `--n:${columns};--uh:min(${look.hero}px, calc((100cqw - 16px) / ${columns} / 18));--ue:min(${look.enemy}px, calc((100cqw - 16px) / ${columns} / 18));--ub:min(${look.boss}px, calc((100cqw - 16px) / ${columns} / 34))`,
  )
  const enemyScale = (kind: string) => (kind === 'dungeonWarden' ? look.boss : look.enemy)
  const plateOf = (e: { uid: string; hp: number; maxHp: number }) => {
    const hp = hpOf(e.uid, e.hp)
    return hp < e.maxHp ? `${hp} / ${e.maxHp}` : String(hp)
  }
</script>

<!-- A hero's block, or an enemy's (Stone Skin): the bar is full while there is any, it all goes at once -->
{#snippet blockRow(block: number)}
  <span class="flex items-center gap-1.5" aria-label="Block {block}" data-testid="block">
    <span class="relative block h-1.5 flex-1 overflow-hidden rounded-[3px] bg-[#1a2433]">
      <span class="absolute inset-y-0 left-0 rounded-[3px] bg-dg-block" style:width={block ? '100%' : '0%'}></span>
    </span>
    <span class="inline-flex items-center gap-[3px] text-sm font-semibold {block ? 'text-dg-block' : 'text-[#6a5f7a]'}">
      <Shield class="size-3.5" aria-hidden="true" />{block}
    </span>
  </span>
{/snippet}

{#snippet enemyPlate(e: (typeof battle.enemies)[number], isFront: boolean)}
  <div
    class="flex min-w-0 flex-col rounded-xl bg-dg-panel {compact ? 'gap-1 px-1.5 py-1' : 'gap-1.5 px-2.5 py-2'} {isFront
      ? 'border-2 border-dg-gold'
      : 'border border-dg-line'} {hpOf(e.uid, e.hp) === 0 ? 'opacity-40' : ''} {offStage(e.uid) ? 'invisible' : ''}"
    data-testid="enemy"
    data-front={isFront || undefined}
  >
    <div
      class="flex items-baseline justify-between gap-2 font-display font-bold uppercase tracking-wide {compact
        ? 'text-sm/tight'
        : 'text-lg/tight'}"
    >
      <span class="truncate">{e.name}</span>
      <Tip entry={termEntry('hp', { hp: hpOf(e.uid, e.hp), max: e.maxHp })} class="shrink-0">{plateOf(e)}</Tip>
    </div>
    <!-- A dead enemy has no HP bar: its greyed sprite and plate say it -->
    {#if hpOf(e.uid, e.hp) > 0}<HpBar hp={hpOf(e.uid, e.hp)} maxHp={e.maxHp} tall={!compact} />{/if}
    {#if blockOf(e) > 0 && hpOf(e.uid, e.hp) > 0}
      <Tip entry={termEntry('enemyBlock', { value: blockOf(e) })} class="w-full">{@render blockRow(blockOf(e))}</Tip>
    {/if}
    <div class="flex flex-wrap items-center gap-[5px]">
      {#each enemyChips(e) as c (c.kind)}<StatusChip {...c} small={compact} />{/each}
    </div>
  </div>
{/snippet}

<svelte:window bind:innerHeight />

<section
  bind:this={root}
  aria-label="Battle: {game.heroes.map(h => names[h.seat]).join(', ')} against {battle.enemies.map(e => e.name).join(', ')}"
  class="relative shrink-0 overflow-hidden rounded-md border-2 border-dg-line bg-dg-bg bg-[radial-gradient(ellipse_at_50%_30%,#2d2438_0%,#1a1420_70%)] {compact
    ? 'z-20 px-2 pb-1.5 @container landscape:[@media(min-height:700px)]:sticky landscape:[@media(min-height:700px)]:top-0'
    : 'px-3 pb-4'}"
  style:padding-top="{look.pad}px"
  data-testid="battle-stage"
  data-shake={turn?.shake || undefined}
>
  <ForestBackdrop height={look.pad + look.room} />

  <!-- the floor: a dark seam under the feet and the ground fading below it -->
  <span
    aria-hidden="true"
    class="absolute inset-x-0 bottom-0 border-t-4 border-[#0e0a14] bg-linear-to-b from-[#241d2e] to-[#15111b]"
    style:top="{look.pad + look.room}px"
  ></span>

  <div class="relative flex items-start justify-between gap-1" style={compact ? fitVars : undefined}>
    <ul
      class="flex min-w-0 items-start p-0 {compact ? 'basis-0 gap-1' : 'gap-2 md:gap-3'}"
      style:flex-grow={compact ? game.heroes.length : undefined}
      aria-label="Party"
    >
      {#each game.heroes as hero (hero.seat)}
        {@const h = { ...hero, ...turn?.heroes[hero.seat] }}
        {@const hit = turn?.hits.find(x => x.seat === hero.seat)}
        {@const up = h.seat === game.currentPlayer && h.hp > 0}
        {@const Icon = h.classId && isClassId(h.classId) ? CLASS_ICON[h.classId] : null}
        <li class="flex min-w-0 flex-col items-center {compact ? 'flex-1' : ''} {h.hp === 0 ? 'opacity-50' : ''}" data-testid="hero">
          <div class="relative flex flex-col items-center justify-end" style:height="{look.room}px">
            {#if up}
              <span
                aria-hidden="true"
                class="pointer-events-none absolute top-1/2 left-1/2 size-[260px] -translate-1/2 bg-[radial-gradient(closest-side,rgba(242,193,78,0.22),transparent)]"
              ></span>
              <ArrowDown
                class="relative mb-2 animate-bob motion-reduce:animate-none text-dg-gold {compact ? 'size-5' : 'size-7'}"
                aria-label="Throwing"
              />
            {/if}
            <span
              bind:this={spots[`h:${h.seat}`]}
              class="relative {turn?.flinch.includes(h.seat) ? 'hero-flinch' : ''}"
              data-flinch={turn?.flinch.includes(h.seat) || undefined}
            >
              {#if hit}
                {#key hit.key}
                  <span
                    class="turn-hit pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 font-display font-bold whitespace-nowrap [text-shadow:0_2px_0_#0e0a14] {compact
                      ? 'text-xl'
                      : 'text-3xl'}"
                    data-testid="turn-hit"
                    ><span class="text-dg-hp">-{hit.damage}</span>{#if hit.blocked}<span class="ml-1 text-base text-dg-block"
                        >{hit.blocked} blocked</span
                      >{/if}</span
                  >
                {/key}
              {/if}
              {#if h.classId && isClassId(h.classId)}<PixelSprite
                  id={h.classId}
                  scale={compact ? 'fluid' : look.hero}
                  class={compact ? '[--u:var(--uh)]' : ''}
                  shadow
                />{/if}
            </span>
          </div>
          {#if compact}
            <HeroLoadout hero={h} name={names[h.seat]} class="mt-1 flex w-full max-w-[84px] flex-col gap-0.5 text-center">
              <span class="truncate font-display text-sm/tight font-bold uppercase {up ? 'text-dg-gold' : ''}">{names[h.seat]}</span>
              <HpBar hp={h.block} maxHp={Math.max(1, h.block)} colour="var(--color-dg-block)" class="h-1! bg-[#1a2433]!" />
              <HpBar hp={h.hp} maxHp={h.maxHp} />
              <span class="truncate text-xs/tight"
                >{h.hp}/{h.maxHp}{#if h.block}<span class="text-dg-block"> +{h.block}</span>{/if}</span
              >
            </HeroLoadout>
          {:else}
            <HeroLoadout
              hero={h}
              name={names[h.seat]}
              class="mt-3 flex w-[140px] max-w-full flex-col gap-[5px] px-2 py-1.5 [text-shadow:0_1px_0_#0e0a14,0_0_4px_#0e0a14]"
              data-testid="hero-plate"
            >
              <div class="flex items-baseline justify-between gap-1">
                <span class="truncate font-display text-base font-bold uppercase tracking-wide {up ? 'text-dg-gold' : ''}"
                  >{names[h.seat]}</span
                >
                {#if Icon && h.classId}<Icon class="size-4 shrink-0 text-dg-muted" aria-label={h.classId} />{/if}
              </div>
              {@render blockRow(h.block)}
              <HpBar hp={h.hp} maxHp={h.maxHp} tall />
              <span class="text-sm">{h.hp}/{h.maxHp}</span>
            </HeroLoadout>
          {/if}
        </li>
      {/each}
    </ul>

    <ul
      class="flex min-w-0 items-start justify-end p-0 {compact ? 'basis-0 gap-1' : 'gap-2 md:gap-3'}"
      style:flex-grow={compact ? battle.enemies.length : undefined}
      aria-label="Enemies"
    >
      {#each battle.enemies as e (e.uid)}
        {@const isFront = e.uid === front}
        {@const alive = hpOf(e.uid, e.hp) > 0}
        <li
          class="flex min-w-0 flex-col items-center {isFront && !compact ? 'w-[226px]' : compact ? 'flex-1' : 'w-[136px]'} {offStage(e.uid)
            ? 'invisible'
            : ''}"
        >
          <div class="relative flex flex-col items-center justify-end" style:height="{look.room}px">
            {#if alive}
              <Tip
                entry={e.stunned ? termEntry('stunned', { next: e.intent.name }) : intentEntry(e.intent)}
                class="mb-3 gap-1.5 rounded-md border-2 border-[#0e0a14] bg-dg-text py-1 pr-2.5 pl-2 whitespace-nowrap text-dg-bg {compact
                  ? 'text-base'
                  : 'text-xl'}"
              >
                <span class="inline-flex items-center gap-1.5" data-testid="intent">
                  {#if e.stunned}<Sparkles class="size-4 text-[#a8791c]" aria-hidden="true" /><span class="font-bold">Stunned</span>
                    <span class="sr-only">, skips {e.intent.name}</span>{:else}<IntentBadge intent={e.intent} />{/if}
                </span>
              </Tip>
            {/if}
            {#if isFront && !compact}
              <span
                aria-hidden="true"
                class="pointer-events-none absolute bottom-0 left-1/2 size-[260px] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(242,193,78,0.16),transparent)]"
              ></span>
            {/if}
            <span
              bind:this={spots[`e:${e.uid}`]}
              class="relative {compact ? 'p-1' : 'p-3'} {alive ? '' : 'opacity-40 grayscale'} {animOf(e.uid)
                ? `enemy-${animOf(e.uid)}`
                : ''}"
              data-acting={animOf(e.uid)}
            >
              {#if isFront && alive}
                {#each ['top-0 left-0 border-t-4 border-l-4', 'top-0 right-0 border-t-4 border-r-4', 'bottom-0 left-0 border-b-4 border-l-4', 'bottom-0 right-0 border-b-4 border-r-4'] as corner (corner)}
                  <span
                    aria-hidden="true"
                    class="absolute {compact
                      ? 'size-3'
                      : 'size-5'} animate-blink rounded-md motion-reduce:animate-none border-dg-gold {corner}"
                  ></span>
                {/each}
              {/if}
              {#if isEnemyId(e.sprite)}<PixelSprite
                  id={e.sprite}
                  scale={compact ? 'fluid' : enemyScale(e.sprite)}
                  class={compact ? (e.sprite === 'dungeonWarden' ? '[--u:var(--ub)]' : '[--u:var(--ue)]') : ''}
                  flip
                  shadow
                />{/if}
            </span>
            {#if popAt === e.uid}{@render children?.()}{/if}
          </div>
          {#if !compact}<div class="mt-3 w-full">{@render enemyPlate(e, isFront)}</div>{/if}
        </li>
      {/each}
    </ul>
  </div>
  <FxLayer {shots} {clock} />
</section>

{#if compact}
  <div
    class="grid gap-1.5 landscape:gap-2"
    style:grid-template-columns="repeat({battle.enemies.length}, minmax(0, 1fr))"
    aria-label="Enemies"
  >
    {#each battle.enemies as e (e.uid)}{@render enemyPlate(e, e.uid === front)}{/each}
  </div>
{/if}

<style>
  /* The enemies' turn: the acting enemy's move, the hit hero's flinch, the hit's number (gone after
     it), the stage shaking harder for heavier blows. Still with reduced motion (the player snaps). */
  .enemy-lunge {
    animation: enemy-lunge 0.5s ease-in-out;
  }
  .enemy-jump {
    animation: enemy-jump 0.55s ease-in;
  }
  .enemy-rear {
    animation: enemy-rear 0.5s ease-in-out;
  }
  .enemy-glow {
    animation: enemy-glow 0.8s ease-out;
  }
  .enemy-rise {
    animation: enemy-rise 0.8s ease-in-out;
  }
  .hero-flinch {
    animation: hero-flinch 0.35s ease-out;
  }
  .turn-hit {
    animation: turn-hit 0.9s ease-out both;
  }
  [data-shake='1'] {
    animation: shake 0.25s linear;
  }
  [data-shake='2'] {
    animation: shake 0.35s linear 2;
  }
  [data-shake='3'] {
    animation: shake-hard 0.3s linear 3;
  }
  @keyframes enemy-lunge {
    40% {
      transform: translateX(-36px);
    }
  }
  @keyframes enemy-jump {
    45% {
      transform: translateY(-40px);
    }
    70% {
      transform: translateY(4px) scaleY(0.9);
    }
  }
  @keyframes enemy-rear {
    35% {
      transform: translateX(14px) rotate(6deg);
    }
    60% {
      transform: translateX(-30px) rotate(-4deg);
    }
  }
  @keyframes enemy-glow {
    40% {
      filter: drop-shadow(0 0 10px var(--color-dg-gold));
    }
  }
  @keyframes enemy-rise {
    50% {
      transform: translateY(-14px);
      filter: drop-shadow(0 0 8px #c684ff);
    }
  }
  .enemy-spawn {
    animation: enemy-spawn 0.6s ease-out;
  }
  @keyframes enemy-spawn {
    from {
      transform: translateY(24px);
      opacity: 0;
    }
  }
  @keyframes hero-flinch {
    30% {
      transform: translateX(-8px);
      filter: brightness(2.2);
    }
    60% {
      transform: translateX(4px);
    }
  }
  @keyframes turn-hit {
    0% {
      opacity: 0;
      transform: translate(-50%, 6px) scale(0.6);
    }
    20% {
      opacity: 1;
      transform: translate(-50%, 0) scale(1.2);
    }
    70% {
      opacity: 1;
      transform: translate(-50%, -10px) scale(1);
    }
    100% {
      opacity: 0;
      transform: translate(-50%, -24px) scale(1);
    }
  }
  @keyframes shake {
    25% {
      transform: translate(-2px, 1px);
    }
    75% {
      transform: translate(2px, -1px);
    }
  }
  @keyframes shake-hard {
    25% {
      transform: translate(-6px, 3px);
    }
    75% {
      transform: translate(6px, -3px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .enemy-lunge,
    .enemy-jump,
    .enemy-rear,
    .enemy-glow,
    .enemy-rise,
    .enemy-spawn,
    .hero-flinch,
    [data-shake] {
      animation: none;
    }
  }
</style>
