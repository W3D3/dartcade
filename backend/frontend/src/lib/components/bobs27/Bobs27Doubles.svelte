<!--
  A player's doubles, D1 to the bull: each played one with its hits as pips and what it did to the
  score (+ in lime, − in red), the one on now outlined, the later ones dashed with what a hit is worth.
-->
<script lang="ts">
  import type { Bobs27Game } from '$lib/api/game-ws'
  import Bobs27Pips from './Bobs27Pips.svelte'
  import { deltaText, roundPips, visitPips, shortLabel, targetLabel, valueOf } from '$lib/bobs27/view'

  let { game, seat }: { game: Bobs27Game; seat: number } = $props()
  const visits = $derived(game.seats[seat].visits)
</script>

<section class="shrink-0 flex flex-col gap-[10px] px-[18px] py-4 card">
  <div class="flex items-baseline gap-3">
    <h2 class="text-body font-semibold">Doubles</h2>
    <span class="text-sm text-text-muted">3 darts each · a hit adds the double, no hit takes it off</span>
  </div>
  <ol
    class="grid gap-1"
    style:grid-template-columns="repeat({game.targets.length}, minmax(0, 1fr))"
    aria-label="Doubles D1 to {targetLabel(game.targets.at(-1) ?? 20)}"
  >
    {#each game.targets as t, i (i)}
      {@const v = visits.find(x => x.round === i + 1)}
      {@const now = !v && i + 1 === game.round && game.phase === 'game'}
      <li
        title="{targetLabel(t)}: {v ? `${deltaText(v.delta)}, ${v.hits} of ${v.darts}` : now ? 'now' : `worth ${valueOf(t)} a hit`}"
        class="flex flex-col items-center gap-[5px] pt-[7px] pb-[6px] rounded-key box-border
               {now
          ? 'bg-surface-picked border-2 border-accent'
          : v
            ? 'bg-surface-panel border border-surface-paused'
            : 'border border-dashed border-line'}"
      >
        <span class="font-display font-bold text-lg leading-none {now ? 'text-accent' : v ? 'text-ink-2' : 'text-line-strong'}"
          >{shortLabel(t)}</span
        >
        <Bobs27Pips pips={now ? roundPips(game, seat) : visitPips(v ?? { hits: 0, darts: 0 })} size="size-[5px]" />
        <span
          class="font-display font-bold text-small leading-none
                 {now ? 'text-accent' : v ? (v.delta > 0 ? 'text-accent' : 'text-live') : 'text-[#4a4d45]'}"
          >{now ? 'now' : v ? deltaText(v.delta) : valueOf(t)}</span
        >
      </li>
    {/each}
  </ol>
</section>
