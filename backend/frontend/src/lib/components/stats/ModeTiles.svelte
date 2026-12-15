<script lang="ts">
  // A game mode page's row of numbers (Stats-Cricket.dc.html dl): four cells in one card, each a
  // label, the number and a line beside it; the first number is the mode's headline, in lime.
  import type { ModeTile } from '$lib/stats/modes'

  let { tiles }: { tiles: ModeTile[] } = $props()
</script>

<dl class="grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-card border border-line-2 bg-line-2 lg:grid-cols-4">
  {#each tiles as t, i (t.label)}
    <div class="flex min-w-0 flex-col gap-1.5 bg-surface-panel p-4 sm:px-[22px]">
      <dt class="text-caption label-caps text-text-dim">{t.label}</dt>
      <dd class="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span class="font-display text-[40px] font-bold leading-none {i === 0 ? 'text-accent' : ''}">{t.value}</span>
        <span class="text-label text-text-muted">{t.sub}</span>
      </dd>
    </div>
  {/each}
</dl>
