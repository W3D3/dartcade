<!--
  Daily & weekly missions (`#/admin/missions/:tab?`, Admin-Missions artboard; admins only): the
  Schedule (the week or month calendar, Rewards, Needs attention, the selected slot and the mission
  pool), the Mission pool with each mission's numbers, the Results of past slots and the Audit log.
-->
<script lang="ts">
  import { push } from 'svelte-spa-router'
  import { ChevronLeft, ChevronRight, TriangleAlert } from '@lucide/svelte'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import SegmentedControl from '$lib/components/stats/SegmentedControl.svelte'
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import ScheduleCalendar from '$lib/components/admin/missions/ScheduleCalendar.svelte'
  import SlotPanel from '$lib/components/admin/missions/SlotPanel.svelte'
  import RewardsCard from '$lib/components/admin/missions/RewardsCard.svelte'
  import PoolList from '$lib/components/admin/missions/PoolList.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { currentUser } from '$lib/auth'
  import { hrefs } from '$lib/routes'
  import { missionSetsTrail } from '$lib/admin/breadcrumbs'
  import { DIFFICULTY_LABEL, DIFFICULTY_TONE, fmtClock } from '$lib/missions/view'
  import {
    ADMIN_MISSION_TABS,
    autoFill,
    clearedLine,
    loadAudit,
    loadPool,
    loadSchedule,
    needsAttention,
    rangeLabel,
    removeSlot,
    saveRewards,
    seasonLabel,
    setSlot,
    shortDate,
    slotId,
    stepAnchor,
    swapSlots,
    tabOf,
    viewDays,
    type AdminMissionSets,
    type AuditEntry,
    type PoolEntry,
    type SlotChange,
    type SlotKey,
    type View,
  } from '$lib/admin/missionSets'
  import { addDays } from '$shared/progression'

  let { params = {} }: { params?: { tab?: string } } = $props()
  const tab = $derived(tabOf(params.tab))
  const TAB_LABEL = { schedule: 'Schedule', pool: 'Mission pool', results: 'Results', audit: 'Audit log' } as const

  $effect(() => {
    if ($currentUser && !$currentUser.isAdmin) void push('/')
  })

  const utcToday = () => new Date().toISOString().slice(0, 10)
  let view = $state<View>('week')
  let anchor = $state(utcToday())
  const days = $derived(viewDays(view, anchor))

  let schedule = $state<AdminMissionSets | null>(null)
  let upcoming = $state<AdminMissionSets | null>(null)
  let pool = $state<PoolEntry[] | null>(null)
  let past = $state<AdminMissionSets | null>(null)
  let audit = $state<AuditEntry[] | null>(null)
  let failed = $state(false)
  let notice = $state('')
  let selected = $state<SlotKey | null>(null)
  let picking = $state(false)

  const today = $derived(schedule?.today ?? utcToday())
  const slots = $derived(new Map((schedule?.slots ?? []).map(s => [slotId(s), s])))
  const attention = $derived(upcoming ? needsAttention(upcoming.slots, upcoming.today) : [])
  const selectedSlot = $derived(selected ? slots.get(slotId(selected)) : undefined)

  async function reload(): Promise<void> {
    const [from, to] = [days[0] ?? anchor, days[days.length - 1] ?? anchor]
    const now = utcToday()
    const [s, u, p] = await Promise.all([loadSchedule(from, to), loadSchedule(now, addDays(now, 13)), loadPool()])
    failed = s === null || u === null || p === null
    ;[schedule, upcoming, pool] = [s, u, p]
  }
  $effect(() => {
    if ($currentUser?.isAdmin && days.length > 0) void reload()
  })
  $effect(() => {
    if (!$currentUser?.isAdmin) return
    const now = utcToday()
    if (tab === 'results') void loadSchedule(addDays(now, -56), now).then(s => (past = s))
    if (tab === 'audit') void loadAudit().then(a => (audit = a))
  })

  async function after(res: { ok: unknown } | { error: string }, keep: SlotKey | null = selected): Promise<void> {
    notice = 'error' in res ? res.error : ''
    picking = false
    selected = keep
    await reload()
  }
  function assign(missionId: string, k: SlotKey): void {
    const s = slots.get(slotId(k))
    void setSlot(k, { missionId, xp: s?.xp ?? null, liveAt: s?.liveAt ?? 'local' }).then(r => after(r, k))
  }
  function change(c: Pick<SlotChange, 'xp' | 'liveAt'>): void {
    const k = selected
    const missionId = k ? slots.get(slotId(k))?.mission?.id : undefined
    if (k && missionId) void setSlot(k, { missionId, ...c }).then(r => after(r))
  }
  function fill(): void {
    const [from, to] = [days[0] ?? anchor, days[days.length - 1] ?? anchor]
    void autoFill(from, to).then(r => {
      void after(r)
      if ('ok' in r) notice = r.ok === 0 ? 'Nothing to fill: no empty slot ahead has a mission that fits.' : `Filled ${r.ok} empty slots.`
    })
  }
  async function rewardsSaved(r: AdminMissionSets['rewards']): Promise<boolean> {
    const res = await saveRewards(r)
    await after(res)
    return 'ok' in res
  }

  const AUDIT_WORDS: Record<string, string> = {
    'missions.slot.set': 'Scheduled',
    'missions.slot.swap': 'Swapped',
    'missions.slot.remove': 'Emptied',
    'missions.slot.autofill': 'Auto-filled',
    'missions.rewards': 'Changed the rewards',
  }
  const missionName = (id: unknown) => (typeof id === 'string' ? (pool?.find(e => e.card.id === id)?.card.mission.name ?? id) : '')
  const detailLine = (e: AuditEntry) =>
    typeof e.detail === 'object' && e.detail && 'missionId' in e.detail ? missionName(e.detail.missionId) : ''
  const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
