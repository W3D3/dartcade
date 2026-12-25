<!--
  The schedule below lg, in place of the calendar grid: per week its weekly set, then a card per day
  with its Easy, Medium and Hard slot. A row opens the slot, like a calendar cell; empty slots ahead
  stand out, today is marked.
-->
<script lang="ts">
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import { DIFFICULTY_LABEL, DIFFICULTY_TONE } from '$lib/missions/view'
  import {
    CELL_LABEL,
    SET_DIFFICULTIES,
    cellState,
    clearedLine,
    shortDate,
    slotId,
    type AdminSlot,
    type CellState,
    type SlotKey,
  } from '$lib/admin/missionSets'
  import { addDays, periodKey } from '$shared/progression'

  let {
    days,
    slots,
    today,
    onselect,
  }: {
    days: string[]
    slots: Map<string, AdminSlot>
    today: string
    onselect: (k: SlotKey) => void
  } = $props()

  const weeks = $derived(
    [...new Set(days.map(d => periodKey('weekly', d)))].map(monday => ({
      monday,
      days: days.filter(d => periodKey('weekly', d) === monday),
    })),
  )

  const status = (state: CellState, slot: AdminSlot | undefined) => {
    const cleared = slot ? clearedLine(slot) : null
    return state === 'live' || state === 'past' ? [CELL_LABEL[state], cleared].filter(Boolean).join(' · ') : CELL_LABEL[state]
  }
</script>

{#snippet row(k: SlotKey)}
  {@const slot = slots.get(slotId(k))}
  {@const state = cellState(k, slot, today)}
  <li>
    <button
      type="button"
      class="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent
             {state === 'past' || state === 'missed' ? 'opacity-60' : ''}"
      aria-label="{DIFFICULTY_LABEL[k.difficulty]} {k.period} {k.startsOn}: {slot?.mission?.mission.name ?? 'empty'}"
      onclick={() => onselect(k)}
    >
      <span class="w-[68px] flex-none"><MissionPill label={DIFFICULTY_LABEL[k.difficulty]} tone={DIFFICULTY_TONE[k.difficulty]} /></span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="text-small font-semibold {slot?.mission ? 'text-text' : state === 'empty' ? 'text-live-text' : 'text-text-faint'}"
          >{slot?.mission?.mission.name ?? (state === 'empty' ? 'No mission' : '—')}</span
        >
        <span class="text-caption {state === 'live' ? 'text-accent' : 'text-text-dim'}">{status(state, slot)}</span>
      </span>
    </button>
  </li>
{/snippet}

<div class="flex flex-col gap-4" aria-label="Schedule agenda" role="region">
  {#each weeks as w (w.monday)}
    <section class="flex flex-col rounded-card border border-line bg-surface-1" aria-label="Weekly set, week of {shortDate(w.monday)}">
      <h3 class="flex items-baseline justify-between gap-2 px-3 pb-1 pt-2.5">
        <span class="font-display text-lead font-bold uppercase">Weekly</span>
        <span class="text-caption text-text-dim">{shortDate(w.monday)} – {shortDate(addDays(w.monday, 6))}</span>
      </h3>
      <ul class="divide-y divide-surface-paused">
        {#each SET_DIFFICULTIES as difficulty (difficulty)}{@render row({ period: 'weekly', difficulty, startsOn: w.monday })}{/each}
      </ul>
    </section>
    {#each w.days as d (d)}
      <section
        class="flex flex-col rounded-card border {d === today ? 'border-accent-line-strong' : 'border-line'} bg-surface-1"
        aria-label="Daily, {shortDate(d)}"
        aria-current={d === today ? 'date' : undefined}
      >
        <h3 class="flex items-baseline gap-2 px-3 pb-1 pt-2.5">
          <span class="font-display text-lead font-bold uppercase {d === today ? 'text-accent' : ''}">{shortDate(d)}</span>
          {#if d === today}<span class="text-caption text-accent">Today</span>{/if}
        </h3>
        <ul class="divide-y divide-surface-paused">
          {#each SET_DIFFICULTIES as difficulty (difficulty)}{@render row({ period: 'daily', difficulty, startsOn: d })}{/each}
        </ul>
      </section>
    {/each}
  {/each}
</div>
