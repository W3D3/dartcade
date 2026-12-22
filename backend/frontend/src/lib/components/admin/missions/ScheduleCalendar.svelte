<!--
  The schedule of daily and weekly missions (Admin-Missions artboard): the week, a row per difficulty
  of daily slots and a bar per difficulty for the weekly set; the month, each day's three daily
  missions. A slot is selected by a click (the keyboard's way to it); a mission dragged from the pool
  onto a slot schedules it there, a slot dragged onto another swaps the two. Past and live slots are
  shown, never changed.
-->
<script lang="ts">
  import { Zap } from '@lucide/svelte'
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import { DIFFICULTY_LABEL, DIFFICULTY_TONE } from '$lib/missions/view'
  import { limitPills } from '$lib/missions/sets'
  import {
    DRAG_MISSION,
    DRAG_SLOT,
    SET_DIFFICULTIES,
    cellState,
    clearedLine,
    dayNumber,
    slotId,
    weekdayOf,
    type AdminSlot,
    type CellState,
    type RewardDefaults,
    type SlotKey,
    type View,
  } from '$lib/admin/missionSets'
  import { plural } from '$shared/plural'

  let {
    view,
    days,
    slots,
    today,
    rewards,
    selected,
    onselect,
    ondropmission,
    ondropslot,
  }: {
    view: View
    days: string[]
    slots: Map<string, AdminSlot>
    today: string
    rewards: RewardDefaults
    selected: SlotKey | null
    onselect: (k: SlotKey) => void
    ondropmission: (missionId: string, to: SlotKey) => void
    ondropslot: (from: SlotKey, to: SlotKey) => void
  } = $props()

  const BAR = { easy: 'bg-accent', medium: 'bg-clock', hard: 'bg-live' } as const
  const isSelected = (k: SlotKey) => selected !== null && slotId(selected) === slotId(k)
  const changeable = (state: CellState) => state === 'scheduled' || state === 'empty'

  let over = $state<string | null>(null)

  function keyOf(id: string): SlotKey | null {
    const [period, d, startsOn] = id.split(':')
    const difficulty = SET_DIFFICULTIES.find(x => x === d)
    if ((period !== 'daily' && period !== 'weekly') || !difficulty || !startsOn) return null
    return { period, difficulty, startsOn }
  }

  function drop(e: DragEvent, to: SlotKey) {
    over = null
    const dt = e.dataTransfer
    if (!dt) return
    e.preventDefault()
    const mission = dt.getData(DRAG_MISSION)
    const from = keyOf(dt.getData(DRAG_SLOT))
    if (mission) ondropmission(mission, to)
    else if (from && slotId(from) !== slotId(to)) ondropslot(from, to)
  }
  function dragOver(e: DragEvent, k: SlotKey, state: CellState) {
    if (!changeable(state)) return
    e.preventDefault()
    over = slotId(k)
  }
  function dragStart(e: DragEvent, k: SlotKey) {
    e.dataTransfer?.setData(DRAG_SLOT, slotId(k))
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  }

  const statusLine = (state: CellState, slot: AdminSlot | undefined): string => {
    const cleared = slot ? clearedLine(slot) : null
    if (state === 'live') return `● Live${cleared ? ` · ${cleared}` : ''}`
    if (state === 'past') return cleared ?? (slot?.mission ? 'Nobody played it' : 'Empty')
    return 'Scheduled'
  }
  const CELL: Record<CellState, string> = {
    past: 'border-surface-paused bg-surface-1 opacity-60',
    live: 'border-accent-line-strong bg-card-active',
    scheduled: 'border-line-chip bg-surface-active cursor-grab',
    empty: 'border-[1.5px] border-dashed border-live/70 bg-transparent',
  }
</script>

{#snippet cell(k: SlotKey, compact: boolean)}
  {@const slot = slots.get(slotId(k))}
  {@const state = cellState(k, slot, today)}
  {@const name = slot?.mission?.mission.name}
  <button
    type="button"
    class="relative flex min-w-0 flex-col gap-1 overflow-hidden rounded-md border pl-[11px] pr-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent
           {CELL[state]} {isSelected(k) ? 'ring-2 ring-accent' : ''} {over === slotId(k) ? 'ring-2 ring-ice' : ''} {compact
      ? 'min-h-7 py-1'
      : 'min-h-[66px] py-2'}"
    draggable={state === 'scheduled'}
    aria-label="{DIFFICULTY_LABEL[k.difficulty]} {k.period} {k.startsOn}: {name ?? 'empty'}"
    aria-pressed={isSelected(k)}
    onclick={() => onselect(k)}
    ondragstart={e => dragStart(e, k)}
    ondragover={e => dragOver(e, k, state)}
    ondragleave={() => (over = null)}
    ondrop={e => drop(e, k)}
  >
    {#if name}
      <span class="absolute inset-y-0 left-0 w-[3px] {BAR[k.difficulty]}" aria-hidden="true"></span>
      <span class="truncate text-small font-semibold leading-tight text-text">{name}</span>
      {#if !compact}<span class="text-micro {state === 'live' ? 'text-accent' : 'text-text-dim'}">{statusLine(state, slot)}</span>{/if}
    {:else if state === 'empty'}
      <span class="m-auto text-small font-semibold text-live-text">{compact ? '+' : 'Assign'}</span>
    {:else}
      <span class="m-auto text-micro text-text-faint">—</span>
    {/if}
  </button>
{/snippet}

{#if view === 'week'}
  <div class="grid grid-cols-[76px_repeat(7,minmax(0,1fr))] gap-2" role="grid" aria-label="Week schedule">
    <div></div>
    {#each days as d (d)}
      <div class="flex flex-col items-center gap-0.5 rounded-md py-1.5 {d === today ? 'bg-accent-tint' : ''}">
        <span class="text-micro label-caps {d === today ? 'text-accent' : 'text-text-dim'}">{weekdayOf(d)}</span>
        <span
          class="font-display text-player-name font-bold leading-none {d === today
            ? 'text-accent'
            : d < today
              ? 'text-line-strong'
              : 'text-text'}">{dayNumber(d)}</span
        >
      </div>
    {/each}

    <div class="col-span-full mt-1 flex items-center gap-2.5">
      <span class="font-display text-lead font-bold uppercase">Daily</span>
      <span class="text-caption text-text-dim">goes live 00:00 player local time · one per difficulty</span>
      <span class="h-px flex-1 bg-surface-paused"></span>
    </div>
    {#each SET_DIFFICULTIES as difficulty (difficulty)}
      <div class="flex flex-col justify-center gap-1">
        <MissionPill label={DIFFICULTY_LABEL[difficulty]} tone={DIFFICULTY_TONE[difficulty]} />
        <span class="flex items-center gap-0.5 text-micro text-text-dim"
          ><Zap size={10} aria-hidden="true" />+{rewards.daily[difficulty]} XP</span
        >
      </div>
      {#each days as d (d)}{@render cell({ period: 'daily', difficulty, startsOn: d }, false)}{/each}
    {/each}

    <div class="col-span-full mt-2 flex items-center gap-2.5">
      <span class="font-display text-lead font-bold uppercase">Weekly</span>
      <span class="text-caption text-text-dim">Monday 00:00 to Sunday 23:59</span>
      <span class="h-px flex-1 bg-surface-paused"></span>
    </div>
    {#each SET_DIFFICULTIES as difficulty (difficulty)}
      {@const k = { period: 'weekly' as const, difficulty, startsOn: days[0] ?? today }}
      {@const slot = slots.get(slotId(k))}
      {@const state = cellState(k, slot, today)}
      {@const m = slot?.mission?.mission}
      <div class="flex flex-col justify-center gap-1">
        <MissionPill label={DIFFICULTY_LABEL[difficulty]} tone={DIFFICULTY_TONE[difficulty]} />
        <span class="flex items-center gap-0.5 text-micro text-text-dim"
          ><Zap size={10} aria-hidden="true" />+{rewards.weekly[difficulty]} XP</span
        >
      </div>
      <button
        type="button"
        class="relative col-span-7 flex min-h-[54px] items-center gap-3 overflow-hidden rounded-md border py-2 pl-4 pr-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent
               {CELL[state]} {isSelected(k) ? 'ring-2 ring-accent' : ''} {over === slotId(k) ? 'ring-2 ring-ice' : ''}"
        draggable={state === 'scheduled'}
        aria-label="{DIFFICULTY_LABEL[difficulty]} weekly: {m?.name ?? 'empty'}"
        aria-pressed={isSelected(k)}
        onclick={() => onselect(k)}
        ondragstart={e => dragStart(e, k)}
        ondragover={e => dragOver(e, k, state)}
        ondragleave={() => (over = null)}
        ondrop={e => drop(e, k)}
      >
        {#if m}
          <span class="absolute inset-y-0 left-0 w-[3px] {BAR[difficulty]}" aria-hidden="true"></span>
          <span class="flex min-w-0 flex-col">
            <span class="truncate text-label font-semibold">{m.name}</span>
            <span class="truncate text-caption text-text-dim"
              >{[plural(m.steps.length, 'step'), ...limitPills(m).map(p => p.label.toLowerCase())].join(' · ')}</span
            >
          </span>
          <span class="ml-auto flex flex-col items-end text-caption">
            <span class={state === 'live' ? 'text-accent' : 'text-text-dim'}
              >{state === 'live' ? '● Live' : state === 'past' ? 'Past' : 'Scheduled'}</span
            >
            {#if slot.players > 0}<span class="text-text-dim">{plural(slot.players, 'player')} · {clearedLine(slot)}</span>{/if}
          </span>
        {:else}
          <span class="m-auto text-small font-semibold {state === 'empty' ? 'text-live-text' : 'text-text-faint'}"
            >{state === 'empty' ? 'Assign' : '—'}</span
          >
        {/if}
      </button>
    {/each}
  </div>
  <p class="text-caption text-text-dim">
    Drag a mission from the pool onto a day, or drag between days to swap. A mission can’t come back within 30 days.
  </p>
{:else}
  <div class="grid grid-cols-7 gap-2" role="grid" aria-label="Month schedule">
    {#each days.slice(0, 7) as d (d)}
      <span class="text-center text-micro label-caps text-text-dim">{weekdayOf(d)}</span>
    {/each}
    {#each days as d (d)}
      <div class="flex min-w-0 flex-col gap-1 rounded-md border border-surface-paused p-1.5 {d === today ? 'bg-accent-tint' : ''}">
        <span class="font-display text-label font-bold {d === today ? 'text-accent' : d < today ? 'text-line-strong' : 'text-text'}"
          >{dayNumber(d)}</span
        >
        {#each SET_DIFFICULTIES as difficulty (difficulty)}{@render cell({ period: 'daily', difficulty, startsOn: d }, true)}{/each}
      </div>
    {/each}
  </div>
{/if}
