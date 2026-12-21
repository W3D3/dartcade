<script lang="ts">
  // The admin users page's growth line: the number of accounts at the end of each day, titled axes and an
  // exact-value tooltip on hover and Left/Right.
  import { Chart, Spline, Tooltip } from 'layerchart/svg'
  import type { AnyScale, ChartState } from 'layerchart'
  import { createChartNav } from '$lib/details/chartNav.svelte'
  import { chartGrid, integerTicks } from '$lib/charts/grid'
  import { HOVER_POINTS, type HoverSeries } from '$lib/charts/hover'
  import { bucketName, bucketTick, formatCount } from '$lib/admin/activity'

  type Row = { i: number; start: Date; total: number }
  type LineState = ChartState<Row, AnyScale<number, number>, AnyScale<number, number>>

  let { points }: { points: { day: Date; total: number }[] } = $props()

  const rows = $derived(points.map(({ day, total }, i): Row => ({ i, start: day, total })))
  const lo = $derived(Math.min(...points.map(p => p.total)))
  const hi = $derived(Math.max(lo + 1, ...points.map(p => p.total)))
  // From the range's lowest count, not zero: the climb is what the chart is for
  const yTicks = $derived(integerTicks(lo, hi, 5))
  const yDomain = $derived([lo, hi])
  const series: HoverSeries[] = [{ key: 'total', color: 'var(--color-accent)' }]

  let width = $state(0)
  // About 64 px per label keeps the dates apart on a phone
  const xTicks = $derived(integerTicks(0, Math.max(0, rows.length - 1), Math.max(2, Math.floor(width / 64))))

  const describe = (r: Row): string => `${bucketName(r, 'day')}: ${formatCount(r.total)} accounts`
  let context = $state<LineState | undefined>()
  const nav = createChartNav(
    () => rows.map(point => ({ seriesKey: null, point })),
    describe,
    () => context,
  )
</script>

<div class="h-56 w-full md:h-64" bind:clientWidth={width}>
  <Chart
    ssr
    bind:context
    class="block size-full"
    role="img"
    aria-label="Accounts at the end of each day"
    tabindex={0}
    onkeydown={nav.onkeydown}
    onblur={nav.blur}
    data={rows}
    x="i"
    {series}
    xDomain={[0, Math.max(1, rows.length - 1)]}
    {yDomain}
    yNice={false}
    padding={{ left: 62, right: 14, top: 12, bottom: 56 }}
    axis
    grid={chartGrid(xTicks, { class: 'stroke-surface-paused', strokeWidth: 1, yTicks })}
    rule={false}
    highlight={HOVER_POINTS}
    tooltipContext={{ mode: 'quadtree' }}
    props={{
      xAxis: {
        ticks: xTicks,
        format: (i: number) => (rows[i] ? bucketTick(rows[i], 'day') : ''),
        label: 'Day (UTC)',
        labelPlacement: 'middle',
        tickMarks: false,
        classes: { tickLabel: 'fill-text-dim text-caption', label: 'fill-text-muted text-small' },
      },
      yAxis: {
        ticks: yTicks,
        format: (n: number) => formatCount(n),
        label: 'Accounts',
        labelPlacement: 'middle',
        tickMarks: false,
        classes: { tickLabel: 'fill-text-dim text-caption', label: 'fill-text-muted text-small' },
      },
    }}
  >
    {#snippet marks()}
      <Spline seriesKey="total" style="stroke: var(--color-accent)" strokeWidth={2.5} />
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
<span class="sr-only" role="status" aria-live="polite">{nav.liveText}</span>
