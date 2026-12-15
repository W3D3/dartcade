<script lang="ts">
  // The Higher Lower stats page's body (Stats-HiLo.dc.html): the row of numbers, how lives are lost,
  // what visits score (the usual range picked out), the rounds lasted game by game, the bars set,
  // and "Did you know?" beside them on a wide screen.
  import type { HiloStats } from '$lib/api'
  import { plural } from '$lib/fmt'
  import { barRows, hiloTiles, lifeItems, livesLost, nearLine, scoreLabels, scoreSeries } from '$lib/stats/hilo'
  import { rangeNoun } from '$lib/stats/view'
  import ModeTiles from './ModeTiles.svelte'
  import ChartCard from './ChartCard.svelte'
  import ChartLegend from './ChartLegend.svelte'
  import ColumnChart from './ColumnChart.svelte'
  import LabelBars from './LabelBars.svelte'
  import InsightsCard from './InsightsCard.svelte'

  let { stats }: { stats: HiloStats } = $props()

  const whole = (n: number) => String(Math.round(n))
  const one = (n: number) => n.toFixed(1)
  const series = $derived(scoreSeries(stats))
  const near = $derived(nearLine(stats))
  const roundsAvg = $derived(stats.rounds.length ? stats.rounds.reduce((a, r) => a + r.rounds, 0) / stats.rounds.length : null)
</script>

<ModeTiles tiles={hiloTiles(stats)} />

<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px]">
  <ChartCard title="How you lose lives" note={`${plural(livesLost(stats), 'life', 'lives')} in ${plural(stats.games, 'game')}`}>
    <LabelBars items={lifeItems(stats)} label="How you lost your lives" />
    {#if near}<p class="text-label text-text-muted">{near}</p>{/if}
  </ChartCard>

  <ChartCard title="Your visit scores" note={plural(stats.visits, 'visit')}>
    {#snippet aside()}
      <ChartLegend
        items={[
          { label: 'Your usual range', mark: 'box', tone: 'accent' },
          { label: 'Others', mark: 'box', tone: 'lost' },
        ]}
      />
    {/snippet}
    {#if stats.visits === 0}
      <p class="text-label text-text-muted">Throw a visit and its score shows up here.</p>
    {:else}
      <ColumnChart
        stacked
        categories={scoreLabels(stats)}
        series={[
          { key: 'usual', label: 'Your usual range', tone: 'accent', values: series.usual },
          { key: 'other', label: 'Visits', tone: 'lost', values: series.other },
        ]}
        format={whole}
        label="How many of your visits scored in each band of 20 points"
      />
    {/if}
  </ChartCard>

  <ChartCard title="Rounds you lasted" note={`last ${plural(stats.rounds.length, 'game')}`}>
    {#if stats.rounds.length === 0}
      <p class="text-label text-text-muted">Play a game and the rounds you lasted show up here.</p>
    {:else}
      <ColumnChart
        categories={stats.rounds.map((_, i) => `G${i + 1}`)}
        series={[{ key: 'rounds', label: 'Rounds', tone: 'accent', values: stats.rounds.map(r => r.rounds) }]}
        reference={roundsAvg === null ? null : { value: roundsAvg, label: `avg ${one(roundsAvg)}` }}
        format={whole}
        label="The rounds you lasted in each of your last games"
      />
    {/if}
  </ChartCard>

  <ChartCard title="Bars you set" note={rangeNoun(stats.range)}>
    <dl class="flex flex-col">
      {#each barRows(stats) as row (row.label)}
        <div class="flex items-baseline justify-between gap-3 border-b border-surface-paused py-2.5 last:border-b-0">
          <dt class="text-label text-ink-2">{row.label}</dt>
          <dd class="font-display text-section-title leading-none tracking-normal">{row.value}</dd>
        </div>
      {/each}
    </dl>
  </ChartCard>

  <div class="flex flex-col md:col-span-2 xl:col-span-1 xl:col-start-3 xl:row-span-2 xl:row-start-1 [&>section]:grow">
    <InsightsCard insights={stats.insights} />
  </div>
</div>
