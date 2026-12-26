<!--
  Where the game is: the 21 doubles, the ones played filled, the one on now in lime, the rest dashed.
  `bar`: the phone's thin progress bar.
-->
<script lang="ts">
  import type { Bobs27Game } from '$lib/api/game-ws'
  import { shortLabel } from '$lib/bobs27/view'

  let { game, bar = false }: { game: Bobs27Game; bar?: boolean } = $props()
  const state = (i: number) => (i + 1 < game.round ? 'done' : i + 1 === game.round ? 'now' : 'later')
  const label = $derived(`Round ${game.round} / ${game.targets.length}`)
</script>

{#if bar}
  <div class="shrink-0 flex gap-[2px]" role="img" aria-label="Round {game.round} of {game.targets.length}">
    {#each game.targets as _, i (i)}
      {@const s = state(i)}
      <span class="flex-1 h-[6px] rounded-[3px] {s === 'now' ? 'bg-accent' : s === 'done' ? 'bg-line-strong' : 'bg-surface-paused'}"></span>
    {/each}
  </div>
{:else}
  <div class="shrink-0 flex items-center gap-[14px]">
    <span class="text-caption label-caps text-text-muted whitespace-nowrap">{label}</span>
    <ol class="flex-1 grid gap-1" style:grid-template-columns="repeat({game.targets.length}, minmax(0, 1fr))" aria-label="Doubles">
      {#each game.targets as t, i (i)}
        {@const s = state(i)}
        <li
          aria-current={s === 'now' ? 'step' : undefined}
          class="h-[34px] box-border rounded-chip flex items-center justify-center font-display font-bold text-lg
                 {s === 'now'
            ? 'bg-accent text-accent-fg border border-accent'
            : s === 'done'
              ? 'bg-surface-panel border border-surface-paused text-text-dim'
              : 'border border-dashed border-line text-line-strong'}"
        >
          {shortLabel(t)}
        </li>
      {/each}
    </ol>
  </div>
{/if}
