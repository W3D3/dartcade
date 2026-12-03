<script lang="ts">
  // The party's turn order: small numbered class-icon circles, closest dart to the bull first (the map
  // vote sets it). Shown in the party panel and the vote.
  import type { DungeonGame } from '$lib/api/game-ws'
  import { classOf, CLASS_COLOR, turnOrder } from '$lib/dungeon/view'
  import PixelSprite from './PixelSprite.svelte'

  let { game, names, hint = true }: { game: DungeonGame; names: string[]; hint?: boolean } = $props()
  const order = $derived(turnOrder(game))
</script>

{#if order.length > 1}
  <div class="flex flex-col gap-1" data-testid="turn-order">
    <span class="flex items-center gap-2">
      <span class="font-display text-sm font-bold uppercase text-dg-muted">Turn order</span>
      <ol class="flex gap-1.5 p-0" aria-label="Turn order">
        {#each order as seat, i (seat)}
          {@const c = classOf(game.heroes[seat])}
          <li
            class="relative flex size-8 items-center justify-center rounded-full border-2 bg-dg-bg"
            style:border-color={c ? CLASS_COLOR[c] : undefined}
            title="{i + 1}. {names[seat]}"
            aria-label="{i + 1}: {names[seat]}"
            data-testid="turn-order-seat"
          >
            {#if c}<PixelSprite id={c} scale={1.2} />{/if}
            <span
              class="absolute -top-1.5 -left-1.5 flex size-4 items-center justify-center rounded-full bg-dg-gold font-display text-xs leading-none font-bold text-dg-bg"
              >{i + 1}</span
            >
          </li>
        {/each}
      </ol>
    </span>
    {#if hint}<span class="text-xs text-dg-muted">Closest to the bull throws first</span>{/if}
  </div>
{/if}
