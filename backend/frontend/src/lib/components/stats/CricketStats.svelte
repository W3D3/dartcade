<script lang="ts">
  // The Cricket stats page's body (Stats-Cricket.dc.html): the row of numbers, then marks per round
  // leg by leg, marks per dart on each number, the round each number closes in, how many marks each
  // round made, and "Did you know?" beside them on a wide screen.
  import type { CricketStats } from '$lib/api'
  import { dayMonth, plural } from '$lib/fmt'
  import { closeItems, cricketTiles, marksPerDart, targetName } from '$lib/stats/cricket'
  import ModeTiles from './ModeTiles.svelte'
  import ChartCard from './ChartCard.svelte'
  import ChartLegend from './ChartLegend.svelte'
  import LineChart from './LineChart.svelte'
  import ColumnChart from './ColumnChart.svelte'
  import BarList from './BarList.svelte'
  import InsightsCard from './InsightsCard.svelte'

  let { stats }: { stats: CricketStats } = $props()

  const one = (n: number) => n.toFixed(1)
  const whole = (n: number) => String(Math.round(n))
  const steps = $derived(stats.legs.map((_, i) => i + 1))
  const legLabel = (step: number) => {
    const leg = stats.legs.at(step - 1)
    return leg ? `Leg ${step} · ${dayMonth(new Date(leg.finishedAt))}` : `Leg ${step}`
  }
  const perDart = $derived(marksPerDart(stats))
  const roundCount = $derived(stats.rounds.reduce((a, n) => a + n, 0))
  const FIVE = 5
</script>

<ModeTiles tiles={cricketTiles(stats)} />

<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px]">
  <ChartCard title="Marks per round" note={`last ${plural(stats.legs.length, 'leg')}`}>
    {#snippet aside()}
      <ChartLegend
        items={[
          { label: 'Leg', mark: 'line', tone: 'accent' },
          { label: 'Average', mark: 'dash', tone: 'muted' },
        ]}
      />
    {/snippet}
    {#if stats.legs.length < 2}
      <p class="text-label text-text-muted">Play a couple of legs and the line shows how your marks per round move.</p>
    {:else}
      <LineChart
        {steps}
        series={[
          { key: 'mpr', label: 'Marks per round', tone: 'accent', values: stats.legs.map(l => l.mpr) },
          { key: 'avg', label: 'Average', tone: 'muted', values: stats.legs.map(() => stats.mpr) },
        ]}
        format={one}
        stepLabel={legLabel}
        label="Marks per round in each of your last legs, against your average"
      />
    {/if}
  </ChartCard>

  <ChartCard title="Marks per dart, by number" note="darts that landed on it">
    {#if perDart.every(v => v === null)}
      <p class="text-label text-text-muted">No darts on the Cricket numbers yet.</p>
    {:else}
      <ColumnChart
        categories={stats.numbers.map(n => targetName(n.target))}
        series={[{ key: 'perDart', label: 'Marks per dart', tone: 'accent', values: perDart }]}
        format={one}
        label="Marks per dart on each Cricket number"
      />
    {/if}
  </ChartCard>

  <ChartCard title="When you close each number" note="average round">
    <BarList items={closeItems(stats)} label="The round you close each number in, on average" />
  </ChartCard>

  <ChartCard title="Marks per round, all rounds" note={plural(roundCount, 'round')}>
    {#snippet aside()}
      <ChartLegend
        items={[
          { label: '5+ marks', mark: 'box', tone: 'accent' },
          { label: 'Others', mark: 'box', tone: 'lost' },
        ]}
      />
    {/snippet}
    <ColumnChart
      stacked
      categories={stats.rounds.map((_, m) => String(m))}
      series={[
        { key: 'five', label: '5+ marks', tone: 'accent', values: stats.rounds.map((n, m) => (m >= FIVE ? n : null)) },
        { key: 'others', label: 'Rounds', tone: 'lost', values: stats.rounds.map((n, m) => (m < FIVE ? n : null)) },
      ]}
      format={whole}
      label="How many of your rounds made 0 to 9 marks"
    />
  </ChartCard>

  <div class="flex flex-col md:col-span-2 xl:col-span-1 xl:col-start-3 xl:row-span-2 xl:row-start-1 [&>section]:grow">
    <InsightsCard insights={stats.insights} />
  </div>
</div>
