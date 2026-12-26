<!--
  Score after each double: one line per player over the rounds, the first solid lime with a dot where
  it ends, the others dashed and grey; 0 (out) dashed. `now` shades the round on now; `ends` labels
  each line's last point with its name and score (the details page's score race).
-->
<script lang="ts">
  import { Chart, Spline, Text } from 'layerchart/svg'
  import type { AnyScale, ChartState } from 'layerchart'
  import { scaled } from '$lib/stats/chart'
  import { chartGrid } from '$lib/charts/grid'
  import { scoreText, shortLabel } from '$lib/bobs27/view'

  export type ScoreLine = { key: string; label: string; scores: number[]; tone: 'lead' | 'best' | 'other' }
  type Row = { round: number } & Record<string, number | null>
  type ScoreState = ChartState<Row, AnyScale<number, number>, AnyScale<number, number>>

  let {
    targets,
    lines,
    label,
    now = null,
    ends = false,
    tick = (t: number, i: number) => (i % 2 === 0 || t === 25 ? shortLabel(t) : ''),
    class: className = 'h-[260px]',
  }: {
    targets: number[]
    lines: ScoreLine[]
    label: string
    now?: number | null
    ends?: boolean
    tick?: (target: number, index: number) => string
    class?: string
  } = $props()

  const rounds = $derived(targets.map((_, i) => i + 1))
  const rows = $derived(
    rounds.map((round): Row => ({ round, ...Object.fromEntries(lines.map(l => [l.key, l.scores[round - 1] ?? null])) })),
  )
  const values = $derived([0, ...lines.flatMap(l => l.scores)])
  const lo = $derived(Math.min(...values))
  const hi = $derived(Math.max(100, ...values))
  type End = { key: string; x: number; y: number; labelY: number; text: string; lead: boolean }
  const endsOf = (context: ScoreState, which: ScoreLine[]): End[] =>
    which
      .filter(l => l.scores.length > 0)
      .map(l => {
        const y = scaled(context.yScale, l.scores[l.scores.length - 1])
        return {
          key: l.key,
          x: scaled(context.xScale, l.scores.length),
          y,
          labelY: y,
          text: `${l.label} · ${scoreText(l.scores[l.scores.length - 1])}`,
          lead: l.tone === 'lead',
        }
      })
  const leadEnd = (context: ScoreState) =>
    endsOf(
      context,
      lines.filter(l => l.tone === 'lead'),
    )
  // Labels at least a line apart, top to bottom, so players ending on similar scores stay readable
  function dodged(context: ScoreState): End[] {
    const out = endsOf(context, lines).sort((a, b) => a.y - b.y)
    out.forEach((e, i) => {
      if (i > 0) e.labelY = Math.max(e.y, out[i - 1].labelY + 14)
    })
    return out
  }
  const STROKE = { lead: 'stroke-accent', best: 'stroke-ink-2', other: 'stroke-text-dim' } as const
  const series = $derived(
    lines.map(l => ({
      key: l.key,
      label: l.label,
      props: {
        class: STROKE[l.tone],
        strokeWidth: l.tone === 'lead' ? 2.6 : 1.8,
        'stroke-dasharray': l.tone === 'lead' ? undefined : '5 4',
      },
    })),
  )
</script>

<div class="w-full {className}">
  <Chart
    ssr
    class="block size-full"
    role="img"
    aria-label={label}
    data={rows}
    x="round"
    {series}
    valueAxis="y"
    xDomain={[1, rounds.length]}
    yDomain={[lo - (hi - lo) * 0.05, hi * 1.05]}
    padding={{ left: 36, right: ends ? 110 : 12, top: 10, bottom: 22 }}
    axis
    grid={chartGrid([], { class: 'stroke-surface-paused', strokeWidth: 1 })}
    rule={false}
    props={{
      xAxis: {
        ticks: rounds,
        format: (r: number) => tick(targets[r - 1], r - 1),
        tickMarks: false,
        classes: { tickLabel: 'fill-text-dim text-xs font-mono' },
      },
      yAxis: { ticks: 5, tickMarks: false, classes: { tickLabel: 'fill-text-dim text-xs font-mono' } },
    }}
  >
    {#snippet belowMarks({ context }: { context: ScoreState })}
      {#if now !== null}
        {@const x = scaled(context.xScale, now)}
        <rect x={x - 14} y={0} width={28} height={context.height} rx="6" class="fill-accent/8" />
      {/if}
      <line
        x1={0}
        x2={context.width}
        y1={scaled(context.yScale, 0)}
        y2={scaled(context.yScale, 0)}
        class="stroke-line-chip"
        stroke-dasharray="4 3"
      />
    {/snippet}
    {#snippet marks({ context }: { context: ScoreState })}
      {#each context.series.visibleSeries as s (s.key)}<Spline seriesKey={s.key} />{/each}
    {/snippet}
    {#snippet aboveMarks({ context }: { context: ScoreState })}
      {#each ends ? dodged(context) : leadEnd(context) as e (e.key)}
        <circle cx={e.x} cy={e.y} r={e.lead ? 4.5 : 3} class={e.lead ? 'fill-accent' : 'fill-text-dim'} />
        {#if ends}
          <Text
            x={e.x + 8}
            y={e.labelY}
            verticalAnchor="middle"
            value={e.text}
            class="text-caption {e.lead ? 'fill-text font-bold' : 'fill-text-muted'}"
          />
        {/if}
      {/each}
    {/snippet}
  </Chart>
</div>
