<script lang="ts">
  // A fight, an elite or the boss (Dungeon-Pixel-Battle, -Boss, and the Pop artboards for the darts).
  // Left: the battle stage (party against enemies); while a visit is thrown, each dart pops over the
  // enemies as it lands and This visit stacks its rows, with the plain trace under Details for screen
  // readers; between visits, the log of the last visit and the enemy turn. The thrower's artifacts
  // bounce as they fire. Right: the board with each dart's segment lit and the segment items, the darts
  // (tap one to correct it), Undo and Next; input never waits for the animation. Phones stack it all
  // with a small board. The boss fight opens behind its entrance screen until Fight or a dart.
  import type { DungeonGame } from '$lib/api/game-ws'
  import type { MatchControls } from '$lib/components/match/types'
  import { enemyTurnLines, eventOutcomeLines, fresh, itemShades, litPath, stagedBattle, traceLines } from '$lib/dungeon/battle'
  import type { FxCue } from '$lib/dungeon/fx/effects'
  import { termEntry } from '$lib/dungeon/glossary'
  import { tipGate } from '$lib/dungeon/tipGate.svelte'
  import { TurnPlayer } from '$lib/dungeon/turnPlayer.svelte'
  import { PopPlayer } from '$lib/dungeon/popPlayer.svelte'
  import { untrack } from 'svelte'
  import { knownArtifact } from '$lib/dungeon/artifactInfo.svelte'
  import { hitOf } from '$shared/dungeon/hit'
  import { DUNGEON_RULES } from '$shared/dungeon/rules'
  import { CircleDollarSign } from '@lucide/svelte'
  import ArtifactIcon from './ArtifactIcon.svelte'
  import Tip from './Tip.svelte'
  import BattleStage from './BattleStage.svelte'
  import BossIntro from './BossIntro.svelte'
  import DartPop from './DartPop.svelte'
  import DefenceLegend from './DefenceLegend.svelte'
  import DefenceOverlay from './DefenceOverlay.svelte'
  import { fireArtifact } from '$lib/dungeon/art/trigger'
  import VisitPanel from './VisitPanel.svelte'
  import TurnOrder from './TurnOrder.svelte'
  import VisitRows from './VisitRows.svelte'

  const SETTLE_MS = 900

  let {
    game,
    battle,
    names,
    onsettled = null,
    ...controls
  }: MatchControls & {
    game: DungeonGame
    battle: NonNullable<DungeonGame['battle']>
    names: string[]
    /** The fight is already over (the boss fell): called once its last darts and effects have played out. */
    onsettled?: (() => void) | null
  } = $props()

  const boss = $derived(battle.room === 'boss')
  const compact = $derived(controls.layout === 'phone' || controls.layout === 'portrait')
  const thrower = $derived(names[game.currentPlayer] ?? '')
  const hero = $derived(game.heroes[game.currentPlayer])
  const darts = $derived(game.currentVisitDarts)
  // The trace is the open visit's from its first dart on; until then it is the visit before
  const open = $derived(darts.length > 0 && game.trace?.seat === game.currentPlayer ? game.trace : null)
  const lit = $derived(darts.map(d => hitOf(d.segment)).flatMap(h => litPath(h.number, h.ring) ?? []))
  const log = $derived(game.trace ? traceLines(game.trace, names[game.trace.seat] ?? '', battle.enemies, game.itemNames) : [])
  const enemyLog = $derived(battle.lastEnemyTurn ? enemyTurnLines(battle.lastEnemyTurn, names, battle.enemies) : [])
  const event = $derived(fresh(game.lastEvent, game))
  const shaded = $derived(itemShades(game.items, game.itemNames))

  // The boss's entrance stays up until Fight or a dart, once per boss fight
  let fought = $state<number | null>(null)
  const intro = $derived(boss && battle.round === 1 && game.trace === null && darts.length === 0 && fought !== game.cleared)

  // Each dart plays as it lands; a visit is one hero's in one round of this fight
  const player = new PopPlayer(() => (open ? { trace: open, key: `${game.cleared}:${battle.round}:${open.seat}` } : null))
  const pop = $derived(player.pop)
  // The enemies as the darts played so far have them: a Clockmaster's clock, its marks and its stun move dart by dart
  const staged = $derived(stagedBattle(battle, pop))
  // The next dart hits the engine's front enemy, with the defences it has after the darts already played
  const aim = $derived(staged.enemies.find(e => e.uid === battle.target) ?? null)
  const running = $derived(player.running)
  const skip = () => {
    player.skip()
    turn.skip()
  }
  // The front enemy as the darts played so far have it: a kill moves the bracket on once it lands
  const front = $derived(battle.enemies.find(e => (pop?.hp[e.uid] ?? e.hp) > 0) ?? null)
  const behind = $derived(battle.enemies.filter(e => e.hp > 0 && e.uid !== front?.uid))
  const playing = $derived(pop?.active ?? null)
  const firing = $derived(pop?.now?.chip?.id ?? null)
  // An artifact's chip is its trigger: every picture of it on screen plays its art's animation (after the plates re-keyed above)
  const triggerBeat = $derived(pop?.now?.chip?.source === 'artifact' ? pop.now.id : null)
  $effect(() => {
    const id = untrack(() => firing)
    if (triggerBeat !== null && id) fireArtifact(id)
  })

  // The pixel effects for the stage, newest last: each dart's from the pop, each action's from the enemies' turn
  let cues = $state<FxCue[]>([])
  const fire = (c: FxCue) => (cues = [...cues.slice(-11), c])
  $effect(() => {
    const c = player.cue
    if (c) untrack(() => fire(c))
  })
  // The enemies' turn plays when the round goes up: each enemy acts, then Burn ticks
  const turn = new TurnPlayer(() => ({ round: battle.round, log: battle.lastEnemyTurn, heroes: game.heroes }), fire)
  // A finished fight lingers on its last beat long enough for the death effect, then lets go
  $effect(() => {
    if (!onsettled || running || turn.running) return
    const done = onsettled
    const t = setTimeout(done, SETTLE_MS)
    return () => clearTimeout(t)
  })
  // No tooltip opens over a dart's pop or the enemies' turn
  $effect(() => {
    tipGate.paused = running || turn.running
    return () => (tipGate.paused = false)
  })
