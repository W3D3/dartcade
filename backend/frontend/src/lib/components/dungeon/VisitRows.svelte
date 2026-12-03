<script lang="ts">
  // This visit (Dungeon-Pixel-Pop): one row per dart as it lands, its segment, its board score, the
  // chips stacked on it and `= damage` (gold once a modifier changed it); the row being played is lit,
  // and the darts still to come keep their empty rows so nothing below moves.
  // Then the visit bonus (the after-visit steps) and the visit total stacking up. Every modifier lands
  // here, so it is also what reduced motion shows: the numbers fade in, nothing moves. `compact` is the
  // phone's: the chips go on a second line.
  import type { ItemNames } from '$lib/dungeon/battle'
  import type { DungeonTrace } from '$lib/api/game-ws'
  import type { Pop } from '$lib/dungeon/pop'
  import { DUNGEON_RULES } from '$shared/dungeon/rules'
  import { Shield } from '@lucide/svelte'
  import PopChip from './PopChip.svelte'

  let {
    pop,
    trace,
    thrower,
    over,
    compact = false,
    items = {},
  }: {
    pop: Pop
    trace: DungeonTrace
    thrower: string
    /** No more darts count (it may end early). */ over: boolean
    compact?: boolean
    /** The run's item names (the view's `itemNames`). */
    items?: ItemNames
  } = $props()
  const toCome = $derived(over ? 0 : Math.max(0, DUNGEON_RULES.dartsPerVisit - pop.rows.length))
  const size = $derived(compact ? 'small' : 'row')
</script>

{#snippet equals(value: number | null, gold: boolean, testid: string)}
  <span class="ml-auto inline-flex shrink-0 items-center gap-1.5">
    <span class="text-dg-muted {compact ? 'text-xs' : ''}">=</span>
    <span class="flex justify-end {compact ? 'w-[60px]' : 'w-[84px]'}">
      {#if value !== null}
        {#key value}
          <span
            class="settle font-display leading-none font-bold [text-shadow:0_2px_0_#0e0a14] {compact ? 'text-2xl' : 'text-3xl'} {gold
              ? 'text-dg-gold'
              : 'text-dg-text'}"
            data-testid={testid}>{value}</span
          >
        {/key}
      {/if}
    </span>
  </span>
{/snippet}

<section aria-label="This visit" class="flex flex-col {compact ? 'gap-1.5' : 'gap-2'}" data-testid="visit-rows">
  <div class="flex items-baseline justify-between gap-2">
    <span class="font-display font-bold tracking-wide text-dg-muted uppercase {compact ? 'text-base' : 'text-xl'}"
      >{thrower} · This visit</span
    >
    <span class="text-dg-muted {compact ? 'text-xs' : 'text-sm'}">Every modifier lands here</span>
  </div>
  <ol class="flex flex-col p-0 {compact ? 'gap-1.5' : 'gap-2'}">
    {#each pop.rows as row, i (i)}
      {@const d = trace.darts[i]}
      {@const lit = pop.active === i}
      <li
        class="rounded-xl border transition-colors duration-200 {compact ? 'px-2 py-1.5' : 'px-3.5 py-2.5'} {lit
          ? 'border-dg-gold bg-[#2c2410]'
          : 'border-dg-line bg-dg-panel'}"
        aria-label="Dart {i + 1}, {row.label}{row.damage !== null ? `: ${row.damage} damage` : ''}{row.blocked
          ? `, ${row.blocked} blocked`
          : ''}"
        data-testid="visit-row"
        data-active={lit || undefined}
      >
        <div class="flex min-w-0 items-center {compact ? 'gap-2' : 'gap-3'}">
          <span
            class="inline-flex shrink-0 items-center justify-center rounded-lg border border-[#6f6285] bg-[#0e0a14] font-display font-bold tracking-wide uppercase {compact
              ? 'h-7 min-w-11 text-base'
              : 'h-[34px] min-w-14 text-xl'}">{row.label}</span
          >
          <span class="settle inline-flex shrink-0 items-center gap-2">
            <span class="font-display font-bold {compact ? 'text-lg' : 'text-2xl'}">{row.base}</span>
            {#if row.damage !== null && row.chips.length === 0}<span class="text-xs text-dg-muted">plain hit</span>{/if}
          </span>
          {#if !compact}
            <span class="flex min-w-0 flex-wrap gap-1.5">
              {#each row.chips as step, k (k)}<span class="settle"><PopChip {step} dart={d} {items} size="row" /></span>{/each}
            </span>
          {/if}
          {#if row.blocked}
            <span class="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-dg-block" data-testid="row-blocked"
              ><Shield class="size-3.5" aria-hidden="true" />{row.blocked} blocked</span
            >
          {/if}
          {@render equals(row.damage, row.damage !== row.base, 'row-damage')}
        </div>
        {#if compact && row.chips.length}
          <div class="mt-1.5 flex flex-wrap gap-1.5 pl-[52px]">
            {#each row.chips as step, k (k)}<span class="settle"><PopChip {step} dart={d} {items} {size} /></span>{/each}
          </div>
        {/if}
      </li>
    {/each}
    {#each { length: toCome } as _, k (k)}
      <li
        class="rounded-xl border border-dg-line bg-dg-panel {compact ? 'px-2 py-1.5' : 'px-3.5 py-2.5'}"
        aria-label="Dart {pop.rows.length + k + 1}, not thrown yet"
      >
        <span
          class="inline-flex items-center justify-center rounded-lg border border-[#6f6285] bg-[#0e0a14] font-display font-bold tracking-wide text-dg-muted uppercase {compact
            ? 'h-7 min-w-11 text-base'
            : 'h-[34px] min-w-14 text-xl'}">–</span
        >
      </li>
    {/each}
    {#if pop.bonus.length}
      {@const extra = pop.bonus.filter(s => s.effect === 'damage').reduce((n, s) => n + s.value, 0)}
      <li
        class="rounded-xl border border-dg-line bg-dg-panel {compact ? 'px-2 py-1.5' : 'px-3.5 py-2.5'}"
        aria-label="Visit bonus{extra ? `: ${extra} damage` : ''}"
        data-testid="visit-bonus"
      >
        <div class="flex min-w-0 flex-wrap items-center {compact ? 'gap-2' : 'gap-3'}">
          <span class="font-display font-bold tracking-wide text-dg-gold uppercase {compact ? 'text-base' : 'text-xl'}">Visit bonus</span>
          <span class="flex min-w-0 flex-wrap gap-1.5">
            {#each pop.bonus as step, k (k)}<span class="settle"><PopChip {step} {items} {size} /></span>{/each}
          </span>
          {#if extra}{@render equals(extra, true, 'bonus-damage')}{/if}
        </div>
      </li>
    {/if}
  </ol>
  <div class="flex items-center justify-between {compact ? 'px-2 py-0.5' : 'px-3.5 py-1'}">
    <span class="font-display font-bold tracking-wide text-dg-gold uppercase {compact ? 'text-base' : 'text-xl'}">Visit total</span>
    {#key pop.total}
      <span class="settle font-bold text-dg-gold {compact ? 'text-base' : 'text-xl'}" data-testid="visit-total">{pop.total}</span>
    {/key}
  </div>
</section>

<style>
  /* A number or chip arriving: slides in, or with reduced motion only fades in */
  .settle {
    animation: settle 0.25s ease-out both;
  }
  @keyframes settle {
    from {
      opacity: 0;
      transform: scale(0.7);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .settle {
      animation-name: fade;
    }
    @keyframes fade {
      from {
        opacity: 0;
      }
    }
  }
</style>
