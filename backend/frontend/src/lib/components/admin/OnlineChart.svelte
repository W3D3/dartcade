<script lang="ts">
  // The Users online line chart: per bucket the most accounts online (grey) and the most in a running game
  // (accent), a legend whose items hide and show a line, titled axes, an exact-value tooltip on hover and
  // Left/Right, and a click (or Enter) that hands the bucket to `onpick`.
  import { Chart, Spline, Tooltip } from 'layerchart/svg'
  import type { AnyScale, ChartState } from 'layerchart'
  import { createChartNav } from '$lib/details/chartNav.svelte'
  import { chartGrid, integerTicks } from '$lib/charts/grid'
  import { HOVER_POINTS, type HoverSeries } from '$lib/charts/hover'
  import { formatCount } from '$lib/admin/activity'
  import { onlineName, onlineSummary, onlineTick, type OnlineBucket, type OnlineGranularity } from '$lib/admin/activityOnline'

  type Row = { i: number; bucket: OnlineBucket; start: Date; online: number; playing: number }
  type LineState = ChartState<Row, AnyScale<number, number>, AnyScale<number, number>>

  let {
    buckets,
    granularity,
    onpick,
  }: { buckets: OnlineBucket[]; granularity: OnlineGranularity; onpick: (bucket: OnlineBucket) => void } = $props()

  const rows = $derived(
    buckets.map((bucket, i): Row => ({ i, bucket, start: new Date(bucket.at), online: bucket.onlineMax, playing: bucket.inGameMax })),
  )
  const xTitle = $derived(
    { hour: 'Hour (your time)', day: 'Day (UTC)', week: 'Week (UTC, from Monday)', month: 'Month (UTC)' }[granularity],
  )
  const LINES = [
    {
      key: 'online',
      label: 'Online',
      field: 'onlineMax',
      swatch: 'bg-text-muted',
      color: 'var(--color-text-muted)',
      props: { style: 'stroke: var(--color-text-muted)', strokeWidth: 2 },
    },
    {
      key: 'playing',
      label: 'Playing',
      field: 'inGameMax',
      swatch: 'bg-accent',
      color: 'var(--color-accent)',
      props: { style: 'stroke: var(--color-accent)', strokeWidth: 2.5 },
    },
  ] as const
  let hidden = $state<string[]>([])
  const shown = $derived(LINES.filter(l => !hidden.includes(l.key)))
  function toggle(key: string): void {
    // The last line stays: a chart with none says nothing
    hidden = hidden.includes(key) ? hidden.filter(k => k !== key) : hidden.length < LINES.length - 1 ? [...hidden, key] : hidden
  }
  const yTicks = $derived(integerTicks(0, Math.max(1, ...buckets.flatMap(b => shown.map(l => b[l.field]))), 5))
  const yMax = $derived(Math.max(1, yTicks.at(-1) ?? 1))

  let width = $state(0)
  // About 64 px per date label keeps them apart on a phone; an hour's label is longer
  const xTicks = $derived(
    integerTicks(0, Math.max(0, rows.length - 1), Math.max(2, Math.floor(width / (granularity === 'hour' ? 96 : 64)))),
  )
  const series = $derived(shown.map(({ key, label, color, props }): HoverSeries => ({ key, label, color, props })))

  const describe = (r: Row): string => `${onlineName(r.start, granularity)}: ${onlineSummary(r.bucket)}`
  let context = $state<LineState | undefined>()
  const nav = createChartNav(
    () => rows.map(point => ({ seriesKey: null, point })),
    describe,
    () => context,
  )
  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter') {
      const shown = rows.find(r => r === context?.tooltip.data)
      if (shown) onpick(shown.bucket)
      return
    }
    nav.onkeydown(e)
  }
</script>

<div class="flex flex-col gap-2">
  <ul class="flex flex-wrap gap-x-4 gap-y-1 text-small text-text-muted" aria-label="Legend">
    {#each LINES as l (l.key)}
      <li>
        <button
          type="button"
          class="flex items-center gap-2 rounded-card py-1 {hidden.includes(l.key) ? 'opacity-50 line-through' : ''}"
          aria-pressed={!hidden.includes(l.key)}
          onclick={() => toggle(l.key)}
        >
          <span class="h-0.5 w-4 {l.swatch}"></span>{l.label}
        </button>
      </li>
    {/each}
    <li class="ml-auto">Most at once per {granularity}</li>
  </ul>
  <div class="h-60 w-full cursor-pointer md:h-72" bind:clientWidth={width}>
    <Chart
      ssr
      bind:context
      class="block size-full"
      role="img"
      aria-label="Users online and playing per {granularity}, the most at once. Click a point for what is behind it."
      tabindex={0}
      {onkeydown}
      onblur={nav.blur}
      data={rows}
      x="i"
      {series}
      valueAxis="y"
      xDomain={[0, Math.max(1, rows.length - 1)]}
      yDomain={[0, yMax]}
      yNice={false}
      padding={{ left: 62, right: 14, top: 12, bottom: 56 }}
      axis
      grid={chartGrid(xTicks, { class: 'stroke-surface-paused', strokeWidth: 1, yTicks })}
      rule={false}
      highlight={HOVER_POINTS}
      tooltipContext={{ mode: 'quadtree', onclick: (_e: MouseEvent, { data }: { data: Row }) => onpick(data.bucket) }}
      props={{
        xAxis: {
          ticks: xTicks,
          format: (i: number) => (rows[i] ? onlineTick(rows[i].start, granularity) : ''),
          label: xTitle,
          labelPlacement: 'middle',
          tickMarks: false,
          classes: { tickLabel: 'fill-text-dim text-caption', label: 'fill-text-muted text-small' },
        },
        yAxis: {
          ticks: yTicks,
          format: (n: number) => formatCount(n),
          label: 'Users',
          labelPlacement: 'middle',
          tickMarks: false,
          classes: { tickLabel: 'fill-text-dim text-caption', label: 'fill-text-muted text-small' },
        },
      }}
    >
      {#snippet marks({ context }: { context: LineState })}
        {#each context.series.visibleSeries as s (s.key)}
          <Spline seriesKey={s.key} />
        {/each}
      {/snippet}
      {#snippet tooltip({ context }: { context: LineState })}
        <Tooltip.Root variant="none" {context}>
          {#snippet children({ data }: { data: Row })}
            <div class="chart-tooltip">{describe(data)}</div>
          {/snippet}
        </Tooltip.Root>
      {/snippet}
    </Chart>
  </div>
</div>
<span class="sr-only" role="status" aria-live="polite">{nav.liveText}</span>
