<script lang="ts">
  // The Killer stats page's body (Stats-Killer.dc.html): the row of numbers, the hit rate on the
  // ring of each number drawn, whose lives the player takes, darts to become a killer game by game,
  // how games end, and "Did you know?" beside them on a wide screen.
  import type { KillerStats } from '$lib/api'
  import { dayMonth, plural } from '$lib/fmt'
  import { pct } from '$lib/stats/trend'
  import { endItems, killerTiles, ringTitle, rivalryLine, victimItems } from '$lib/stats/killer'
  import ModeTiles from './ModeTiles.svelte'
  import ChartCard from './ChartCard.svelte'
  import LineChart from './LineChart.svelte'
  import ColumnChart from './ColumnChart.svelte'
  import LabelBars from './LabelBars.svelte'
  import InsightsCard from './InsightsCard.svelte'

  let { stats }: { stats: KillerStats } = $props()

  const whole = (n: number) => String(Math.round(n))
  const gameLabel = (step: number) => {
    const g = stats.killerGames.at(step - 1)
    return g ? `Game ${step} · ${dayMonth(new Date(g.finishedAt))}` : `Game ${step}`
  }
  const rivalry = $derived(rivalryLine(stats))
</script>

<ModeTiles tiles={killerTiles(stats)} />

<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px]">
  <ChartCard title={ringTitle(stats)} note="by number you drew">
    {#if stats.numbers.length === 0}
      <p class="text-label text-text-muted">Draw a number and your hit rate on its ring shows up here.</p>
    {:else}
      <ColumnChart
        categories={stats.numbers.map(n => n.label)}
        series={[{ key: 'rate', label: 'Hit rate', tone: 'accent', values: stats.numbers.map(n => (n.darts ? n.hits / n.darts : null)) }]}
        format={pct}
        label="How often your darts hit your own ring, for each number you drew"
      />
    {/if}
  </ChartCard>

  <ChartCard title="Whose lives you take" note={plural(stats.livesTaken, 'life', 'lives')}>
    {#if stats.victims.length === 0}
      <p class="text-label text-text-muted">Take a life and it shows up here.</p>
    {:else}
      <LabelBars items={victimItems(stats)} label="The players whose lives you took" />
      {#if rivalry}<p class="text-label text-text-muted">{rivalry}</p>{/if}
    {/if}
  </ChartCard>

  <ChartCard title="Darts to become a killer" note="lower is better">
    {#if stats.killerGames.length < 2}
      <p class="text-label text-text-muted">Become a killer in a couple of games and the line shows how fast.</p>
    {:else}
      <LineChart
        steps={stats.killerGames.map((_, i) => i + 1)}
        series={[{ key: 'darts', label: 'Darts to become a killer', tone: 'accent', values: stats.killerGames.map(g => g.darts) }]}
        format={whole}
        stepLabel={gameLabel}
        label="The darts you needed to become a killer in each of your last games"
      />
    {/if}
  </ChartCard>

  <ChartCard title="How games end for you" note={plural(stats.games, 'game')}>
    <LabelBars items={endItems(stats)} label="How your games ended" />
  </ChartCard>

  <div class="flex flex-col md:col-span-2 xl:col-span-1 xl:col-start-3 xl:row-span-2 xl:row-start-1 [&>section]:grow">
    <InsightsCard insights={stats.insights} />
  </div>
</div>
