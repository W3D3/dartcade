<script lang="ts">
  // Dart Soccer on the details page (Soccer-Details): goal by goal with who had the ball, and where
  // the highlighted side's goals went in (the doubles lit by how often they scored, the bull ring
  // when it won the ball), with its top doubles and ball wins.
  import type { GameDetail } from '$lib/api'
  import DartBoard from '$lib/components/DartBoard.svelte'
  import SoccerGoalChart from '$lib/components/soccer/SoccerGoalChart.svelte'
  import SoccerStrip from '$lib/components/soccer/SoccerStrip.svelte'
  import { HALF, R, SEGS, sectorPath, segAngle } from '$shared/board'
  import { soccerStats } from '$shared/soccer'
  import { highlightDefault } from '$lib/details/page'
  import { dartName, goalsOf, sideSeats } from '$lib/soccer/view'
  import { plural } from '$lib/fmt'

  let { detail }: { detail: GameDetail } = $props()
  const s = $derived(detail.detail.mode === 'soccer' ? detail.detail : null)
  const nameOf = (seat: number) => detail.game.players.find(p => p.seat === seat)?.name ?? ''
  const names = $derived.by((): [string, string] => {
    if (!s) return ['', '']
    if (s.teams) return [s.teams[0].name, s.teams[1].name]
    const [a, b] = sideSeats(s.teamOf)
    return [nameOf(a[0]), nameOf(b[0])]
  })
  const lead = $derived(s ? (s.teamOf[highlightDefault(detail)] ?? 0) : 0)
  const mine = $derived(s ? goalsOf(s.turns).filter(g => g.side === lead) : [])
  const stats = $derived(s ? soccerStats(s.turns, lead) : null)
  const byDouble = $derived(
    [...mine.reduce((m, g) => m.set(g.label, (m.get(g.label) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]),
  )
  const most = $derived(Math.max(1, ...byDouble.map(([, n]) => n)))
  const at = (label: string) => segAngle(SEGS.indexOf(Number(label.slice(1))))
</script>

{#snippet goalsBoard()}
  {#each byDouble as [label, n] (label)}
    {#if label === 'D25'}
      <circle r={R.bull50} fill="var(--color-accent)" opacity={0.4 + (0.6 * n) / most} />
    {:else}
      <path d={sectorPath(R.so, R.db, at(label) + HALF, at(label) - HALF)} fill="var(--color-accent)" opacity={0.4 + (0.6 * n) / most} />
    {/if}
  {/each}
  {#if stats?.ballWins}
    <circle r={(R.bull50 + R.bull25) / 2} fill="none" stroke="var(--color-text)" stroke-width={R.bull25 - R.bull50} opacity="0.7" />
  {/if}
{/snippet}

{#if s && stats}
  <section aria-label="Goal by goal" class="flex flex-col gap-3 min-w-0 box-border p-4 md:p-6 card">
    <h2 class="font-display font-bold text-2xl md:text-card-title leading-none uppercase">Goal by goal</h2>
    <p class="text-small text-text-muted">
      Goals over {plural(s.turns.length, 'turn')} · the strip shows who had the ball, dots are goals · {names[lead]}'s line in lime
    </p>
    <SoccerGoalChart turns={s.turns} {lead} {names} />
    <SoccerStrip turns={s.turns} {names} />
  </section>

  <section aria-label="Where {names[lead]}'s goals went in" class="flex flex-col gap-3 min-w-0 box-border p-4 md:p-6 card">
    <h2 class="font-display font-bold text-2xl md:text-card-title leading-none uppercase">{names[lead]}'s goals</h2>
    <p class="text-small text-text-muted">Lime: goals on the doubles · white: bulls that won the ball</p>
    <div class="flex flex-col md:flex-row gap-6 items-center">
      <div class="w-[240px] max-w-full aspect-square shrink-0"><DartBoard dim underlay={goalsBoard} /></div>
      <div class="flex flex-col gap-2 min-w-0 w-full">
        <span class="text-caption label-caps text-text-muted">Top doubles</span>
        {#each byDouble.slice(0, 5) as [label, n] (label)}
          <div class="flex items-center gap-3">
            <span class="w-20 font-display font-bold text-xl">{dartName(label)}</span>
            <span class="h-2 rounded-full bg-accent" style:width="{(n / most) * 60}%"></span>
            <span class="ml-auto font-display font-bold text-xl">{n}</span>
          </div>
        {:else}
          <span class="text-small text-text-dim">No goals</span>
        {/each}
        <span class="mt-2 text-small text-text-muted"
          >{plural(stats.ballWins, 'ball win')}: {stats.ballWins - stats.bullseyeWins} bull, {stats.bullseyeWins} bullseye</span
        >
      </div>
    </div>
  </section>
{/if}