</script>

<!-- On click, not pointerdown: skipping moves the layout, and a tap on Next must land first -->
<svelte:window onclick={skip} onkeydown={(e: KeyboardEvent) => e.key === 'Escape' && skip()} />

{#snippet overlay()}
  <!-- Each number holding segment items is shaded, under the defence marks and the lit segments -->
  {#each shaded as s (s.number)}
    <path d={s.d} fill="var(--color-dg-rune)" fill-opacity="0.28" data-testid="item-segment" data-number={s.number}
      ><title>{s.label}</title></path
    >
  {/each}
  {#if aim}<DefenceOverlay defences={aim} />{/if}
  {#each lit as d, i (i)}
    <path {d} fill="var(--color-dg-gold)" fill-opacity="0.6" stroke="var(--color-dg-gold)" stroke-width="0.01" data-testid="lit-segment" />
  {/each}
{/snippet}

{#snippet artifactIcons()}
  {#each hero.artifacts.filter(knownArtifact) as a (a)}
    {#key firing === a ? pop?.now?.id : null}
      <span class="inline-flex {firing === a ? 'artifact-fire' : ''}" data-firing={firing === a || undefined}
        ><ArtifactIcon id={a} owner={thrower} scale={compact ? 2 : 3} /></span
      >
    {/key}
  {/each}
{/snippet}

<main
  class="dg-theme flex min-h-0 grow flex-col gap-3 overflow-y-auto bg-dg-bg p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-dg-text portrait:gap-1.5 portrait:overflow-hidden portrait:p-2 portrait:pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:px-5 lg:py-3.5 portrait:lg:px-5 portrait:lg:py-3"
  data-testid="dungeon-battle"
>
  {#if intro && front}
    <BossIntro {game} boss={front} {names} onfight={controls.viewOnly ? null : () => (fought = game.cleared)} />
  {:else}
    <!-- From lg up the screen is the viewport's height: the board takes what its column has left and the
         stage's column scrolls inside itself, so nothing scrolls the screen on a wide monitor -->
    <div
      class="flex min-w-0 flex-col gap-3 portrait:min-h-0 portrait:flex-1 portrait:gap-1.5 lg:min-h-0 lg:flex-1 lg:landscape:grid lg:landscape:grid-cols-[minmax(0,860fr)_minmax(0,520fr)] lg:landscape:grid-rows-[minmax(0,1fr)] lg:landscape:gap-5"
    >
      <!-- phones: the artifacts and the log go under the board (contents lets them reorder) -->
      <div class="flex min-w-0 flex-col gap-3 max-lg:contents portrait:contents lg:landscape:min-h-0 lg:landscape:overflow-y-auto">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 portrait:flex-nowrap portrait:gap-x-2">
          {#if boss}<Tip entry={termEntry('boss')} class="rounded-md bg-dg-hp px-2 font-display text-sm font-bold text-dg-text uppercase"
              >Boss</Tip
            >{/if}
          <!-- One span per wording, spaces inside: the Tip is a flex box, which drops a child's edge spaces -->
          <Tip entry={termEntry('floor', { value: game.floor, floors: game.floors })} class="text-dg-muted portrait:text-sm"
            ><span class="portrait:hidden">Floor {game.floor} of {game.floors}</span><span class="hidden portrait:inline"
              >Floor {game.floor}/{game.floors}</span
            ></Tip
          >
          <Tip
            entry={termEntry('round')}
            class="h-[34px] rounded-xl border-2 border-dg-gold bg-dg-bg px-2.5 font-display text-lg font-bold tracking-wide text-dg-gold uppercase portrait:h-7 portrait:px-2 portrait:text-sm"
          >
            Round {battle.round}
          </Tip>
          {#if compact}<span class="ml-auto"><TurnOrder {game} {names} hint={false} small /></span>{/if}
          <Tip entry={termEntry('gold')} class="{compact ? '' : 'ml-auto'} gap-1.5 text-lg text-dg-gold"
            ><CircleDollarSign class="size-5" aria-hidden="true" />{game.gold}</Tip
          >
        </div>

        {#if !compact}<TurnOrder {game} {names} />{/if}

        <BattleStage
          {game}
          battle={staged}
          {names}
          hp={pop?.hp ?? null}
          losing={pop?.losing ?? null}
          front={front?.uid ?? null}
          popAt={pop?.now?.target ?? null}
          soaking={pop?.soaking ?? null}
          {cues}
          turn={turn.view}
          {compact}
        >
          {#if open && running}
            <DartPop now={pop?.now ?? null} dart={playing !== null ? open.darts[playing] : null} {compact} items={game.itemNames} />
          {/if}
        </BattleStage>

        {#if pop && open}
          <VisitRows {pop} trace={open} {thrower} over={game.visitLocked} {compact} items={game.itemNames} />
          <details class="rounded-xl border border-dg-line bg-[#0e0a14] px-4 py-2 text-dg-text max-lg:order-last portrait:sr-only">
            <summary class="cursor-pointer text-sm text-dg-muted">Details</summary>
            <ol class="mt-1 flex flex-col gap-1 p-0" data-testid="trace">
              {#each log as line, i (i)}<li>&gt; {line}</li>{/each}
            </ol>
          </details>
        {:else}
          <section
            class="flex flex-col gap-1 rounded-xl border border-[#6f6285] bg-[#0e0a14] px-4 py-2.5 max-lg:order-last portrait:sr-only"
            aria-label="Battle log"
            role="status"
          >
            {#if log.length}
              <h3 class="sr-only">Last visit</h3>
              <ol class="flex flex-col gap-1 p-0" data-testid="trace">
                {#each log as line, i (i)}<li>&gt; {line}</li>{/each}
              </ol>
            {/if}
            {#if enemyLog.length}
              <h3 class="sr-only">Enemy turn</h3>
              <ol class="flex flex-col gap-1 p-0 text-dg-muted" data-testid="enemy-turn">
                {#each enemyLog as line, i (i)}<li>&gt; {line}</li>{/each}
              </ol>
            {/if}
            {#if event}
              <h3 class="sr-only">Event</h3>
              <ol class="flex flex-col gap-1 p-0 text-dg-muted" data-testid="event-outcome">
                {#each eventOutcomeLines(event, names, game.itemNames) as line, i (i)}<li>&gt; {line}</li>{/each}
              </ol>
            {/if}
            <p class="text-dg-muted">&gt; Darts always hit the front enemy. When it dies, the next one steps up.</p>
          </section>
        {/if}
        {#if hero.artifacts.length}
          <div
            class="flex flex-wrap items-center gap-x-3.5 gap-y-1 rounded-xl border border-dg-line bg-dg-panel px-3 py-2 max-lg:order-last portrait:hidden"
          >
            <span class="font-display text-lg font-bold tracking-wide uppercase">{thrower}</span>
            <span class="text-dg-muted portrait:hidden">Artifacts</span>
            <span class="flex flex-wrap gap-2 sm:ml-auto">{@render artifactIcons()}</span>
          </div>
        {/if}
      </div>

      <section class="flex min-w-0 flex-col gap-2.5 portrait:min-h-0 portrait:flex-1 portrait:gap-1 lg:min-h-0" aria-label="Visit">
        <div class="flex flex-wrap items-baseline justify-between gap-x-2.5">
          <Tip
            entry={termEntry('visit', { left: Math.max(0, DUNGEON_RULES.dartsPerVisit - darts.length) })}
            class="font-display text-xl font-bold tracking-wide text-dg-gold uppercase"
          >
            {front ? `${thrower} throws · ${DUNGEON_RULES.dartsPerVisit} darts` : 'No target left'}
          </Tip>
          {#if hero.artifacts.length}<span class="hidden items-center gap-1 portrait:flex">{@render artifactIcons()}</span>{/if}
          <span class="text-sm text-dg-muted portrait:hidden">
            {running || turn.running
              ? compact
                ? 'Tap to skip'
                : 'Tap to speed up'
              : behind.length
                ? `Then the ${behind[0]?.name ?? ''}`
                : ''}
          </span>
        </div>
        <VisitPanel
          {...controls}
          {darts}
          damage={open ? open.darts.map(d => d.damage) : null}
          {overlay}
          smallBoard={controls.layout === 'phone'}
          fit={compact}
        >
          {#if aim}<DefenceLegend enemy={aim} />{/if}
        </VisitPanel>
      </section>
    </div>
  {/if}
</main>

<style>
  /* An artifact that just fired hops (Dungeon-Pixel-Pop) */
  .artifact-fire {
    animation: artifact-fire 0.5s ease-out;
  }
  @keyframes artifact-fire {
    30% {
      transform: translateY(-16px) rotate(-8deg);
      filter: drop-shadow(0 0 10px var(--color-dg-gold));
    }
    60% {
      transform: translateY(0) rotate(6deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .artifact-fire {
      animation: none;
    }
  }
</style>
