<script lang="ts">
  // "Did you know?" (Stats-Cricket.dc.html): a few facts the server found in the player's games,
  // each a short figure and the sentence after it. Says so when there are none yet.
  import type { StatsInsight } from '$lib/api'
  import ChartCard from './ChartCard.svelte'

  let { insights }: { insights: StatsInsight[] } = $props()
</script>

<ChartCard title="Did you know?">
  {#if insights.length === 0}
    <p class="text-label text-text-muted">Play a few more games and the patterns in them show up here.</p>
  {:else}
    <ul class="flex flex-col">
      {#each insights as fact (fact.lead + fact.text)}
        <li class="flex items-baseline gap-3.5 border-b border-surface-paused py-2.5 last:border-b-0">
          <span class="w-20 shrink-0 font-display text-section-title leading-none tracking-normal whitespace-nowrap">{fact.lead}</span>
          <span class="text-label leading-snug text-ink-2">{fact.text}</span>
        </li>
      {/each}
    </ul>
  {/if}
</ChartCard>
