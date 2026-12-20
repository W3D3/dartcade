<!--
  The Bob's 27 match screen. The board lights the round's double; under it the open round shows the
  target, its three darts and what the round is worth, red when a miss would put the thrower out.
  Two players: a panel either side. Three or more: stacked rows beside the board. Portrait: the rows
  on top. Phones: the other players, the thrower's card, the board, the round, the slots and the controls.
-->
<script lang="ts">
  import type { MatchControls } from '$lib/components/match/types'
  import type { Who } from '$lib/face'
  import type { Segment } from '$lib/api'
  import type { Bobs27Game } from '$lib/api/game-ws'
  import ControlBar from '$lib/components/ControlBar.svelte'
  import TurnStatusBar from '$lib/components/TurnStatusBar.svelte'
  import BoardOrKeypad from '$lib/components/match/BoardOrKeypad.svelte'
  import MatchFrame from '$lib/components/match/MatchFrame.svelte'
  import DartSlots from '$lib/components/DartSlots.svelte'
  import Bobs27Player from '$lib/components/bobs27/Bobs27Player.svelte'
  import Bobs27Visit from '$lib/components/bobs27/Bobs27Visit.svelte'
  import { bobs27Slots } from '$lib/dartSlots'
  import { targetLabel, targetOf } from '$lib/bobs27/view'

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
  const seatProps = (i: number) => ({ game, seat: i, who: who[i], active: i === cp && playing, upNext: i === game.nextPlayer && i !== cp })
</script>

{#snippet board()}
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
    class="min-h-[160px] min-w-0"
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

{#snippet center()}
  {@render board()}
  <Bobs27Visit {game} />
  <DartSlots {slots} {onCorrect} bind:openDart />
  {@render controls(false)}
{/snippet}

{#snippet phoneLayout()}
  <div class="shrink-0 max-h-[30%] overflow-y-auto flex flex-col gap-2">
    {#each game.seats as _, i (i)}
      {#if i !== cp || !playing}<Bobs27Player {...seatProps(i)} variant="phone" />{/if}
    {/each}
  </div>
  {#if playing}<Bobs27Player {...seatProps(cp)} variant="phone" />{/if}
  {@render board()}
  <Bobs27Visit {game} />
  <div class="shrink-0"><DartSlots {slots} {onCorrect} bind:openDart showPopover={!keypad} /></div>
  {@render controls(true)}
{/snippet}

{#snippet portraitLayout()}
  <div class="shrink-0 max-h-[40%] overflow-y-auto flex flex-col gap-3">
    {#each game.seats as _, i (i)}<Bobs27Player {...seatProps(i)} variant="row" />{/each}
  </div>
  <Bobs27Visit {game} />
  <DartSlots {slots} {onCorrect} bind:openDart />
  {@render controls(false)}
  {@render board()}
{/snippet}

{#snippet duelLayout()}
  <Bobs27Player {...seatProps(0)} variant="panel" />
  <div class="flex-[0_1_706px] min-w-0 min-h-0 flex flex-col gap-3">{@render center()}</div>
  <Bobs27Player {...seatProps(1)} variant="panel" />
{/snippet}

{#snippet partyLayout()}
  <div class="flex-1 min-w-0 min-h-0 flex flex-col gap-3 overflow-y-auto">
    {#each game.seats as _, i (i)}<Bobs27Player {...seatProps(i)} variant="row" />{/each}
  </div>
  <aside aria-label="Board and round" class="w-[400px] xl:w-[622px] shrink-0 min-h-0 flex flex-col gap-3">{@render center()}</aside>
{/snippet}

<MatchFrame {layout} phone={phoneLayout} portrait={portraitLayout} duel={duelLayout} party={partyLayout} />
