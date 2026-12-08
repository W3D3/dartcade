<!--
  Who took whose lives (Killer-Result, the details page): a row per player, a column per player, the
  lives the row took from the column; the diagonal, in red, is what a player lost to their own number.
-->
<script lang="ts">
  import type { Who } from '$lib/face'
  import Avatar from '$lib/components/Avatar.svelte'

  let { who, taken, order }: { who: Who[]; taken: readonly (readonly number[])[]; order: readonly number[] } = $props()
</script>

<section class="flex flex-col gap-3 rounded-popover border border-line-2 bg-surface-1 px-5 py-4" aria-label="Who took whose lives">
  <div class="flex flex-wrap items-baseline justify-between gap-2">
    <span class="text-small label-caps text-text-muted">Who took whose lives</span>
    <span class="text-caption text-text-dim">Row hit column · <span class="text-live-text">red</span> = own number</span>
  </div>
  <div class="overflow-x-auto">
    <table class="w-full border-collapse text-center">
      <thead>
        <tr>
          <th></th>
          {#each order as c (c)}
            <th scope="col" class="px-2 pb-2 text-small font-semibold text-ink-2">
              <span class="inline-flex items-center gap-2"><Avatar name={who[c].name} face={who[c].face} size={24} />{who[c].name}</span>
            </th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each order as r (r)}
          <tr class="border-t border-surface-chip">
            <th scope="row" class="py-2 pr-3 text-left text-small font-semibold text-ink-2">
              <span class="inline-flex items-center gap-2"><Avatar name={who[r].name} face={who[r].face} size={24} />{who[r].name}</span>
            </th>
            {#each order as c (c)}
              {@const n = taken[r]?.[c] ?? 0}
              <td class="py-2 font-display text-player-name font-bold {n === 0 ? 'text-line' : r === c ? 'text-live' : 'text-text'}"
                >{n === 0 ? '·' : n}</td
              >
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</section>
