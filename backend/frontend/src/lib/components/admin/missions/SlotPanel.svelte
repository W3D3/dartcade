<!--
  The selected slot (Admin-Missions artboard's right column): its mission's steps and limits, how the
  mission went so far (clear rate, average time, last scheduled), and, while the slot hasn't gone
  live, its XP, when it goes live, and Open in builder, Replace and Remove. An empty slot asks for a
  mission from the pool.
-->
<script lang="ts">
  import { Minus, Plus } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import SegmentedControl from '$lib/components/stats/SegmentedControl.svelte'
  import { DIFFICULTY_LABEL, DIFFICULTY_TONE, fmtClock } from '$lib/missions/view'
  import { limitPills } from '$lib/missions/sets'
  import {
    lastUsed,
    percent,
    shortDate,
    type AdminSlot,
    type PoolEntry,
    type RewardDefaults,
    type SlotChange,
    type SlotKey,
  } from '$lib/admin/missionSets'
  import { hrefs } from '$lib/routes'
  import { stepTitle } from '$shared/missions/describe'

  let {
    k,
    slot,
    entry,
    rewards,
    picking,
    onchange,
    onreplace,
    onremove,
  }: {
    k: SlotKey
    slot: AdminSlot | undefined
    /** The slot's mission in the pool (its stats), if it is there. */
    entry: PoolEntry | undefined
    rewards: RewardDefaults
    /** The pool is waiting for a pick for this slot. */
    picking: boolean
    onchange: (c: Pick<SlotChange, 'xp' | 'liveAt'>) => void
    onreplace: () => void
    onremove: () => void
  } = $props()

  const m = $derived(slot?.mission?.mission)
  const fixed = $derived(slot?.started ?? false)
  const fallback = $derived(rewards[k.period][k.difficulty])
  const xp = $derived(slot?.xp ?? fallback)
  // A live or past slot shows its own players; one ahead, how the mission went everywhere so far
  const stats = $derived(
    fixed && slot
      ? { rate: slot.players > 0 ? slot.clears / slot.players : null, avgMs: slot.avgTimeMs }
      : { rate: entry?.clearRate ?? null, avgMs: entry?.avgTimeMs ?? null },
  )
  const STEP = 10
  const setXp = (n: number) => slot && onchange({ xp: Math.max(0, n) === fallback ? null : Math.max(0, n), liveAt: slot.liveAt })
</script>

<section class="flex flex-col gap-3.5 rounded-card border border-line bg-surface-panel p-[18px]" aria-label="Selected slot">
  <div class="flex items-center gap-2">
    <span class="text-micro font-semibold label-caps text-text-dim">Selected slot</span>
    <span class="ml-auto flex items-center gap-1.5">
      <MissionPill label={DIFFICULTY_LABEL[k.difficulty]} tone={DIFFICULTY_TONE[k.difficulty]} />
      <span class="text-caption text-text-muted">{shortDate(k.startsOn)} · {k.period === 'daily' ? 'Daily' : 'Weekly'}</span>
    </span>
  </div>

  {#if m && slot?.mission}
    <h2 class="font-display text-player-name font-bold uppercase leading-none">{m.name}</h2>
    {#if limitPills(m).length > 0}
      <div class="flex flex-wrap gap-1">
        {#each limitPills(m) as p (p.label)}<MissionPill label={p.label} tone={p.tone} />{/each}
      </div>
    {/if}
    <ol class="flex flex-col gap-1.5">
      {#each m.steps.map(stepTitle) as line, i (i)}
        <li class="flex items-center gap-2 text-small text-ink-2">
          <span
            class="flex size-5 flex-none items-center justify-center rounded-chip bg-surface-paused font-display text-caption font-bold text-accent"
            >{i + 1}</span
          >{line}
        </li>
      {/each}
    </ol>
    <dl class="grid grid-cols-3 gap-2 rounded-xl bg-surface-1 p-3">
      <div class="flex flex-col gap-0.5">
        <dt class="text-micro text-text-dim">{fixed ? 'Cleared' : 'Test clear rate'}</dt>
        <dd class="font-display text-lead font-bold">
          {percent(stats.rate)}
        </dd>
      </div>
      <div class="flex flex-col gap-0.5">
        <dt class="text-micro text-text-dim">Avg time</dt>
        <dd class="font-display text-lead font-bold">
          {stats.avgMs === null ? '—' : fmtClock(stats.avgMs)}
        </dd>
      </div>
      <div class="flex flex-col gap-0.5">
        <dt class="text-micro text-text-dim">Last used</dt>
        <dd class="font-display text-lead font-bold">{lastUsed(entry, k.startsOn)}</dd>
      </div>
    </dl>

    <div class="flex items-center justify-between gap-3">
      <span class="text-small text-text-muted">XP reward{slot.xp === null ? ' (default)' : ''}</span>
      <span class="flex items-center gap-1">
        <Button variant="secondary" size="icon-sm" aria-label="Less XP" disabled={fixed || xp <= 0} onclick={() => setXp(xp - STEP)}
          ><Minus size={14} /></Button
        >
        <span class="w-12 text-center font-display text-lead font-bold text-clock" aria-live="polite">{xp}</span>
        <Button variant="secondary" size="icon-sm" aria-label="More XP" disabled={fixed} onclick={() => setXp(xp + STEP)}
          ><Plus size={14} /></Button
        >
      </span>
    </div>
    <div class="flex flex-col gap-1.5">
      <span class="text-small text-text-muted">Goes live</span>
      {#if fixed}
        <span class="text-small">{slot.liveAt === 'local' ? 'Local midnight' : 'Fixed UTC'}</span>
      {:else}
        <SegmentedControl
          label="Goes live"
          value={slot.liveAt}
          fill
          items={[
            { id: 'local', label: 'Local midnight' },
            { id: 'utc', label: 'Fixed UTC' },
          ]}
          onchange={(id: string) => onchange({ xp: slot.xp, liveAt: id === 'utc' ? 'utc' : 'local' })}
        />
      {/if}
    </div>
    <div class="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" href={hrefs.missionEdit(slot.mission.id)}>Open in builder</Button>
      {#if !fixed}
        <Button variant={picking ? 'accent' : 'secondary'} size="sm" onclick={onreplace}
          >{picking ? 'Pick from the pool…' : 'Replace'}</Button
        >
        <Button variant="quiet" size="sm" class="text-danger-text" onclick={onremove}>Remove</Button>
      {/if}
    </div>
  {:else if fixed}
    <p class="text-small text-text-muted">No mission was scheduled. Players saw none that {k.period === 'daily' ? 'day' : 'week'}.</p>
  {:else}
    <p class="text-small text-text-muted">No mission yet. Drag one from the pool onto the slot, or pick one.</p>
    <Button variant={picking ? 'accent' : 'secondary'} size="sm" onclick={onreplace}
      >{picking ? 'Pick from the pool…' : 'Pick a mission'}</Button
    >
  {/if}
</section>
