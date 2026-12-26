<!--
  The Bob's 27 match screen (Bobs27-Solo, Bobs27-Party, Bobs27-Phone). One player: the thrower's card,
  the doubles strip and the score chart beside the board. Two: a panel either side of the board.
  Three or more: the round strip and a row per player beside the board. Portrait: the rows on top.
  Phones: the round bar, the thrower's card, the others' rows, the board, the visit, slots and controls.
-->
<script lang="ts">
  import type { MatchControls } from '$lib/components/match/types'
  import type { Who } from '$lib/face'
  import type { Segment } from '$lib/api'
  import type { Bobs27Game } from '$lib/api/game-ws'
  import { currentUser } from '$lib/auth'
  import ControlBar from '$lib/components/ControlBar.svelte'
  import TurnStatusBar from '$lib/components/TurnStatusBar.svelte'
  import BoardOrKeypad from '$lib/components/match/BoardOrKeypad.svelte'
  import MatchFrame from '$lib/components/match/MatchFrame.svelte'
  import DartSlots from '$lib/components/DartSlots.svelte'
  import Bobs27Card from './Bobs27Card.svelte'
  import Bobs27Doubles from './Bobs27Doubles.svelte'
  import Bobs27PhoneCard from './Bobs27PhoneCard.svelte'
  import Bobs27RoundStrip from './Bobs27RoundStrip.svelte'
  import Bobs27ScoreChart, { type ScoreLine } from './Bobs27ScoreChart.svelte'
  import Bobs27SoloCard from './Bobs27SoloCard.svelte'
  import Bobs27Target from './Bobs27Target.svelte'
  import Bobs27VisitTotal from './Bobs27VisitTotal.svelte'
  import { bobs27Slots } from '$lib/dartSlots'
  import { loadBestGame, type BestGame } from '$lib/bobs27/best'
  import { scoresAfter, targetLabel, targetOf } from '$lib/bobs27/view'

  let {
    game,
    who,
    darts,
    layout,
    canThrow,
    locked,
    canUndo,
    next,
    onUndo,
    onNext,
    onBoardClick,
    onCorrect,
    onDartMove,
    keypad = false,
    onDart = () => {},
    viewOnly = false,
    turn = null,
  }: {
    game: Bobs27Game
    /** Per seat: its name, bot and picture. */
    who: Who[]
    /** The open visit's darts, drawn where they landed. */
    darts: { segment: Segment; score: number; coords?: { x: number; y: number } }[]
  } & MatchControls = $props()

  const cp = $derived(game.currentPlayer)
  const playing = $derived(game.phase === 'game')
  const target = $derived(targetOf(game))
  const slots = $derived(bobs27Slots({ darts, target }))
  let openDart = $state<number | null>(null)
  const cardProps = (i: number) => ({ game, seat: i, who: who[i], active: i === cp && playing, upNext: i === game.nextPlayer && i !== cp })

  // A game of one: the viewer's own best, when it's their game
  let best = $state<BestGame | null>(null)
  const mine = $derived(game.seats.length === 1 && !viewOnly && $currentUser !== null && $currentUser.id === who[0]?.face?.userId)
  $effect(() => {
    if (mine) void loadBestGame().then(b => (best = b))
  })
  const soloLines = $derived<ScoreLine[]>([
    {
      key: 'now',
      label: 'This game',
      scores: [...scoresAfter(game.seats[0].visits), ...(playing ? [game.seats[0].score] : [])],
      tone: 'lead',
    },
    ...(best && best.scores.length > 0 ? [{ key: 'best', label: 'Best game', scores: best.scores, tone: 'best' as const }] : []),
  ])
</script>

