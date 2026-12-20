<!--
  A player's round-by-round strip: one chip per double with what the round did to the score (+ in
  lime, − in red), the open round outlined, rounds not yet played empty.
-->
<script lang="ts">
  import type { Bobs27Game } from '$lib/api/game-ws'
  import { deltaText, targetLabel } from '$lib/bobs27/view'

  let { game, seat, current = false, compact = false }: { game: Bobs27Game; seat: number; current?: boolean; compact?: boolean } = $props()

  const visits = $derived(game.seats[seat].visits)
  const cells = $derived(game.targets.map((target, i) => ({ round: i + 1, target, visit: visits.find(v => v.round === i + 1) })))
</script>

<ol class="flex flex-wrap gap-1" aria-label="Rounds">
  {#each cells as c (c.round)}
    {@const open = current && c.round === game.round && game.phase === 'game'}
    <li
      title="{targetLabel(c.target)}: {c.visit ? `${deltaText(c.visit.delta)}, ${c.visit.hits} of 3` : 'not played'}"
      class="flex flex-col items-center justify-center rounded-chip box-border {compact ? 'w-8 h-9' : 'w-10 h-11 xl:w-11 xl:h-12'}
             {c.visit ? 'bg-surface-chip' : 'border border-dashed border-line-dashed text-text-dim'}
             {open ? 'outline-2 outline-accent' : ''}"
    >
      <span class="text-caption leading-none text-text-dim">{targetLabel(c.target)}</span>
      {#if c.visit}
        <span
          class="font-display font-bold leading-none {compact ? 'text-sm' : 'text-base xl:text-lg'} {c.visit.delta > 0
            ? 'text-accent'
            : 'text-danger-text'}">{deltaText(c.visit.delta)}</span
        >
      {/if}
    </li>
  {/each}
</ol>
