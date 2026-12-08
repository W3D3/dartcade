<script lang="ts">
  import KillerMatch from '$lib/components/killer/KillerMatch.svelte'
  import { whoOf } from '$lib/face'
  import { gameState } from '$lib/gameState'
  import type { MatchProps } from '../types'

  let {
    snapshot,
    layout,
    turn,
    canThrow,
    locked,
    canUndo,
    next,
    onUndo,
    onNext,
    onBoardClick,
    onCorrect,
    onDartMove,
    onDart,
    keypad,
    viewOnly,
    host,
    send,
  }: MatchProps = $props()
  const game = $derived(gameState(snapshot).killer)
</script>

{#if game}
  <KillerMatch
    {turn}
    {game}
    who={whoOf(snapshot)}
    darts={game.currentVisitDarts}
    {layout}
    {canThrow}
    {locked}
    {canUndo}
    {next}
    {onUndo}
    {onNext}
    {onBoardClick}
    {onCorrect}
    {onDartMove}
    {keypad}
    onDart={canThrow ? onDart : () => {}}
    {viewOnly}
    {host}
    {send}
  />
{/if}
