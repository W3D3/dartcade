<script lang="ts">
  // The Around the Clock stats page's body (Stats-ATC.dc.html): the row of numbers, the darts each
  // target needs, darts to finish game by game, the best game target by target, where the misses
  // land, and "Did you know?".
  import type { AtcStats } from '$lib/api'
  import { dayMonth, plural } from '$lib/fmt'
  import { pct } from '$lib/stats/trend'
  import { atcTiles, chipLabel, chipTone, driftLine, finishNote, missRows, targetName, targetSeries, type ChipTone } from '$lib/stats/atc'
  import ModeTiles from './ModeTiles.svelte'
  import ChartCard from './ChartCard.svelte'
  import LineChart from './LineChart.svelte'
  import ColumnChart from './ColumnChart.svelte'
  import InsightsCard from './InsightsCard.svelte'

  let { stats }: { stats: AtcStats } = $props()

  const one = (n: number) => n.toFixed(1)
  const whole = (n: number) => String(Math.round(n))
  const series = $derived(targetSeries(stats))
  const finishDay = (step: number) => {
    const f = stats.finishes.at(step - 1)
    return f ? dayMonth(new Date(f.finishedAt)) : ''
  }
  const misses = $derived(missRows(stats.misses))
  const missed = $derived(stats.misses.left + stats.misses.right + stats.misses.other)
  const drift = $derived(driftLine(stats.misses))
  const CHIP: Record<ChipTone, string> = {
    first: 'border-accent bg-accent text-accent-fg',
    few: 'border-accent-line bg-accent-tint',
    many: 'border-line-3',
    skipped: 'border-dashed border-line-3 text-text-muted',
  }
  const LEGEND: [ChipTone, string][] = [
    ['first', 'First dart'],
    ['few', '2–3 darts'],
    ['many', '4 or more'],
  ]
</script>

<ModeTiles tiles={atcTiles(stats)} />

<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px]">
  <div class="flex flex-col md:col-span-2 [&>section]:grow">
    <ChartCard title="Darts needed per target" note={finishNote(stats)}>
      {#if stats.overall === null}
        <p class="text-label text-text-muted">Hit a target and the darts each one needs show up here.</p>
      {:else}
        <ColumnChart
          stacked
          categories={stats.targets.map(t => targetName(t.target))}
          series={[
            { key: 'picked', label: 'Darts', tone: 'accent', values: series.picked },
            { key: 'rest', label: 'Darts', tone: 'won', values: series.rest },
          ]}
          reference={{ value: stats.overall, label: `${one(stats.overall)} overall` }}
          format={one}
          label="Darts you need for each target on average, the hardest and easiest picked out"
        />
      {/if}
    </ChartCard>
  </div>

  <ChartCard title="Darts to finish" note={`Last ${plural(stats.finishes.length, 'game')}`}>
    {#if stats.finishes.length < 2}
      <p class="text-label text-text-muted">Go all the way round twice and the line shows how many darts each game took.</p>
    {:else}
      <LineChart
        steps={stats.finishes.map((_, i) => i + 1)}
        series={[{ key: 'darts', label: 'Darts to finish', tone: 'accent', values: stats.finishes.map(f => f.darts) }]}
        format={whole}
        stepLabel={finishDay}
        tickLabel={finishDay}
        label="Darts you needed to finish each of your last games"
      />
    {/if}
  </ChartCard>

  <ChartCard
    title="Best game, target by target"
    note={stats.bestFinish ? `${plural(stats.bestFinish.darts, 'dart')} · ${dayMonth(new Date(stats.bestFinish.finishedAt))}` : undefined}
  >
    {#if stats.bestGame.length === 0}
      <p class="text-label text-text-muted">Finish a game and its targets show up here.</p>
    {:else}
      <ol class="grid grid-cols-7 gap-1.5">
        {#each stats.bestGame as c, i (i)}
          <li
            class="flex flex-col items-center gap-px rounded-chip border py-1.5 {CHIP[chipTone(c.darts)]}"
            title="{targetName(c.target)}: {chipLabel(c.darts)}"
          >
            <span class="font-display text-cta leading-none tracking-normal">{targetName(c.target)}</span>
            <span class="text-micro opacity-80">{chipLabel(c.darts)}</span>
          </li>
        {/each}
      </ol>
      <ul class="flex flex-wrap gap-x-4 gap-y-1 text-caption text-text-muted">
        {#each LEGEND as [tone, label] (tone)}
          <li class="flex items-center gap-1.5"><span class="size-3 rounded-bar border {CHIP[tone]}" aria-hidden="true"></span>{label}</li>
        {/each}
      </ul>
    {/if}
  </ChartCard>

  <ChartCard title="Where your misses land" note={plural(missed, 'missed dart')}>
    {#if missed === 0}
      <p class="text-label text-text-muted">No misses at a number yet.</p>
    {:else}
      <ul class="flex flex-col gap-3">
        {#each misses as m (m.key)}
          <li class="flex flex-col gap-1.5" title="{m.count} of {missed} misses">
            <div class="flex items-baseline justify-between gap-3 text-label">
              <span class="text-ink-2">{m.name}</span><strong>{pct(m.share)}</strong>
            </div>
            <span class="h-2 overflow-hidden rounded-full bg-surface-paused" aria-hidden="true">
              <span class="block h-full rounded-full bg-accent" style:width="{Math.round(m.share * 100)}%" style:opacity={0.35 + m.share}
              ></span>
            </span>
          </li>
        {/each}
      </ul>
      {#if drift}<p class="text-label text-text-muted">{drift}</p>{/if}
    {/if}
  </ChartCard>

  <div class="flex flex-col md:col-span-2 xl:col-span-1 [&>section]:grow">
    <InsightsCard insights={stats.insights} />
  </div>
</div>
