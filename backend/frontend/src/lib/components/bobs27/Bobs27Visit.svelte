<!--
  The open round under the board: the round and its target double, the three darts as pips that light
  up on a hit, and what the round has done so far: the points its hits added, or what a miss of all
  three costs. Red when that miss would put the thrower below zero, and out.
-->
<script lang="ts">
  import type { Bobs27Game } from '$lib/api/game-ws'
  import { DARTS_PER_VISIT } from '$shared/darts'
  import { atRisk, deltaText, isHit, roundLabel, targetLabel, targetOf, valueOf } from '$lib/bobs27/view'

  let { game }: { game: Bobs27Game } = $props()
  const target = $derived(targetOf(game))
  const value = $derived(valueOf(target))
  const danger = $derived(atRisk(game, game.currentPlayer))
  const pips = $derived(
    Array.from({ length: DARTS_PER_VISIT }, (_, i) =>
      i >= game.currentVisitDarts.length ? 'open' : isHit(game.currentVisitDarts[i], target) ? 'hit' : 'miss',
    ),
  )
</script>

<div
  role="status"
  class="shrink-0 box-border p-3 sm:px-4 flex items-center gap-2 sm:gap-4 card {danger
    ? 'border-2 border-danger-line'
    : game.hits > 0
      ? 'border-2 border-accent'
      : ''}"
>
  <span class="flex flex-col min-w-0">
    <span class="text-caption label-caps text-text-muted whitespace-nowrap">{roundLabel(game)}</span>
    <span class="font-display font-bold text-4xl leading-none text-accent">{targetLabel(target)}</span>
  </span>
  <ul class="flex gap-2 mx-auto" aria-label="This round">
    {#each pips as p, i (i)}
      <li
        class="size-9 sm:size-11 flex items-center justify-center rounded-chip font-display font-bold text-xl
               {p === 'hit'
          ? 'bg-accent text-accent-fg'
          : p === 'miss'
            ? 'bg-surface-chip text-text-dim'
            : 'border border-dashed border-line-dashed text-text-dim'}"
        aria-label="Dart {i + 1}: {p === 'open' ? 'not thrown' : p}"
      >
        {p === 'hit' ? '✓' : p === 'miss' ? '–' : ''}
      </li>
    {/each}
  </ul>
  <span class="flex flex-col items-end shrink-0">
    {#if game.hits > 0}
      <span class="text-caption label-caps text-text-muted">This round</span>
      <span class="font-display font-bold text-4xl leading-none text-accent">{deltaText(game.hits * value)}</span>
    {:else}
      <span class="text-caption label-caps whitespace-nowrap {danger ? 'text-danger-text font-bold' : 'text-text-muted'}"
        >{danger ? 'Miss = out' : 'A miss costs'}</span
      >
      <span class="font-display font-bold text-4xl leading-none {danger ? 'text-danger-text' : ''}">{deltaText(-value)}</span>
    {/if}
  </span>
</div>
