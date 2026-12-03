<script lang="ts">
  // A modifier or effect as a pill (Dungeon-Pixel-Pop): the change in its colour, then what made it.
  // `size`: `pop` over the enemy, `row` in This visit, `small` on phones.
  import type { DungeonTraceStep } from '$lib/api/game-ws'
  import type { ItemNames } from '$lib/dungeon/battle'
  import { chipOf } from '$lib/dungeon/pop'
  import type { Ring } from '$shared/dungeon/hit'

  let {
    step,
    dart = null,
    size = 'row',
    items = {},
  }: {
    step: DungeonTraceStep
    dart?: { number: number; ring: Ring } | null
    size?: 'pop' | 'row' | 'small'
    /** The run's item names (the view's `itemNames`). */
    items?: ItemNames
  } = $props()
  const c = $derived(chipOf(step, dart, items))
  const SIZE = {
    pop: { box: 'h-9 gap-2 px-3', change: 'text-2xl', name: 'text-base' },
    row: { box: 'h-8 gap-2 px-3', change: 'text-2xl', name: 'text-xs' },
    small: { box: 'h-7 gap-[5px] px-2', change: 'text-lg', name: 'text-xs' },
  } as const
</script>

<span
  class="inline-flex items-center rounded-full border-2 whitespace-nowrap {SIZE[size].box}"
  style:border-color={c.line}
  style:background={c.fill}
  data-testid="pop-chip"
>
  <span class="font-display leading-none font-bold {SIZE[size].change}" style:color={c.line}>{c.change}</span>
  <span class="text-dg-text {SIZE[size].name}">{c.name}</span>
</span>