</script>

{#snippet sub()}
  <span class="flex flex-wrap items-center gap-2">
    <span
      class="inline-flex h-[22px] items-center rounded-full border border-gold-line bg-warn-icon px-[7px] text-micro font-bold uppercase tracking-wide text-clock"
      >Staff only</span
    >
    <span class="text-small">{seasonLabel(today)}</span>
  </span>
{/snippet}

<Layout title="Daily & weekly">
  {#if $currentUser?.isAdmin}
    <PageMain>
      <PageHeader as="div" trail={missionSetsTrail()} title="Daily & weekly missions" {sub}>
        {#snippet actions()}
          <Button variant="secondary" onclick={fill}>Auto-fill empty slots</Button>
          <Button variant="accent" href={hrefs.missionNew()}>New official mission</Button>
        {/snippet}
      </PageHeader>

      <nav aria-label="Mission admin" class="flex gap-1 overflow-x-auto border-b border-surface-paused">
        {#each ADMIN_MISSION_TABS as t (t)}
          <a
            href={hrefs.adminMissions(t)}
            aria-current={t === tab ? 'page' : undefined}
            class="-mb-px flex h-[46px] items-center gap-2 whitespace-nowrap border-b-2 px-4 text-body no-underline
                   {t === tab ? 'border-accent font-semibold text-text' : 'border-transparent font-medium text-text-muted hover:text-text'}"
            >{TAB_LABEL[t]}{#if t === 'pool' && pool}<MissionPill label={String(pool.length)} tone="neutral" />{/if}</a
          >
        {/each}
      </nav>

      {#if notice}<p role="status" class="text-label text-text-muted">{notice}</p>{/if}

      {#if failed}
        <ErrorText>Couldn’t load the schedule. Try again in a moment.</ErrorText>
      {:else if !schedule || !pool}
        <LoadingBlock onretry={() => void reload()} />
      {:else if tab === 'schedule'}
        <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
          <section class="flex min-w-0 flex-col gap-3.5 rounded-card border border-line bg-surface-panel p-[18px]" aria-label="Schedule">
            <div class="flex flex-wrap items-center gap-2.5">
              <Button
                variant="secondary"
                size="icon-sm"
                aria-label="Previous {view}"
                onclick={() => (anchor = stepAnchor(view, anchor, -1))}><ChevronLeft size={16} /></Button
              >
              <span class="min-w-[190px] text-center font-display text-player-name font-bold uppercase">{rangeLabel(view, anchor)}</span>
              <Button variant="secondary" size="icon-sm" aria-label="Next {view}" onclick={() => (anchor = stepAnchor(view, anchor, 1))}
                ><ChevronRight size={16} /></Button
              >
              <Button variant="ghost" size="sm" onclick={() => (anchor = today)}>Today</Button>
              <span class="ml-auto hidden items-center gap-3.5 text-caption text-text-muted 2xl:flex">
                <span class="flex items-center gap-1.5"
                  ><span class="size-2.5 rounded-[3px] bg-accent-tint ring-1 ring-accent-line-strong"></span>Today</span
                >
                <span class="flex items-center gap-1.5"
                  ><span class="size-2.5 rounded-[3px] border border-line-chip bg-surface-active"></span>Scheduled</span
                >
                <span class="flex items-center gap-1.5"
                  ><span class="size-2.5 rounded-[3px] border-[1.5px] border-dashed border-live"></span>Empty</span
                >
                <span class="flex items-center gap-1.5"
                  ><span class="size-2.5 rounded-[3px] border border-surface-paused bg-surface-1 opacity-60"></span>Past</span
                >
              </span>
              <SegmentedControl
                label="View"
                value={view}
                size="sm"
                items={[
                  { id: 'week', label: 'Week' },
                  { id: 'month', label: 'Month' },
                ]}
                onchange={(id: string) => (view = id === 'month' ? 'month' : 'week')}
              />
            </div>
            <div class="overflow-x-auto">
              <div class="min-w-[640px]">
                <ScheduleCalendar
                  {view}
                  {days}
                  {slots}
                  {today}
                  rewards={schedule.rewards}
                  {selected}
                  onselect={(k: SlotKey) => {
                    selected = k
                    picking = false
                  }}
                  ondropmission={assign}
                  ondropslot={(a: SlotKey, b: SlotKey) => void swapSlots(a, b).then(r => after(r, b))}
                />
              </div>
            </div>
          </section>

          <div class="flex flex-col gap-4">
            <RewardsCard rewards={schedule.rewards} onsave={rewardsSaved} />
            <section class="flex flex-col gap-2.5 rounded-card border border-line bg-surface-panel p-[18px]" aria-label="Needs attention">
              <h2 class="flex items-center gap-2 type-cta font-bold leading-none">
                Needs attention{#if attention.length > 0}<MissionPill label={String(attention.length)} tone="live" />{/if}
              </h2>
              {#each attention as a (slotId(a.key) + a.line)}
                <button
                  type="button"
                  class="flex items-start gap-2.5 rounded-xl border border-danger-line bg-live-soft px-3 py-2.5 text-left"
                  onclick={() => {
                    anchor = a.key.startsOn
                    selected = a.key
                    picking = true
                  }}
                >
                  <TriangleAlert size={16} class="mt-0.5 flex-none text-live-text" aria-hidden="true" />
                  <span class="flex flex-col gap-0.5"
                    ><span class="text-small font-semibold">{a.line}</span><span class="text-caption text-text-muted">{a.detail}</span
                    ></span
                  >
                </button>
              {:else}
                <p class="text-small text-text-muted">Every slot of the next week is filled.</p>
              {/each}
            </section>
            {#if selected}
              <SlotPanel
                k={selected}
                slot={selectedSlot}
                entry={pool.find(e => e.card.id === selectedSlot?.mission?.id)}
                rewards={schedule.rewards}
                {picking}
                onchange={change}
                onreplace={() => (picking = !picking)}
                onremove={() => selected && void removeSlot(selected).then(r => after(r))}
              />
            {/if}
            <PoolList {pool} slot={selected} {picking} onpick={(id: string) => selected && assign(id, selected)} />
          </div>
        </div>
      {:else if tab === 'pool'}
        <PoolList {pool} slot={null} picking={false} full onpick={() => undefined} />
      {:else if tab === 'results'}
        {#if !past}
          <LoadingBlock />
        {:else}
          <section class="overflow-x-auto rounded-card border border-line bg-surface-panel" aria-label="Results">
            <table class="w-full min-w-[640px] text-small">
              <thead class="text-left text-caption text-text-dim">
                <tr class="border-b border-surface-paused">
                  <th class="px-4 py-2.5 font-medium">Slot</th>
                  <th class="px-4 py-2.5 font-medium">Mission</th>
                  <th class="px-4 py-2.5 text-right font-medium">Players</th>
                  <th class="px-4 py-2.5 text-right font-medium">Cleared</th>
                  <th class="px-4 py-2.5 text-right font-medium">Avg time</th>
                </tr>
              </thead>
              <tbody>
                {#each [...past.slots].reverse() as s (slotId(s))}
                  <tr class="border-b border-surface-paused last:border-0">
                    <td class="px-4 py-2.5">
                      <span class="flex items-center gap-2"
                        ><MissionPill label={DIFFICULTY_LABEL[s.difficulty]} tone={DIFFICULTY_TONE[s.difficulty]} />{shortDate(s.startsOn)} ·
                        {s.period === 'daily' ? 'Daily' : 'Weekly'}</span
                      >
                    </td>
                    <td class="px-4 py-2.5 font-semibold">{s.mission?.mission.name ?? '—'}</td>
                    <td class="px-4 py-2.5 text-right">{s.players}</td>
                    <td class="px-4 py-2.5 text-right">{clearedLine(s) ?? '—'}</td>
                    <td class="px-4 py-2.5 text-right">{s.avgTimeMs === null ? '—' : fmtClock(s.avgTimeMs)}</td>
                  </tr>
                {:else}
                  <tr><td colspan="5" class="px-4 py-6 text-center text-text-muted">No slots in the last eight weeks.</td></tr>
                {/each}
              </tbody>
            </table>
          </section>
        {/if}
      {:else if !audit}
        <LoadingBlock />
      {:else}
        <section class="flex flex-col rounded-card border border-line bg-surface-panel" aria-label="Audit log">
          {#each audit as e, i (i)}
            <div
              class="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-surface-paused px-4 py-2.5 text-small last:border-0"
            >
              <span class="w-40 text-caption text-text-dim">{when(e.at)}</span>
              <span class="font-semibold">{e.admin ?? 'A deleted account'}</span>
              <span>{AUDIT_WORDS[e.action] ?? e.action}</span>
              <span class="text-text-muted">{e.target === 'rewards' ? '' : e.target.replaceAll(':', ' · ')}</span>
              <span class="text-text-muted">{detailLine(e)}</span>
            </div>
          {:else}
            <p class="px-4 py-6 text-center text-small text-text-muted">Nothing changed yet.</p>
          {/each}
        </section>
      {/if}
    </PageMain>
  {/if}
</Layout>
