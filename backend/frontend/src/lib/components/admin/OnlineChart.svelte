<script lang="ts">
  // The Users online line chart: the average per bucket (solid) and the peak (dashed), titled axes, an
  // exact-value tooltip on hover and Left/Right, and a click (or Enter) that hands the bucket to `onpick`.
  import { Chart, Spline, Tooltip } from 'layerchart/svg'
  import type { AnyScale, ChartState } from 'layerchart'
  import { createChartNav } from '$lib/details/chartNav.svelte'
  import { chartGrid, integerTicks } from '$lib/charts/grid'
  import { bucketName, bucketTick, formatCount, type Granularity } from '$lib/admin/activity'
  import { onlineSummary, type OnlineBucket } from '$lib/admin/activityOnline'

  type Row = { i: number; bucket: OnlineBucket; start: Date; avg: number; peak: number }
  type LineState = ChartState<Row, AnyScale<number, number>, AnyScale<number, number>>

  let { buckets, granularity, onpick }: { buckets: OnlineBucket[]; granularity: Granularity; onpick: (bucket: OnlineBucket) => void } =
    $props()

  const rows = $derived(
    buckets.map((bucket, i): Row => ({ i, bucket, start: new Date(bucket.at), avg: bucket.onlineAvg, peak: bucket.onlineMax })),
  )
  const xTitle = $derived({ day: 'Day (UTC)', week: 'Week (UTC, from Monday)', month: 'Month (UTC)' }[granularity])
  const yTicks = $derived(integerTicks(0, Math.max(1, ...buckets.map(b => b.onlineMax)), 5))
  const yMax = $derived(Math.max(1, yTicks.at(-1) ?? 1))

  let width = $state(0)
  // About 64 px per label keeps the dates apart on a phone
  const xTicks = $derived(integerTicks(0, Math.max(0, rows.length - 1), Math.max(2, Math.floor(width / 64))))
  const series = [
    { key: 'avg', label: 'Average', props: { style: 'stroke: var(--color-accent)', strokeWidth: 2.5 } },
    { key: 'peak', label: 'Peak', props: { style: 'stroke: var(--color-text-muted)', strokeWidth: 1.5, 'stroke-dasharray': '4 4' } },
  ]

  const describe = (r: Row): string => `${bucketName(r, granularity)}: ${onlineSummary(r.bucket)}`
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
    <li class="flex items-center gap-2"><span class="h-0.5 w-4 bg-accent"></span>Average</li>
    <li class="flex items-center gap-2"><span class="h-0 w-4 border-t-2 border-dashed border-text-muted"></span>Peak</li>
  </ul>
  <div class="h-60 w-full cursor-pointer md:h-72" bind:clientWidth={width}>
    <Chart
      ssr
      bind:context
      class="block size-full"
      role="img"
      aria-label="Users online per {granularity}, average and peak. Click a point for what is behind it."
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
      highlight={{ points: { r: 4, class: 'stroke-bg', strokeWidth: 2 }, lines: false }}
      tooltipContext={{ mode: 'quadtree', onclick: (_e: MouseEvent, { data }: { data: Row }) => onpick(data.bucket) }}
      props={{
        xAxis: {
          ticks: xTicks,
          format: (i: number) => (rows[i] ? bucketTick(rows[i], granularity) : ''),
          label: xTitle,
          labelPlacement: 'middle',
          tickMarks: false,
          classes: { tickLabel: 'fill-text-dim text-caption', label: 'fill-text-muted text-small' },
        },
        yAxis: {
          ticks: yTicks,
          format: (n: number) => formatCount(n),
          label: 'Users online',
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
