<!--
  Daily & weekly missions (`#/admin/missions/:tab?`, Admin-Missions artboard; admins only): the
  Schedule (the week or month calendar, an agenda below lg; Live now, Needs attention, Rewards and the
  mission pool beside it; a slot opens in a dialog to pick, change, swap or empty it), the Mission pool,
  the Results of past slots and the Audit log. Every change answers with a toast.
-->
<script lang="ts">
  import { push } from 'svelte-spa-router'
  import { ChevronLeft, ChevronRight, TriangleAlert } from '@lucide/svelte'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import SegmentedControl from '$lib/components/stats/SegmentedControl.svelte'
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import ScheduleCalendar from '$lib/components/admin/missions/ScheduleCalendar.svelte'
  import ScheduleAgenda from '$lib/components/admin/missions/ScheduleAgenda.svelte'
  import SlotDialog from '$lib/components/admin/missions/SlotDialog.svelte'
  import LiveNowCard from '$lib/components/admin/missions/LiveNowCard.svelte'
  import RewardsCard from '$lib/components/admin/missions/RewardsCard.svelte'
  import PoolList from '$lib/components/admin/missions/PoolList.svelte'
  import PoolTable from '$lib/components/admin/missions/PoolTable.svelte'
  import ResultsTable from '$lib/components/admin/missions/ResultsTable.svelte'
  import AuditTable from '$lib/components/admin/missions/AuditTable.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Skeleton } from '$lib/components/ui/skeleton/index.js'
  import { Toast } from '$lib/components/ui/toast/index.js'
  import { currentUser } from '$lib/auth'
  import { hrefs } from '$lib/routes'
  import { createToast } from '$lib/toast'
  import { missionSetsTrail } from '$lib/admin/breadcrumbs'
  import {
    ADMIN_MISSION_TABS,
    autoFill,
    cellState,
    loadAudit,
    loadPool,
    loadSchedule,
    needsAttention,
    rangeLabel,
    removeSlot,
    saveRewards,
    seasonLabel,
    setSlot,
    slotId,
    slotTitle,
    stepAnchor,
    swapSlots,
    swapTargets,
    tabOf,
    viewDays,
    type AdminMissionSets,
    type AuditEntry,
    type PoolEntry,
    type SlotChange,
    type SlotKey,
    type View,
  } from '$lib/admin/missionSets'
  import { addDays, periodKey } from '$shared/progression'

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
  let busy = $state(false)
  /** The slot open in the dialog; `picking` opens it with the picker shown. */
  let open = $state<{ key: SlotKey; picking: boolean } | null>(null)
  const toast = createToast<{ tone: 'success' | 'error'; text: string }>(5000)

  const today = $derived(schedule?.today ?? utcToday())
  const slots = $derived(new Map((schedule?.slots ?? []).map(s => [slotId(s), s])))
  const upcomingSlots = $derived(new Map((upcoming?.slots ?? []).map(s => [slotId(s), s])))
  // Live now and Needs attention open slots outside the days shown, so the dialog reads both
  const allSlots = $derived(new Map([...upcomingSlots, ...slots]))
  const ATTENTION_SHOWN = 5
  const attention = $derived(upcoming ? needsAttention(upcoming.slots, upcoming.today) : [])
  const openSlot = $derived(open ? allSlots.get(slotId(open.key)) : undefined)

  async function reload(): Promise<void> {
    const [from, to] = [days[0] ?? anchor, days[days.length - 1] ?? anchor]
    const now = utcToday()
    const [s, u, p] = await Promise.all([loadSchedule(from, to), loadSchedule(periodKey('weekly', now), addDays(now, 13)), loadPool()])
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

  /** Runs one change: the controls wait, a toast says how it went, the schedule reloads. */
  async function write<T>(run: Promise<{ ok: T } | { error: string }>, done: (ok: T) => string): Promise<boolean> {
    busy = true
    const res = await run
    toast.show('error' in res ? { tone: 'error', text: res.error } : { tone: 'success', text: done(res.ok) })
    await reload()
    busy = false
    return 'ok' in res
  }

  const nameOf = (missionId: string) => pool?.find(e => e.card.id === missionId)?.card.mission.name ?? 'The mission'
  function assign(missionId: string, k: SlotKey): void {
    const s = allSlots.get(slotId(k))
    void write(
      setSlot(k, { missionId, xp: s?.xp ?? null, liveAt: s?.liveAt ?? 'local' }),
      () => `${nameOf(missionId)} scheduled for ${slotTitle(k)}.`,
    ).then(ok => {
      if (ok && open && slotId(open.key) === slotId(k)) open = { key: k, picking: false }
    })
  }
  function saveSettings(k: SlotKey, c: Pick<SlotChange, 'xp' | 'liveAt'>): void {
    const missionId = allSlots.get(slotId(k))?.mission?.id
    if (missionId) void write(setSlot(k, { missionId, ...c }), () => 'Slot settings saved.')
  }
  function swap(a: SlotKey, b: SlotKey): void {
    void write(swapSlots(a, b), () => `Swapped ${slotTitle(a)} and ${slotTitle(b)}.`).then(ok => ok && (open = null))
  }
  function remove(k: SlotKey): void {
    void write(removeSlot(k), () => `${slotTitle(k)} is empty now.`).then(ok => ok && (open = null))
  }
  function fill(): void {
    const [from, to] = [days[0] ?? anchor, days[days.length - 1] ?? anchor]
    void write(autoFill(from, to), n =>
      n === 0 ? 'Nothing to fill: no empty slot ahead has a mission that fits.' : `Filled ${n} empty ${n === 1 ? 'slot' : 'slots'}.`,
    )
  }
  const rewardsSaved = (r: AdminMissionSets['rewards']) => write(saveRewards(r), () => 'Default rewards saved.')
  const select = (key: SlotKey, picking = false) => (open = { key, picking })
</script>

{#snippet sub()}
  <span class="flex flex-wrap items-center gap-2">
    <span
      class="inline-flex h-[22px] items-center rounded-full border border-gold-line bg-warn-icon px-[7px] text-micro font-bold uppercase tracking-wide text-clock"
      >Staff only</span
    >
    <span class="text-small">{seasonLabel(today)} · Pick the Easy, Medium and Hard mission for each day and week.</span>
  </span>
{/snippet}

{#snippet tableSkeleton()}
  <div class="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
    {#each [0, 1, 2, 3, 4, 5] as i (i)}<Skeleton class="h-12 w-full rounded-md" />{/each}
  </div>
{/snippet}

<Layout title="Daily & weekly">
  {#if $currentUser?.isAdmin}
    <PageMain>
      <PageHeader as="div" trail={missionSetsTrail()} title="Daily & weekly missions" {sub}>
        {#snippet actions()}
          {#if tab === 'schedule'}
            <Button variant="outline" size="md" disabled={busy || !schedule} onclick={fill}>Auto-fill empty slots this {view}</Button>
          {/if}
          <Button variant="accent" size="md" href={hrefs.missionNew()}>New official mission</Button>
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

      {#if failed}
        <div class="flex flex-wrap items-center gap-3">
          <ErrorText>Couldn’t load the schedule. Check your connection and try again.</ErrorText>
          <Button variant="outline" size="sm" onclick={() => void reload()}>Try again</Button>
        </div>
      {:else if tab === 'schedule'}
        <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
          <section
            class="flex min-w-0 flex-col gap-3.5 rounded-card border border-line bg-surface-panel p-3 sm:p-[18px]"
            aria-label="Schedule"
          >
            <div class="flex flex-wrap items-center gap-2.5">
              <span class="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Previous {view}"
                  onclick={() => (anchor = stepAnchor(view, anchor, -1))}><ChevronLeft size={16} /></Button
                >
                <Button variant="outline" size="icon-sm" aria-label="Next {view}" onclick={() => (anchor = stepAnchor(view, anchor, 1))}
                  ><ChevronRight size={16} /></Button
                >
              </span>
              <h2 class="font-display text-player-name font-bold uppercase" aria-live="polite">{rangeLabel(view, anchor)}</h2>
              <Button variant="ghost" size="sm" onclick={() => (anchor = today)}>Today</Button>
              <span class="ml-auto"
                ><SegmentedControl
                  label="View"
                  value={view}
                  size="sm"
                  items={[
                    { id: 'week', label: 'Week' },
                    { id: 'month', label: 'Month' },
                  ]}
                  onchange={(id: string) => (view = id === 'month' ? 'month' : 'week')}
                /></span
              >
            </div>
            <div class="hidden flex-wrap items-center gap-x-3.5 gap-y-1 text-caption text-text-muted lg:flex" aria-hidden="true">
              <span class="flex items-center gap-1.5"
                ><span class="size-2.5 rounded-[3px] bg-accent-tint ring-1 ring-accent-line-strong"></span>Today / live</span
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
            </div>
            {#if !schedule || !pool}
              <div class="flex flex-col gap-2" aria-busy="true" aria-label="Loading the schedule">
                <Skeleton class="h-12 w-full rounded-md" />
                {#each [0, 1, 2, 3, 4] as i (i)}<Skeleton class="h-[76px] w-full rounded-md" />{/each}
              </div>
            {:else}
              <div class="hidden lg:block">
                <ScheduleCalendar
                  {view}
                  {days}
                  {slots}
                  {today}
                  rewards={schedule.rewards}
                  selected={open?.key ?? null}
                  onselect={(k: SlotKey) => select(k)}
                  ondropmission={assign}
                  ondropslot={swap}
                />
              </div>
              <div class="lg:hidden">
                <ScheduleAgenda {days} {slots} {today} onselect={(k: SlotKey) => select(k)} />
              </div>
            {/if}
          </section>

          <div class="flex flex-col gap-4">
            {#if upcoming}<LiveNowCard slots={upcomingSlots} today={upcoming.today} onselect={(k: SlotKey) => select(k)} />{/if}
            <section
              class="flex flex-col gap-2.5 rounded-card border border-line bg-surface-panel p-[18px]"
              aria-labelledby="attention-title"
            >
              <h2 id="attention-title" class="flex items-center gap-2 type-cta font-bold leading-none">
                Needs attention{#if attention.length > 0}<MissionPill label={String(attention.length)} tone="live" />{/if}
              </h2>
              {#if !upcoming}
                <Skeleton class="h-14 w-full rounded-xl" />
              {:else}
                {#each attention.slice(0, ATTENTION_SHOWN) as a (slotId(a.key) + a.line)}
                  <button
                    type="button"
                    class="flex items-start gap-2.5 rounded-xl border border-danger-line bg-live-soft px-3 py-2.5 text-left hover:border-live focus-visible:outline-2 focus-visible:outline-accent"
                    onclick={() => {
                      anchor = a.key.startsOn
                      select(a.key, true)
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
                {#if attention.length > ATTENTION_SHOWN}
                  <p class="text-caption text-text-muted">
                    And {attention.length - ATTENTION_SHOWN} more. Auto-fill fills the empty slots of the days shown.
                  </p>
                {/if}
              {/if}
            </section>
            {#if schedule}<RewardsCard rewards={schedule.rewards} onsave={rewardsSaved} />{/if}
            {#if pool}<div class="hidden lg:block"><PoolList {pool} /></div>{/if}
          </div>
        </div>
      {:else if tab === 'pool'}
        {#if pool}<PoolTable {pool} />{:else}{@render tableSkeleton()}{/if}
      {:else if tab === 'results'}
        {#if past}<ResultsTable slots={past.slots} />{:else}{@render tableSkeleton()}{/if}
      {:else if audit && pool}
        <AuditTable entries={audit} {pool} />
      {:else}
        {@render tableSkeleton()}
      {/if}
    </PageMain>
  {/if}
</Layout>

{#if open && schedule && pool}
  {@const k = open.key}
  <!-- Remounted when the saved slot changes, so the dialog's form starts from what's saved -->
  {#key `${slotId(k)}:${openSlot?.mission?.id}:${openSlot?.xp}:${openSlot?.liveAt}:${open.picking}`}
    <SlotDialog
      {k}
      slot={openSlot}
      status={cellState(k, openSlot, today)}
      {pool}
      rewards={schedule.rewards}
      swaps={swapTargets(k, days, allSlots, today)}
      {busy}
      picking={open.picking}
      onassign={(id: string) => assign(id, k)}
      onsave={(c: Pick<SlotChange, 'xp' | 'liveAt'>) => saveSettings(k, c)}
      onswap={(to: SlotKey) => swap(k, to)}
      onremove={() => remove(k)}
      onclose={() => (open = null)}
    />
  {/key}
{/if}

{#if $toast}
  {#key $toast.id}
    <Toast tone={$toast.value.tone} onclose={toast.dismiss}>{$toast.value.text}</Toast>
  {/key}
{/if}
