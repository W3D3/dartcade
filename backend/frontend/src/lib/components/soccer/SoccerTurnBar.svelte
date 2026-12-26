<!--
  The open turn under the board: its number, what it did so far (GOAL, BALL WON) and the score from
  the thrower's side.
-->
<script lang="ts">
  import type { SoccerGame } from '$lib/api/game-ws'
  import { scoreLine, turnNumber } from '$lib/soccer/view'

  let { game, compact = false }: { game: SoccerGame; compact?: boolean } = $props()
  const side = $derived(game.teamOf[game.currentPlayer])
  const goal = $derived(game.darts.some(d => d.outcome === 'goal'))
  const ball = $derived(game.darts.some(d => d.outcome === 'ball'))
  const level = $derived(game.goals[0] === game.goals[1])
  const word = $derived(goal ? 'Goal' : ball ? 'Ball won' : null)
</script>

<div
  role="status"
  class="shrink-0 relative box-border flex items-center justify-center card {compact ? 'h-12' : 'h-14'} {word
    ? 'border-2 border-accent'
    : ''}"
>
  <span class="absolute left-[14px] top-1/2 -translate-y-1/2 text-caption label-caps text-text-muted"
    >{compact ? 'This turn' : `Turn ${turnNumber(game)}`}</span
  >
  {#if word}
    <span class="font-display font-bold uppercase leading-[0.85] text-accent {compact ? 'text-4xl' : 'text-5xl'}">{word}</span>
  {/if}
  <span class="absolute right-[14px] top-1/2 -translate-y-1/2 text-caption label-caps text-text-muted"
    >{scoreLine(game.goals, side)}{level && !compact ? ' · level' : ''}</span
  >
</div>
