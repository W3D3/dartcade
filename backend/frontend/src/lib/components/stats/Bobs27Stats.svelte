<script lang="ts">
  // The Bob's 27 stats page's body (Stats-Bobs27.dc.html): the row of numbers, the score of each of the
  // last games, the hit rate on every double, where games end, the best game double by double, and
  // "Did you know?" beside them on a wide screen.
  import type { Bobs27Stats } from '$lib/api'
  import { dayMonth, plural } from '$lib/fmt'
  import { pct } from '$lib/stats/trend'
  import { bestGameLine, bobs27Tiles, doubleTones, endItems } from '$lib/stats/bobs27'
  import { deltaText, scoreText, shortLabel, visitPips } from '$lib/bobs27/view'
  import Bobs27Pips from '$lib/components/bobs27/Bobs27Pips.svelte'
  import { targetLabel } from '$shared/bobs27'
  import ModeTiles from './ModeTiles.svelte'
  import ChartCard from './ChartCard.svelte'
  import LineChart from './LineChart.svelte'
  import ColumnChart from './ColumnChart.svelte'
  import LabelBars from './LabelBars.svelte'
  import InsightsCard from './InsightsCard.svelte'

  let { stats }: { stats: Bobs27Stats } = $props()

  const gameLabel = (step: number) => {
    const g = stats.scores.at(step - 1)
    return g ? `Game ${step} · ${dayMonth(new Date(g.finishedAt))}` : `Game ${step}`
  }
  const tones = $derived(doubleTones(stats))
  const rate = (d: Bobs27Stats['doubles'][number]) => (d.darts ? d.hits / d.darts : null)
  const column = (tone: string) => stats.doubles.map((d, i) => (tones[i] === tone ? rate(d) : null))
</script>

<ModeTiles tiles={bobs27Tiles(stats)} />

<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px]">
  <ChartCard title="Score per game" note="last {plural(stats.scores.length, 'game')}">
    {#if stats.scores.length < 2}
      <p class="text-label text-text-muted">Play a couple of games and the line shows your score in each.</p>
    {:else}
      <LineChart
        steps={stats.scores.map((_, i) => i + 1)}
        series={[{ key: 'score', label: 'Score', tone: 'accent', values: stats.scores.map(g => g.score) }]}
        format={scoreText}
        stepLabel={gameLabel}
        label="Your final score in each of your last games"
      />
    {/if}
  </ChartCard>

  <ChartCard title="Hit rate by double" note="share of darts that hit">
    {#if stats.doubles.length === 0}
      <p class="text-label text-text-muted">Throw at the doubles and your hit rate on each shows up here.</p>
    {:else}
      <!-- The first series' values are written over the columns: only the best double's -->
      <ColumnChart
        stacked
        categories={stats.doubles.map(d => shortLabel(d.target))}
        series={[
          { key: 'best', label: 'Best double', tone: 'accent', values: column('best') },
          { key: 'plain', label: 'Hit rate', tone: 'muted', values: column('plain') },
          { key: 'worst', label: 'Weakest double', tone: 'bad', values: column('worst') },
        ]}
        format={pct}
        label="How often your darts hit each double"
      />
    {/if}
  </ChartCard>

  <ChartCard title="Where your games end" note={plural(stats.games, 'game')}>
    <LabelBars items={endItems(stats)} label="Where your games ended" />
  </ChartCard>

  <ChartCard title="Your best game, double by double" note={stats.bestGame ? scoreText(stats.bestGame.score) : ''}>
    {#if !stats.bestGame}
      <p class="text-label text-text-muted">Finish a game and its doubles show up here.</p>
    {:else}
      <ol class="grid grid-cols-[repeat(auto-fill,minmax(40px,1fr))] gap-1.5" aria-label="Your best game, double by double">
        {#each stats.bestGame.rounds as r (r.target)}
          <li
            title="{targetLabel(r.target)}: {r.hits} of {r.darts}, {deltaText(r.delta)}"
            class="flex flex-col items-center gap-[5px] rounded-chip border border-surface-paused bg-surface-panel pt-[7px] pb-1.5"
          >
            <span class="font-display text-lg leading-none font-bold text-ink-2">{shortLabel(r.target)}</span>
            <Bobs27Pips pips={visitPips(r)} size="size-[5px]" />
            <span class="font-display text-small leading-none font-bold {r.delta > 0 ? 'text-accent' : 'text-live'}"
              >{deltaText(r.delta)}</span
            >
          </li>
        {/each}
      </ol>
      <p class="text-label text-text-muted">{bestGameLine(stats.bestGame)}</p>
    {/if}
  </ChartCard>

  <div class="flex flex-col md:col-span-2 xl:col-span-1 xl:col-start-3 xl:row-span-2 xl:row-start-1 [&>section]:grow">
    <InsightsCard insights={stats.insights} />
  </div>
</div>
