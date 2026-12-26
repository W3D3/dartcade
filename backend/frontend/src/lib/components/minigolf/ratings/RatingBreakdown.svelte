<!--
  Every counted rating of one of your courses, for you as its author (and admins): the average, how
  many, and a bar per star. Other players see only the average, and only from RATING_MIN_COUNT
  ratings on. `compact` is the Create card's line.
-->
<script lang="ts">
  import Stars from './Stars.svelte'
  import { plural } from '$lib/fmt'
  import { fmtAverage, RATING_MIN_COUNT, type RatingStats } from '$lib/minigolf/ratings'

  let { stats, compact = false }: { stats: RatingStats | null; compact?: boolean } = $props()
  const most = $derived(Math.max(1, ...(stats?.distribution ?? [])))
  const hidden = $derived(!stats || stats.count < RATING_MIN_COUNT)
</script>

{#if compact}
  <span class="flex items-center gap-2 text-caption text-text-muted">
    {#if stats}
      <Stars value={stats.average} size={12} />
      <span class="font-semibold text-text">{fmtAverage(stats.average)}</span>
      <span>{plural(stats.count, 'rating')}</span>
    {:else}
      <span class="text-text-dim">No ratings yet</span>
    {/if}
  </span>
{:else}
  <section aria-label="Ratings" class="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border border-line-2 bg-surface-2 p-3">
    <div class="flex flex-col gap-1">
      <span class="text-micro label-caps text-text-dim">Ratings</span>
      {#if stats}
        <span class="flex items-center gap-2">
          <span class="font-display text-wordmark leading-none">{fmtAverage(stats.average)}</span>
          <Stars value={stats.average} size={16} />
        </span>
        <span class="text-caption text-text-muted">{plural(stats.count, 'rating')}</span>
      {:else}
        <span class="text-label text-text-muted">No ratings yet</span>
      {/if}
    </div>
    {#if stats}
      <ol class="flex min-w-[180px] flex-1 flex-col-reverse gap-[3px]" aria-label="Ratings per star">
        {#each stats.distribution as n, i (i)}
          <li class="flex items-center gap-2 text-caption text-text-muted" aria-label="{i + 1} stars: {n}">
            <span class="w-3 text-right" aria-hidden="true">{i + 1}</span>
            <span class="h-[6px] flex-1 overflow-hidden rounded-full bg-surface-chip" aria-hidden="true">
              <span class="block h-full rounded-full bg-gold" style:width="{(n / most) * 100}%"></span>
            </span>
            <span class="w-6 text-right tabular-nums" aria-hidden="true">{n}</span>
          </li>
        {/each}
      </ol>
    {/if}
    <p class="basis-full text-caption text-text-dim">
      {hidden
        ? `Other players see the average once ${RATING_MIN_COUNT} people rated it.`
        : 'Ratings are anonymous: you see how many gave each number of stars, not who.'}
    </p>
  </section>
{/if}
