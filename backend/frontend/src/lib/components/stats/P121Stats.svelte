<script lang="ts">
  // The 121 Checkout stats page's body (Stats-121.dc.html): the row of numbers, the highest target
  // session by session, the checkout rate by band of targets, the darts the checkouts took, the
  // doubles they finished on, and "Did you know?" beside them on a wide screen.
  import type { P121Stats } from '$lib/api'
  import { dayMonth, plural } from '$lib/fmt'
  import { pct } from '$lib/stats/trend'
  import { bandName, dartColumns, doubleItems, p121Tiles } from '$lib/stats/p121'
  import ModeTiles from './ModeTiles.svelte'
  import ChartCard from './ChartCard.svelte'
  import LineChart from './LineChart.svelte'
  import ColumnChart from './ColumnChart.svelte'
  import BarList from './BarList.svelte'
  import InsightsCard from './InsightsCard.svelte'

  let { stats }: { stats: P121Stats } = $props()

  const whole = (n: number) => String(Math.round(n))
  const sessionLabel = (step: number) => {
    const s = stats.sessions.at(step - 1)
    return s ? `Session ${step} · ${dayMonth(new Date(s.finishedAt))}` : `Session ${step}`
  }
  const bands = $derived(stats.bands.filter(b => b.tries > 0))
  const columns = $derived(dartColumns(stats))
</script>

<ModeTiles tiles={p121Tiles(stats)} />

<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px]">
  <ChartCard title="Highest target per session" note={plural(stats.sessions.length, 'session')}>
    {#if stats.sessions.length < 2}
      <p class="text-label text-text-muted">Play a couple of sessions and the line shows how high you get.</p>
    {:else}
      <LineChart
        steps={stats.sessions.map((_, i) => i + 1)}
        series={[{ key: 'highest', label: 'Highest target', tone: 'accent', values: stats.sessions.map(s => s.highest) }]}
        format={whole}
        stepLabel={sessionLabel}
        label="The highest target you reached in each of your last sessions"
      />
    {/if}
  </ChartCard>

  <ChartCard title="Checkout rate by target" note={stats.dartsAllowed === null ? undefined : `within ${stats.dartsAllowed} darts`}>
    {#if bands.length === 0}
      <p class="text-label text-text-muted">Play a try and your checkout rate shows up here.</p>
    {:else}
      <ColumnChart
        categories={bands.map(bandName)}
        series={[{ key: 'rate', label: 'Checkout rate', tone: 'accent', values: bands.map(b => b.made / b.tries) }]}
        format={pct}
        label="Your checkout rate for each band of five targets"
      />
    {/if}
  </ChartCard>

  <ChartCard title="Darts you needed" note={plural(stats.made, 'checkout')}>
    {#if columns.length === 0}
      <p class="text-label text-text-muted">Check out a target and the darts it took show up here.</p>
    {:else}
      <ColumnChart
        categories={columns.map(c => String(c.darts))}
        series={[{ key: 'count', label: 'Checkouts', tone: 'accent', values: columns.map(c => c.count) }]}
        format={whole}
        label="How many of your checkouts took each number of darts"
      />
    {/if}
  </ChartCard>

  <ChartCard
    title="Doubles you finish on"
    note={stats.doubles[0] && stats.doubles[0].count > (stats.doubles[1]?.count ?? 0) ? `${stats.doubles[0].label} leads` : undefined}
  >
    {#if stats.doubles.length === 0}
      <p class="text-label text-text-muted">No checkouts yet.</p>
    {:else}
      <BarList items={doubleItems(stats)} label="The doubles you check out on most" />
    {/if}
  </ChartCard>

  <div class="flex flex-col md:col-span-2 xl:col-span-1 xl:col-start-3 xl:row-span-2 xl:row-start-1 [&>section]:grow">
    <InsightsCard insights={stats.insights} />
  </div>
</div>
