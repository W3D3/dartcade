<script lang="ts">
  // The visit being thrown in a room that takes darts (a fight, a rest): the board (never the keypad:
  // Dungeons & Darts takes no darts by number, `numberEntry` in lib/gameModes.ts), the
  // three dart slots (tap one to correct it; the board highlights it), then Undo and Next, or whose
  // turn it is when the viewer isn't up. `damage` replaces each slot's score once its dart resolved.
  // On phones the board is as tall as the column is wide (those screens scroll, so the column has no
  // height of its own); from lg up it takes the height the column has left, as the other modes' boards.
  // `smallBoard`: the phone's battle keeps it small under This visit (Dungeon-Pixel-Pop-Phone).
  // A room that takes darts (a fight, a rest, the map's vote) always has the slots, Undo and Next.
  import type { Snippet } from 'svelte'
  import type { DungeonGame } from '$lib/api/game-ws'
  import ControlBar from '$lib/components/ControlBar.svelte'
  import DartSlots from '$lib/components/DartSlots.svelte'
  import TurnStatusBar from '$lib/components/TurnStatusBar.svelte'
  import BoardOrKeypad from '$lib/components/match/BoardOrKeypad.svelte'
  import type { MatchControls } from '$lib/components/match/types'
  import { dungeonSlots } from '$lib/dartSlots'

  let {
    darts,
    damage = null,
    overlay,
    children,
    smallBoard = false,
    fit = false,
    square = false,
    canThrow,
    locked,
    canUndo,
    next,
    onUndo,
    onNext,
    onBoardClick,
    onDart = () => {},
    onCorrect,
    onDartMove,
    viewOnly = false,
    turn = null,
  }: Omit<MatchControls, 'layout'> & {
    darts: DungeonGame['currentVisitDarts']
    damage?: readonly number[] | null
    /** Drawn on the board (Dungeon: the lit segments, the segment items). */
    overlay?: Snippet<[number]>
    /** Between the slots and the controls. */
    children?: Snippet
    smallBoard?: boolean
    /** Portrait and phones: the board takes the height the column has left, the controls are 44 px, a correction opens over the board. */
    fit?: boolean
    /** The board is a square as wide as the column, at every width (the map's vote beside its two cards); the controls are as with `fit`. */
    square?: boolean
  } = $props()
  let openDart = $state<number | null>(null)
</script>

<BoardOrKeypad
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
  bind:openDart
  board={{ overlay }}
  class="lg:min-h-0 {square
    ? 'aspect-square'
    : fit
      ? 'portrait:min-h-0 max-lg:landscape:aspect-square'
      : 'max-lg:aspect-square'} {smallBoard ? `mx-auto w-full ${fit ? 'landscape:max-w-[226px]' : 'max-w-[226px]'}` : ''}"
/>
<div class="relative">
  <DartSlots
    slots={dungeonSlots({ darts, damage })}
    onCorrect={viewOnly ? undefined : onCorrect}
    popoverAbove={fit || square}
    short={fit || square}
    bind:openDart
  />
</div>
{@render children?.()}
{#if !viewOnly}
  {#if turn}
    <TurnStatusBar status={turn} />
  {:else}
    <ControlBar {canUndo} label={next.label} prominent={next.prominent} enabled={next.enabled} compact={fit || square} {onUndo} {onNext} />
  {/if}
{/if}
