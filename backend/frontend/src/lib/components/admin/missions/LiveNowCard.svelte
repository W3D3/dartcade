<!--
  What players see right now: today's three daily missions and this week's three weekly ones, with how
  many cleared so far. A row opens its slot.
-->
<script lang="ts">
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import { DIFFICULTY_LABEL, DIFFICULTY_TONE } from '$lib/missions/view'
  import { PERIOD_LABEL, clearedLine, liveNow, slotId, type AdminSlot, type SlotKey } from '$lib/admin/missionSets'
  import { plural } from '$shared/plural'

  let { slots, today, onselect }: { slots: Map<string, AdminSlot>; today: string; onselect: (k: SlotKey) => void } = $props()

  const rows = $derived(liveNow(slots, today))
</script>

<section class="flex flex-col gap-2.5 rounded-card border border-line bg-surface-panel p-[18px]" aria-labelledby="live-now-title">
  <div class="flex flex-col gap-0.5">
    <h2 id="live-now-title" class="type-cta font-bold leading-none">Live now</h2>
    <span class="text-caption text-text-dim">What players see today</span>
  </div>
  <ul class="flex flex-col">
    {#each rows as { key, slot } (slotId(key))}
      <li>
        <button
          type="button"
          class="-mx-2 flex w-[calc(100%+16px)] items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
          aria-label="{PERIOD_LABEL[key.period]} {DIFFICULTY_LABEL[key.difficulty]}: {slot?.mission?.mission.name ?? 'no mission'}"
          onclick={() => onselect(key)}
        >
          <span class="w-14 flex-none text-caption text-text-dim">{PERIOD_LABEL[key.period]}</span>
          <MissionPill label={DIFFICULTY_LABEL[key.difficulty]} tone={DIFFICULTY_TONE[key.difficulty]} />
          <span class="min-w-0 flex-1 truncate text-small font-semibold {slot?.mission ? '' : 'text-live-text'}"
            >{slot?.mission?.mission.name ?? 'No mission'}</span
          >
          {#if slot && slot.players > 0}
            <span class="flex-none text-caption text-text-dim" title={plural(slot.players, 'player')}>{clearedLine(slot)}</span>
          {/if}
        </button>
      </li>
    {/each}
  </ul>
</section>
