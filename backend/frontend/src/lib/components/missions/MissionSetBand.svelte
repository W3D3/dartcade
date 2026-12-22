<!--
  One daily or weekly mission set on top of the Missions page (Missions, Tablet-Missions,
  Missions-Phone artboards): the period, the time left, the daily streak, the clears so far, a row
  per mission (difficulty, name, steps or your result, its limits, the XP and Play; a cleared one in
  lime with a check and EARNED) and the set bonus. `compact` is the phone's: the whole row plays.
-->
<script lang="ts">
  import { CalendarDays, Check, Flame, Play, Zap } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import MissionPill from './MissionPill.svelte'
  import { DIFFICULTY_LABEL, DIFFICULTY_TONE, type MissionCard } from '$lib/missions/view'
  import { PERIOD_LABEL, clearedCount, countdown, limitPills, resultLine, stepsLine, type MissionSet } from '$lib/missions/sets'

  let {
    set,
    streak = null,
    now,
    compact = false,
    onplay,
  }: {
    set: MissionSet
    /** The daily streak, shown on the daily set. */
    streak?: number | null
    now: number
    compact?: boolean
    onplay: (card: MissionCard) => void
  } = $props()

  const label = $derived(PERIOD_LABEL[set.period])
  const done = $derived(clearedCount(set))
  const TEXT_TONE = { easy: 'text-accent', medium: 'text-clock', hard: 'text-live-text' } as const
</script>

<section
  aria-label="{label} missions"
  class="flex min-w-0 flex-col gap-2 rounded-card border border-line bg-surface-panel p-3 md:gap-2.5 md:p-4"
