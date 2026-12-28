<script lang="ts">
  import DefuseMatch from '$lib/components/defuse/DefuseMatch.svelte'
  import { currentUser } from '$lib/auth'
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
    send,
    say,
    keypad,
    viewOnly,
    settings,
  }: MatchProps = $props()
  const game = $derived(gameState(snapshot).defuse)
  const player = $derived(snapshot.seats.some(s => s.controllerUserId === $currentUser?.id))
</script>

{#if game}
  <DefuseMatch
    {game}
    who={whoOf(snapshot)}
    darts={game.currentVisitDarts}
    {layout}
    {turn}
    {canThrow}
    {locked}
    {canUndo}
    {next}
    {onUndo}
    {onNext}
    {onBoardClick}
    {onCorrect}
    {onDartMove}
    onDart={canThrow ? onDart : () => {}}
    {send}
    {say}
    {player}
    {keypad}
    {viewOnly}
    {settings}
  />
{/if}
