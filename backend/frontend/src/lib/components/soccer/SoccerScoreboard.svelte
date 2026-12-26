<!--
  The phone's scoreboard: both sides with the score between them, the ball chip on the side that has
  it ("needs a bull" on the other), then a row of balls per side up to the target.
-->
<script lang="ts">
  import type { SoccerGame } from '$lib/api/game-ws'
  import type { Who } from '$lib/face'
  import Avatar from '$lib/components/Avatar.svelte'
  import SoccerBall from '$lib/components/soccer/SoccerBall.svelte'
  import SoccerGoals from '$lib/components/soccer/SoccerGoals.svelte'

  let { game, who }: { game: SoccerGame; who: [Who, Who] } = $props()
  const thrower = $derived(game.teamOf[game.currentPlayer])
  const label = $derived(`${who[0].name} ${game.goals[0]}, ${who[1].name} ${game.goals[1]}`)
</script>

{#snippet state(side: number)}
  {#if game.ball === side}
    <span
      class="self-start h-[26px] px-[10px] inline-flex items-center gap-[6px] rounded-full bg-accent-tint text-accent text-caption font-bold label-caps"
      ><SoccerBall size={14} />Ball</span
    >
  {:else}
    <span class="text-caption text-text-muted {side === 1 ? 'self-end' : ''}">needs a bull</span>
  {/if}
{/snippet}

<section
  aria-label={label}
  class="shrink-0 grid grid-cols-[1fr_auto_1fr] items-center gap-2 p-[14px] rounded-popover bg-surface-active border-2 {game.phase ===
  'game'
    ? 'border-accent'
    : 'border-line-2'}"
>
  {#each [0, 1] as side (side)}
    <div class="flex flex-col gap-[6px] min-w-0 {side === 1 ? 'items-end col-start-3' : ''}">
      <span class="flex items-center gap-[6px] min-w-0 {side === 1 ? 'flex-row-reverse' : ''}">
        <Avatar name={who[side].name} face={who[side].face} size={26} />
        <span class="text-body font-semibold truncate {side === thrower ? '' : 'text-ink-2'}">{who[side].name}</span>
      </span>
      {@render state(side)}
    </div>
  {/each}
  <span class="col-start-2 row-start-1 font-display font-bold text-7xl leading-[0.85] whitespace-nowrap"
    >{game.goals[0]}<span class="text-line-chip text-[0.6em] align-[0.25em]"> – </span><span class="text-ink-2">{game.goals[1]}</span></span
  >
</section>

<div class="shrink-0 flex flex-col gap-[6px] px-3 py-[10px] rounded-lg card" aria-hidden="true">
  {#each [0, 1] as side (side)}
    <div class="flex items-center gap-2">
      <span class="w-[62px] text-caption truncate {side === 0 ? 'text-ink-2' : 'text-text-muted'}">{who[side].name}</span>
      <SoccerGoals goals={game.goals[side]} target={game.cfg.goals} {side} size={18} />
    </div>
  {/each}
</div>
