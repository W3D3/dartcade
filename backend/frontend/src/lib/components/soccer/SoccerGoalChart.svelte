<!--
  Goal by goal (Soccer-Details): each side's goals against the turns, one stepped line per side, the
  highlighted side (you, or the winner) solid lime with a dot on every goal, the other grey and dashed.
  Built from the low-level `Chart` + `Spline`, like RaceChart (the LineChart preset recurses under SSR).
-->
<script lang="ts">
  import { Chart, Spline } from 'layerchart/svg'
  import { curveStepAfter } from 'd3-shape'
  import type { ChartState, AnyScale } from 'layerchart'
  import type { SoccerTurn } from '$shared/soccer'
  import { chartGrid, integerTicks, xPositions } from '$lib/charts/grid'
  import { goalsOf } from '$lib/soccer/view'

  type GoalPoint = { turn: number; goals: number; goal: boolean }
  type GoalScale = AnyScale<number, number>

  let { turns, lead, names }: { turns: readonly SoccerTurn[]; lead: number; names: [string, string] } = $props()
  const goals = $derived(goalsOf(turns))
  const lineOf = (side: number): GoalPoint[] => {
    let n = 0
    const points: GoalPoint[] = [{ turn: 0, goals: 0, goal: false }]
    for (const g of goals) if (g.side === side) points.push({ turn: g.turn, goals: ++n, goal: true })
    points.push({ turn: turns.length, goals: n, goal: false })
    return points
  }
  const lines = $derived([0, 1].map(lineOf))
  const top = $derived(Math.max(1, ...lines.map(l => l.at(-1)?.goals ?? 0)))
  const style = (side: number) =>
    side === lead
      ? { style: 'stroke: var(--color-accent)', strokeWidth: 2.5 }
      : { style: 'stroke: var(--color-ink-3)', strokeWidth: 2, 'stroke-dasharray': '6 4' }
  const series = $derived([0, 1].map(side => ({ key: String(side), data: lines[side], color: '', props: style(side) })))
  const rules = $derived(xPositions(goals.map(g => g.turn)))
  const tickLabel = 'fill-text-dim font-mono text-caption'
  const summary = $derived(
    `${names[0]} ${lines[0].at(-1)?.goals ?? 0}, ${names[1]} ${lines[1].at(-1)?.goals ?? 0} goals over ${turns.length} turns`,
  )
</script>

<div class="h-[200px] md:h-[240px]">
  <Chart
    ssr
    class="block size-full"
    role="img"
    aria-label={summary}
    {series}
    x="turn"
    y="goals"
    valueAxis="y"
    xDomain={[0, Math.max(1, turns.length)]}
    yDomain={[0, top]}
    xNice={false}
    yNice={false}
    padding={{ left: 32, right: 12, top: 12, bottom: 28 }}
    axis
    grid={chartGrid(rules, { class: 'stroke-line', strokeWidth: 1, yTicks: integerTicks(0, top, 6) })}
    rule={false}
    props={{
      xAxis: { ticks: integerTicks(0, turns.length, 10), tickMarks: false, classes: { tickLabel } },
      yAxis: { ticks: integerTicks(0, top, 6), tickMarks: false, classes: { tickLabel } },
    }}
  >
    {#snippet marks({ context }: { context: ChartState<GoalPoint, GoalScale, GoalScale> })}
      {#each [...context.series.visibleSeries].sort((a, b) => Number(a.key === String(lead)) - Number(b.key === String(lead))) as s (s.key)}
        <Spline seriesKey={s.key} curve={curveStepAfter} />
      {/each}
    {/snippet}
    {#snippet aboveMarks({ context }: { context: ChartState<GoalPoint, GoalScale, GoalScale> })}
      {#each lines[lead].filter(p => p.goal) as p (`${p.turn}-${p.goals}`)}
        <circle
          cx={context.xScale(p.turn)}
          cy={context.yScale(p.goals)}
          r="3.5"
          class="fill-accent stroke-surface-panel"
          stroke-width="2"
        />
      {/each}
    {/snippet}
  </Chart>
</div>
