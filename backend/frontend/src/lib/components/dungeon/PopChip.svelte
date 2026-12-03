<script lang="ts">
  // A modifier or effect as a pill (Dungeon-Pixel-Pop): the change in its colour, then what made it.
  // `size`: `pop` over the enemy, `row` in This visit, `small` on phones.
  import type { DungeonTraceStep } from '$lib/api/game-ws'
  import { EFFECT_TERM, termEntry } from '$lib/dungeon/glossary'
  import type { ItemNames } from '$lib/dungeon/battle'
  import { chipOf } from '$lib/dungeon/pop'
  import type { Ring } from '$shared/dungeon/hit'
  import Tip from './Tip.svelte'

  let {
    step,
    dart = null,
    size = 'row',
    items = {},
    tip = true,
  }: {
    step: DungeonTraceStep
    dart?: { number: number; ring: Ring } | null
    size?: 'pop' | 'row' | 'small'
    /** The run's item names (the view's `itemNames`). */
    items?: ItemNames
    /** Off for the chip popping over the enemy: its tooltip is paused there, and a live region must read the short chip only. */
    tip?: boolean
  } = $props()
  const c = $derived(chipOf(step, dart, items))
  const SIZE = {
    pop: { box: 'h-9 px-3', gap: 'gap-2', change: 'text-2xl', name: 'text-base' },
    row: { box: 'h-8 px-3', gap: 'gap-2', change: 'text-2xl', name: 'text-xs' },
    small: { box: 'h-7 px-2', gap: 'gap-[5px]', change: 'text-lg', name: 'text-xs' },
  } as const
</script>

{#snippet label()}
  <span class="inline-flex items-center {SIZE[size].gap}" data-testid="pop-chip">
    <span class="font-display leading-none font-bold {SIZE[size].change}" style:color={c.line}>{c.change}</span>
    <span class="text-dg-text {SIZE[size].name}">{c.name}</span>
  </span>
{/snippet}

{#if tip}
  <Tip
    entry={{ ...termEntry(EFFECT_TERM[step.effect], { value: step.value }), title: c.name }}
    class="rounded-full border-2 whitespace-nowrap {SIZE[size].box}"
    style="border-color: {c.line}; background: {c.fill}"
  >
    {@render label()}
  </Tip>
{:else}
  <span
    class="inline-flex items-center rounded-full border-2 whitespace-nowrap {SIZE[size].box}"
    style="border-color: {c.line}; background: {c.fill}"
  >
    {@render label()}
  </span>
{/if}