{#snippet board(cls = 'min-h-[160px] min-w-0')}
  <BoardOrKeypad
    {keypad}
    {darts}
    {canThrow}
    {locked}
    {canUndo}
    {next}
    {onUndo}
    {onNext}
    {onBoardClick}
    {onDart}
    {onCorrect}
    {onDartMove}
    board={{ target, dim: true, checkoutTargets: playing ? [targetLabel(target)] : [] }}
    bind:openDart
    class={cls}
    keypadClass="min-w-0"
  />
{/snippet}

{#snippet controls(compact: boolean)}
  {#if !keypad && !viewOnly}
    {#if turn}
      <TurnStatusBar status={turn} {compact} />
    {:else}
      <ControlBar {compact} {canUndo} label={next.label} prominent={next.prominent} enabled={next.enabled} {onUndo} {onNext} />
    {/if}
  {/if}
{/snippet}

<!-- Under the board: what this visit did, the three darts and the controls -->
{#snippet visit(compact: boolean)}
  {#if playing}<Bobs27VisitTotal {game} {compact} />{/if}
  <div class="shrink-0"><DartSlots {slots} {onCorrect} bind:openDart showPopover={!keypad || !compact} /></div>
  {@render controls(compact)}
{/snippet}

{#snippet aside(withTarget: boolean)}
  <aside aria-label="Board and round" class="w-[400px] xl:w-[480px] shrink-0 min-h-0 flex flex-col gap-3">
    {#if withTarget && playing}<Bobs27Target {game} />{/if}
    {@render board('grow min-h-[160px] min-w-0')}
    <div class="mt-auto flex flex-col gap-[10px]">{@render visit(false)}</div>
  </aside>
{/snippet}

{#snippet soloLayout()}
  <div class="grow min-w-0 min-h-0 flex flex-col gap-[14px] overflow-y-auto">
    <Bobs27SoloCard {game} who={who[0]} {best} />
    <Bobs27Doubles {game} seat={0} />
    <section class="grow min-h-[220px] flex flex-col gap-2 px-[18px] py-4 card">
      <div class="flex items-center gap-4">
        <h2 class="text-body font-semibold">Score after each double</h2>
        <span class="ml-auto flex gap-[14px] text-small text-text-muted">
          <span class="flex items-center gap-[6px]"><span class="w-[14px] h-[3px] bg-accent"></span>This game</span>
          {#if best}<span class="flex items-center gap-[6px]"
              ><span class="w-[14px] border-t-2 border-dashed border-ink-2"></span>Best game · {best.total}</span
            >{/if}
          <span class="flex items-center gap-[6px]"><span class="w-[14px] border-t-2 border-dashed border-line-chip"></span>0 = out</span>
        </span>
      </div>
      <Bobs27ScoreChart
        targets={game.targets}
        lines={soloLines}
        label="Score after each double"
        now={playing ? game.round : null}
        class="grow min-h-[180px]"
      />
    </section>
  </div>
  {@render aside(false)}
{/snippet}

{#snippet duelLayout()}
  <Bobs27Card {...cardProps(0)} variant="panel" />
  <div class="flex-[0_1_620px] min-w-0 min-h-0 flex flex-col gap-3">
    {#if playing}<Bobs27Target {game} />{/if}
    {@render board('grow min-h-[160px] min-w-0')}
    {@render visit(false)}
  </div>
  <Bobs27Card {...cardProps(1)} variant="panel" />
{/snippet}

{#snippet partyLayout()}
  <div class="grow min-w-0 min-h-0 flex flex-col gap-3">
    <Bobs27RoundStrip {game} />
    <div class="grow min-h-0 flex flex-col gap-3 overflow-y-auto">
      {#each game.seats as _, i (i)}<Bobs27Card {...cardProps(i)} variant="row" />{/each}
    </div>
  </div>
  {@render aside(true)}
{/snippet}

{#snippet portraitLayout()}
  <Bobs27RoundStrip {game} />
  <div class="shrink-0 max-h-[45%] overflow-y-auto flex flex-col gap-3">
    {#each game.seats as _, i (i)}<Bobs27Card {...cardProps(i)} variant="row" />{/each}
  </div>
  {#if playing}<Bobs27Target {game} />{/if}
  {@render visit(false)}
  {@render board()}
{/snippet}

{#snippet phoneLayout()}
  <Bobs27RoundStrip {game} bar />
  {#if playing}<Bobs27PhoneCard {...cardProps(cp)} />{/if}
  {#each game.seats as _, i (i)}
    {#if i !== cp || !playing}<Bobs27PhoneCard {...cardProps(i)} active={false} />{/if}
  {/each}
  {@render board('mt-auto min-h-[160px] min-w-0')}
  {@render visit(true)}
{/snippet}

<MatchFrame
  {layout}
  phone={phoneLayout}
  portrait={portraitLayout}
  solo={soloLayout}
  duel={duelLayout}
  party={partyLayout}
  side={{ party: 'px-7 pt-5 pb-6 flex gap-6' }}
/>
