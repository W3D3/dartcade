<script lang="ts">
  // What the board's marks mean for the front enemy, from its live defences: only the kinds it has now.
  import { MARK_FACTOR, MARK_LINE as LINE, type Mark } from '$lib/dungeon/defenceMarks'
  import { spotsText } from '$lib/dungeon/battle'
  import type { DungeonEnemy } from '$lib/api/game-ws'

  let { enemy }: { enemy: Pick<DungeonEnemy, 'weak' | 'resist' | 'immune'> } = $props()
  const WORD: Record<Mark, string> = { weak: 'Weak', resist: 'Strong', immune: 'Immune' }
  const times = (n: number) => (n === 0.5 ? '×½' : `×${n}`)
  const chips = $derived(
    (
      [
        ['weak', enemy.weak],
        ['resist', enemy.resist],
        ['immune', enemy.immune],
      ] as const
    ).filter(([, spots]) => spots.length),
  )
</script>

{#if chips.length}
  <ul class="flex flex-wrap items-center gap-x-4 gap-y-1.5 p-0 text-sm text-dg-muted" aria-label="Board marks" data-testid="defence-legend">
    {#each chips as [mark, spots] (mark)}
      <li class="inline-flex items-center gap-2" title="{WORD[mark]}: {times(MARK_FACTOR[mark])} damage on {spotsText(spots)}">
        {#if mark === 'immune'}
          <span
            class="size-4 shrink-0 rounded-sm border border-dg-line"
            style="background: repeating-linear-gradient(45deg, #14101a 0 3px, #8a8098 3px 4px)"
            aria-hidden="true"
          ></span>
        {:else}
          <span class="size-4 shrink-0 rounded-sm border-2" style:border-color={LINE[mark]} aria-hidden="true"></span>
        {/if}
        {WORD[mark]}: {spotsText(spots)}
      </li>
    {/each}
  </ul>
{/if}
