<!--
  Match so far: one cell per turn, in the colour of the side that had the ball after it (empty while
  nobody had it), with a ball for each goal scored in it. The cells after the last turn wait empty.
-->
<script lang="ts">
  import type { SoccerTurn } from '$shared/soccer'
  import SoccerBall from '$lib/components/soccer/SoccerBall.svelte'

  let { turns, names }: { turns: readonly SoccerTurn[]; names: [string, string] } = $props()
  // Room for a game of this length, so the strip doesn't reflow every turn
  const MIN_CELLS = 34
  const empty = $derived(Math.max(1, MIN_CELLS - turns.length))
  const tint = (side: number | null) => (side === 0 ? 'bg-accent text-accent-fg' : side === 1 ? 'bg-ink-2 text-bg' : 'bg-surface-chip')
</script>

<section aria-label="Match so far" class="shrink-0 flex flex-col gap-[10px] px-[18px] py-4 card">
  <div class="flex items-center gap-3 flex-wrap">
    <h2 class="text-small label-caps text-text-muted font-semibold">Match so far</h2>
    <span class="ml-auto flex items-center gap-4 text-caption text-text-dim">
      <span class="flex items-center gap-[6px]"><span class="size-[10px] rounded-[3px] bg-accent"></span>{names[0]}’s ball</span>
      <span class="flex items-center gap-[6px]"><span class="size-[10px] rounded-[3px] bg-ink-2"></span>{names[1]}’s ball</span>
      <span class="flex items-center gap-[6px]"><SoccerBall size={12} class="text-text" />Goal</span>
    </span>
  </div>
  <div class="flex gap-[3px] h-8">
    {#each turns as t, i (i)}
      {@const goals = t.darts.filter(d => d.outcome === 'goal').length}
      <span
        title="Turn {i + 1}"
        class="flex-1 min-w-[6px] rounded-[4px] flex flex-col items-center justify-center gap-px {tint(t.ballAfter)}"
      >
        {#each { length: goals }, g (g)}<SoccerBall size={10} />{/each}
      </span>
    {/each}
    {#each { length: empty }, i (i)}<span class="flex-1 min-w-[6px] rounded-[4px] border border-dashed border-line-dashed"></span>{/each}
  </div>
</section>