>
  <div class="flex flex-wrap items-center gap-2 md:gap-2.5">
    <CalendarDays size={18} class="hidden text-accent md:block" aria-hidden="true" />
    <h2 class="type-cta font-bold leading-none md:text-player-name">{label}</h2>
    <span class="rounded-md font-mono text-micro text-text-muted md:bg-surface-active md:px-2 md:py-[3px] md:text-mono-sm"
      >{countdown(set, now, !compact)}</span
    >
    {#if streak}
      <span
        class="inline-flex h-5 items-center gap-1 rounded-full bg-warn-icon px-2 text-micro font-bold uppercase tracking-wide text-clock md:h-[22px]"
        ><Flame size={13} fill="currentColor" aria-hidden="true" />{compact ? streak : `${streak}-day streak`}</span
      >
    {/if}
    <span class="ml-auto flex items-center gap-1" aria-label="{done} of 3 cleared">
      {#if !compact}
        {#each set.slots as s (s.difficulty)}
          <span class="h-1.5 w-[22px] rounded-full {s.clear ? 'bg-accent' : 'bg-line'}" aria-hidden="true"></span>
        {/each}
      {/if}
      <span class="ml-1.5 text-caption text-text-muted" aria-hidden="true">{done}/3</span>
    </span>
  </div>

  {#if set.slots.length === 0}
    <p class="rounded-xl border border-dashed border-line-dashed px-4 py-5 text-center text-small text-text-muted">
      No {label.toLowerCase()} missions right now. Check back after the reset.
    </p>
  {/if}

  {#each set.slots as slot (slot.difficulty)}
    {@const m = slot.mission.mission}
    {@const cleared = slot.clear !== null}
    {#snippet stamp()}
      {#if cleared}
        <span
          class="flex size-7 flex-none items-center justify-center rounded-full bg-accent text-accent-fg [box-shadow:0_0_0_4px_rgba(198,242,78,.14),0_0_18px_rgba(198,242,78,.35)] md:size-[34px]"
          ><Check size={18} strokeWidth={3} aria-hidden="true" /></span
        >
      {:else}
        <span class="size-7 flex-none rounded-full border-2 border-dashed border-line-chip md:size-[34px]" aria-hidden="true"></span>
      {/if}
    {/snippet}
    {#snippet body()}
      <span class="flex min-w-0 flex-1 flex-col gap-[3px] md:gap-1">
        {#if compact}
          <span class="text-micro font-bold uppercase tracking-wide {TEXT_TONE[slot.difficulty]}"
            >{DIFFICULTY_LABEL[slot.difficulty]}{cleared ? ' · Completed' : ''}</span
          >
        {:else}
          <span class="flex flex-wrap items-center gap-1.5">
            <MissionPill label={DIFFICULTY_LABEL[slot.difficulty]} tone={DIFFICULTY_TONE[slot.difficulty]} />
            {#if cleared}
              <span
                class="inline-flex h-[22px] items-center gap-1 rounded-full bg-accent px-[7px] text-micro font-bold uppercase tracking-wide text-accent-fg"
                ><Check size={11} strokeWidth={3} aria-hidden="true" />Completed</span
              >
            {/if}
          </span>
        {/if}
        <span class="font-display text-lead font-bold uppercase leading-tight md:text-player-name">{m.name}</span>
        <span class="flex min-w-0 flex-wrap gap-x-2.5 text-caption md:text-small">
          {#if !compact || !slot.clear}<span class="truncate text-text-muted">{stepsLine(m)}</span>{/if}
          {#if slot.clear}<span class="truncate font-semibold text-accent">{resultLine(slot.clear)}</span>{/if}
        </span>
        {#if limitPills(m).length > 0}
          <span class="mt-0.5 flex flex-wrap gap-1">
            {#each limitPills(m) as p (p.label)}<MissionPill label={p.label} tone={p.tone} />{/each}
          </span>
        {/if}
      </span>
    {/snippet}
    {#snippet reward()}
      {#if cleared}
        <span class="flex flex-col items-end gap-0.5">
          <span
            class="font-display text-player-name font-bold leading-none text-accent [text-shadow:0_0_16px_rgba(198,242,78,.45)] md:text-card-title"
            >+{slot.clear?.xp ?? slot.xp} XP</span
          >
          <span class="text-micro font-bold tracking-widest text-accent">EARNED</span>
        </span>
      {:else}
        <span class="flex items-center gap-1 font-display text-lead font-bold text-clock md:text-cta"
          ><Zap size={13} fill="currentColor" aria-hidden="true" />+{slot.xp}{compact ? '' : ' XP'}</span
        >
      {/if}
    {/snippet}

    {#if compact}
      <button
        type="button"
        class="flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left
               {cleared
          ? 'border-accent-line-strong bg-[linear-gradient(100deg,var(--color-accent-tint)_0%,var(--color-surface-panel)_60%)]'
          : 'border-surface-paused bg-surface-1'}"
        aria-label="{cleared ? 'Play again' : 'Play'} {m.name}"
        onclick={() => onplay(slot.mission)}
      >
        {@render stamp()}{@render body()}{@render reward()}
      </button>
    {:else}
      <div
        class="flex items-center gap-3.5 rounded-xl border px-3.5 py-3
               {cleared
          ? 'border-accent-line-strong bg-[linear-gradient(100deg,var(--color-accent-tint)_0%,var(--color-surface-panel)_60%)]'
          : 'border-surface-paused bg-surface-1'}"
      >
        {@render stamp()}{@render body()}
        <span class="flex items-center gap-3">
          {@render reward()}
          {#if !cleared}
            <Button variant="accent" size="sm" class="h-[34px]" onclick={() => onplay(slot.mission)} aria-label="Play {m.name}"
              ><Play size={14} />Play</Button
            >
          {/if}
        </span>
      </div>
    {/if}
  {/each}

  <p class="flex items-center gap-2 px-0.5 pt-0.5 text-caption text-text-muted md:text-small">
    <Zap size={13} class="text-clock" fill="currentColor" aria-hidden="true" />
    {#if compact}
      <span>All three: <b class="text-clock">+{set.bonus} XP</b> bonus{set.bonusEarned ? ' · earned' : ''}</span>
    {:else}
      <span>Clear all three for a <b class="text-clock">+{set.bonus} XP</b> set bonus{set.bonusEarned ? ' · earned' : ''}</span>
    {/if}
  </p>
</section>
