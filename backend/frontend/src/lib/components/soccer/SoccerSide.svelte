<!--
  One side of Dart Soccer (a player, or a team) as a stacked row beside the board: the name with its pill and the ball chip, the goals big, a ball per goal up to the target, and the
  side's numbers: this or the last turn, possession and the goal rate (for the side without the ball
  its ball wins instead while it throws).
-->
<script lang="ts">
  import type { Who } from '$lib/face'
  import type { SoccerGame } from '$lib/api/game-ws'
  import RowShell from '$lib/components/RowShell.svelte'
  import SoccerBall from '$lib/components/soccer/SoccerBall.svelte'
  import SoccerGoals from '$lib/components/soccer/SoccerGoals.svelte'
  import SoccerDoubles from '$lib/components/soccer/SoccerDoubles.svelte'
  import { plural } from '$lib/fmt'
  import { pct, turnResult, turnTrail } from '$lib/soccer/view'

  let { game, side, who, active, upNext }: { game: SoccerGame; side: number; who: Who; active: boolean; upNext: boolean } = $props()

  const stats = $derived(game.sides[side])
  const goals = $derived(game.goals[side])
  const hasBall = $derived(game.ball === side)
  const last = $derived(game.turns.findLast(t => t.side === side) ?? null)
  // The thrower's open darts, else the side's last turn
  const shown = $derived(active ? game.darts : (last?.darts ?? []))
  const trail = $derived(turnTrail(shown))
  const pill = $derived(active ? 'throwing' : upNext ? 'up-next' : null)
  const label = $derived(`${who.name}, ${plural(goals, 'goal')}${hasBall ? ', has the ball' : ''}`)
  // "back" only for a side that has held the ball before
  const hadBall = $derived(game.turns.some(t => t.ballAfter === side))
  const stateLine = $derived(game.phase !== 'game' || hasBall ? null : `Needs a bull to win the ball${hadBall ? ' back' : ''}`)
</script>

{#snippet chip()}
  {#if hasBall}
    <span
      class="h-[26px] px-[10px] inline-flex items-center gap-[6px] rounded-full bg-accent-tint text-accent text-caption font-bold label-caps"
      ><SoccerBall size={14} />Has the ball</span
    >
  {:else if active && game.phase === 'game'}
    <span
      class="h-[26px] px-[10px] inline-flex items-center rounded-full border border-line-chip text-text-muted text-caption font-bold label-caps"
      >Defending</span
    >
  {/if}
{/snippet}

{#snippet number(title: string, value: string, sub: string, lit = false)}
  <span class="flex flex-col gap-1 min-w-0">
    <span class="text-caption label-caps text-text-muted truncate">{title}</span>
    <span class="font-display font-bold leading-none whitespace-nowrap {active ? 'text-3xl' : 'text-2xl'} {lit ? 'text-accent' : ''}"
      >{value}</span
    >
    <span class="text-small text-text-dim truncate">{sub}</span>
  </span>
{/snippet}

{#snippet numbers()}
  <div class="grid grid-cols-3 gap-4 min-w-0">
    {@render number(
      active ? 'This turn' : 'Last turn',
      active && shown.length === 0 ? '—' : turnResult(shown),
      trail || (active ? `dart ${shown.length + 1}${hasBall ? '' : ' · needs a bull'}` : '—'),
      active && shown.some(d => d.outcome === 'goal' || d.outcome === 'ball'),
    )}
    {@render number('Possession', pct(stats.turnsWithBall, stats.turns), `${stats.turnsWithBall} of ${plural(stats.turns, 'turn')}`)}
    {#if active && !hasBall}
      {@render number(
        'Ball wins',
        String(stats.ballWins),
        `${plural(stats.ballWins - stats.bullseyeWins, 'bull')} · ${stats.bullseyeWins} bullseye`,
      )}
    {:else}
      {@render number('Goal rate', pct(stats.goals, stats.shots), `${stats.goals} of ${plural(stats.shots, 'dart')} with the ball`)}
    {/if}
  </div>
{/snippet}

<RowShell {who} {active} {pill} {label} badge={chip} class="py-4 grid-cols-[minmax(0,200px)_auto_minmax(0,1fr)]">
  <span
    class="font-display font-bold leading-[0.85] tracking-hero {active
      ? 'text-6xl lg:text-8xl xl:text-9xl'
      : 'text-5xl lg:text-7xl xl:text-8xl text-ink-2'}">{goals}</span
  >
  <div class="flex flex-col gap-[14px] min-w-0">
    <SoccerGoals {goals} target={game.cfg.goals} {side} size={active ? 28 : 24} />
    {@render numbers()}
    {#if game.cfg.unique}<SoccerDoubles scored={game.scored[side]} {side} />{/if}
    {#if stateLine && !active}<span class="text-small text-text-muted">{stateLine}</span>{/if}
  </div>
</RowShell>
