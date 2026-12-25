<!--
  One slot, opened from the calendar, the agenda, Live now or Needs attention (Admin-Missions
  artboard's selected slot): its mission's steps and limits and how it went (clear rate, average time,
  last used). While the slot hasn't gone live: pick or change its mission from the pool, swap it with
  another slot of its period and difficulty, set its XP and when it goes live (saved together), or
  empty it (asked first). A live or past slot is shown, never changed.
-->
<script lang="ts">
  import { untrack } from 'svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Input } from '$lib/components/ui/input/index.js'
  import { Modal } from '$lib/components/ui/modal/index.js'
  import { Select } from '$lib/components/ui/select/index.js'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import SegmentedControl from '$lib/components/stats/SegmentedControl.svelte'
  import MissionPicker from './MissionPicker.svelte'
  import { fmtClock } from '$lib/missions/view'
  import { limitPills } from '$lib/missions/sets'
  import {
    CELL_LABEL,
    changeable,
    lastUsed,
    percent,
    slotId,
    slotTitle,
    xpProblem,
    type AdminSlot,
    type CellState,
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
    status,
    pool,
    rewards,
    swaps,
    busy,
    picking: startPicking = false,
    onassign,
    onsave,
    onswap,
    onremove,
    onclose,
  }: {
    k: SlotKey
    slot: AdminSlot | undefined
    status: CellState
    pool: PoolEntry[]
    rewards: RewardDefaults
    /** The slots this one may swap with. */
    swaps: SlotKey[]
    /** A change is being saved: every control waits. */
    busy: boolean
    /** Open with the picker shown (an empty slot always shows it). */
    picking?: boolean
    onassign: (missionId: string) => void
    onsave: (c: Pick<SlotChange, 'xp' | 'liveAt'>) => void
    onswap: (to: SlotKey) => void
    onremove: () => void
    onclose: () => void
  } = $props()

  const m = $derived(slot?.mission?.mission)
  const missionId = $derived(slot?.mission?.id)
  const entry = $derived(pool.find(e => e.card.id === missionId))
  const fixed = $derived(!changeable(status))
  const fallback = $derived(rewards[k.period][k.difficulty])
  // A live or past slot shows its own players; one ahead, how the mission went everywhere so far
  const stats = $derived(
    fixed && slot
      ? { rate: slot.players > 0 ? slot.clears / slot.players : null, avgMs: slot.avgTimeMs }
      : { rate: entry?.clearRate ?? null, avgMs: entry?.avgTimeMs ?? null },
  )

  // The parent remounts the dialog's body when the slot changes, so these start from what's saved
  let changing = $state(untrack(() => startPicking))
  let confirmRemove = $state(false)
  let xpText = $state(untrack(() => (slot?.xp === null || slot?.xp === undefined ? '' : String(slot.xp))))
  let liveAt = $state(untrack(() => slot?.liveAt ?? 'local'))
  const xp = $derived(xpText.trim() === '' ? null : Number(xpText))
  const problem = $derived(xp === null ? null : xpProblem(xp))
  const dirty = $derived(xp !== (slot?.xp ?? null) || liveAt !== (slot?.liveAt ?? 'local'))
  const showPicker = $derived(!fixed && (changing || !m))
</script>

<Modal {onclose} title={m?.name ?? 'Empty slot'} subtitle={slotTitle(k)} widthClass="max-w-xl" dismissOnBackdrop>
  <div class="flex flex-col gap-5" data-testid="slot-dialog">
    {#if m && slot?.mission}
      <div class="flex flex-wrap gap-1">
        <MissionPill label={CELL_LABEL[status]} tone={status === 'live' ? 'accent' : 'neutral'} />
        {#each limitPills(m) as p (p.label)}<MissionPill label={p.label} tone={p.tone} />{/each}
      </div>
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
      <dl class="grid grid-cols-3 gap-2 rounded-xl bg-surface-panel p-3">
        <div class="flex flex-col gap-0.5">
          <dt class="text-micro text-text-dim">{fixed ? 'Cleared' : 'Clear rate so far'}</dt>
          <dd class="font-display text-lead font-bold">{percent(stats.rate)}</dd>
        </div>
        <div class="flex flex-col gap-0.5">
          <dt class="text-micro text-text-dim">Avg time</dt>
          <dd class="font-display text-lead font-bold">{stats.avgMs === null ? '—' : fmtClock(stats.avgMs)}</dd>
        </div>
        <div class="flex flex-col gap-0.5">
          <dt class="text-micro text-text-dim">Last used</dt>
          <dd class="font-display text-lead font-bold">{lastUsed(entry, k.startsOn)}</dd>
        </div>
      </dl>
    {:else if fixed}
      <p class="text-small text-text-muted">
        No mission was scheduled before this slot went live, so players get none that {k.period === 'daily' ? 'day' : 'week'}.
      </p>
    {/if}

    {#if showPicker}
      <section class="flex flex-col gap-2" aria-label="Choose a mission">
        <h3 class="text-label font-semibold">{m ? 'Change the mission' : 'Choose a mission'}</h3>
        <MissionPicker
          {pool}
          slot={k}
          current={missionId}
          {busy}
          onpick={(id: string) => {
            changing = false
            onassign(id)
          }}
        />
      </section>
    {/if}

    {#if m && slot}
      <section class="flex flex-col gap-3 border-t border-surface-paused pt-4" aria-label="Slot settings">
        {#if fixed}
          <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-small">
            <dt class="text-text-muted">XP reward</dt>
            <dd>{slot.xp ?? fallback}{slot.xp === null ? ' (default)' : ''}</dd>
            <dt class="text-text-muted">Goes live</dt>
            <dd>{slot.liveAt === 'local' ? 'Local midnight' : 'Midnight UTC'}</dd>
          </dl>
        {:else}
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="flex flex-col gap-1.5">
              <span class="text-small text-text-muted">XP reward</span>
              <Input
                inputmode="numeric"
                placeholder="{fallback} (default)"
                bind:value={xpText}
                aria-invalid={problem ? 'true' : undefined}
                aria-describedby="slot-xp-help"
              />
              <span id="slot-xp-help" class="text-caption {problem ? 'text-live-text' : 'text-text-dim'}"
                >{problem ?? 'Empty: the default for this difficulty.'}</span
              >
            </label>
            <div class="flex flex-col gap-1.5">
              <span class="text-small text-text-muted">Goes live</span>
              <SegmentedControl
                label="Goes live"
                value={liveAt}
                fill
                items={[
                  { id: 'local', label: 'Local midnight' },
                  { id: 'utc', label: 'Midnight UTC' },
                ]}
                onchange={(id: string) => (liveAt = id === 'utc' ? 'utc' : 'local')}
              />
            </div>
          </div>
          {#if dirty}
            <div class="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onclick={() => {
                  xpText = slot.xp === null ? '' : String(slot.xp)
                  liveAt = slot.liveAt
                }}>Discard</Button
              >
              <Button variant="accent" size="sm" disabled={busy || problem !== null} onclick={() => onsave({ xp, liveAt })}
                >Save settings</Button
              >
            </div>
          {/if}
        {/if}
      </section>

      <div class="flex flex-wrap items-center gap-2 border-t border-surface-paused pt-4">
        {#if missionId}<Button variant="outline" size="sm" href={hrefs.missionEdit(missionId)}>Open in builder</Button>{/if}
        {#if !fixed}
          {#if !changing}<Button variant="outline" size="sm" disabled={busy} onclick={() => (changing = true)}>Change mission</Button>{/if}
          {#if swaps.length > 0}
            <Select
              label="Swap with another slot"
              value=""
              class="h-9 min-w-[180px]"
              options={[{ value: '', label: 'Swap with…' }, ...swaps.map(s => ({ value: slotId(s), label: slotTitle(s) }))]}
              onchange={(v: string) => {
                const to = swaps.find(s => slotId(s) === v)
                if (to) onswap(to)
              }}
            />
          {/if}
          <Button variant="destructive" size="sm" class="sm:ml-auto" disabled={busy} onclick={() => (confirmRemove = true)}
            >Empty slot</Button
          >
        {/if}
      </div>
    {/if}
  </div>
</Modal>

{#if confirmRemove}
  <ConfirmModal
    title="Empty this slot?"
    body="{m?.name ?? 'The mission'} leaves {slotTitle(k)}. Players see no {k.difficulty} mission then unless you pick another."
    confirmLabel="Empty slot"
    danger
    oncancel={() => (confirmRemove = false)}
    onconfirm={() => {
      confirmRemove = false
      onremove()
    }}
  />
{/if}
