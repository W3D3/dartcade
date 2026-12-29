<script lang="ts">
  // The season strip on Progress and Rewards (Progress, Mobile-Progress, Rewards boards): the
  // season's number and name, when it started and ends, how far through it is, that level, XP and
  // the track start over next season, and the days left. Past its planned end (no next season yet):
  // Ending soon instead of a count.
  import { Clock } from '@lucide/svelte'
  import { seasonView, type Season } from '$lib/progress/season'

  let { season, now = new Date() }: { season: Season; now?: Date } = $props()
  const v = $derived(seasonView(season, now))
</script>

<section
  aria-label={v.line}
  class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-3 box-border rounded-card border border-accent-line bg-surface-2 p-4 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-7 md:px-[22px]"
>
  <div class="flex flex-col gap-1.5">
    <span class="self-start inline-flex h-6 items-center rounded-full bg-accent px-2.5 text-caption font-bold tracking-cta text-accent-fg"
      >{v.badge}</span
    >
    <span class="type-section-title md:text-card-title">{v.name}</span>
  </div>
  <div class="order-last col-span-2 flex flex-col gap-2 md:order-0 md:col-span-1">
    <div class="flex flex-wrap justify-between gap-x-3 text-small text-text-muted">
      <span>{v.started}</span>
      <span class="flex items-center gap-1.5 font-semibold text-text"
        ><Clock size={14} strokeWidth={2} class="text-accent" aria-hidden="true" />{v.ends}</span
      >
    </div>
    <div
      role="progressbar"
      aria-label="Season {season.id} progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={v.pct}
      class="h-2 overflow-hidden rounded-full bg-bg"
    >
      <div class="h-full rounded-full bg-accent" style="width: {v.pct}%"></div>
    </div>
    <span class="text-small text-text-dim">{v.after}</span>
  </div>
  <div class="flex flex-col items-end">
    {#if v.daysLeft === null}
      <span class="type-wordmark">Ending soon</span>
    {:else}
      <span class="type-checkout md:text-page-title tabular-nums">{v.daysLeft}</span>
      <span class="text-caption label-caps text-text-muted">{v.daysLeft === 1 ? 'day left' : 'days left'}</span>
    {/if}
  </div>
</section>
