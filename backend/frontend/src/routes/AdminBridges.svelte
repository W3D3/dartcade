<!-- Admin Bridges page (`#/admin/bridges`): every board's bridge. Counts on top (versions, OS, detection,
     Board Manager, level, channel, last connected), then a table of every bridge, filtered from the address;
     a chart's bar or legend item filters the table too. A row opens the bridge in full, read only. -->
<script lang="ts">
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import { Skeleton } from '$lib/components/ui/skeleton'
  import { get } from 'svelte/store'
  import { push, querystring, replace } from 'svelte-spa-router'
  import { RefreshCw, X } from '@lucide/svelte'
  import { createColumnHelper, renderSnippet, type SortingState } from '@tanstack/svelte-table'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import StatTile from '$lib/components/stats/StatTile.svelte'
  import ChartCard from '$lib/components/stats/ChartCard.svelte'
  import CountBars from '$lib/components/admin/bridges/CountBars.svelte'
  import Donut from '$lib/components/admin/bridges/Donut.svelte'
  import BridgeDrawer from '$lib/components/admin/bridges/BridgeDrawer.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { SearchInput } from '$lib/components/ui/input/index.js'
  import { Select } from '$lib/components/ui/select/index.js'
  import { DataTable, type Features } from '$lib/components/ui/data-table/index.js'
  import { currentUser } from '$lib/auth'
  import { hrefs } from '$lib/routes'
  import { bridgesTrail } from '$lib/admin/breadcrumbs'
  import { CLOCK_SKEW_WARN_S } from '$shared/boardDiagnostics.js'
  import {
    CAMERA_LABELS,
    NO_FILTERS,
    sourceKey,
    sourceLabel,
    lastSeenLabel,
    channelLabel,
    filtersFrom,
    filtersQuery,
    levelLabel,
    versionLabel,
    loadBridges,
    matches,
    osKey,
    osLabel,
    seenText,
    type AdminBridge,
    type AdminBridges,
    type BridgeCount,
    type BridgeFilters,
  } from '$lib/admin/bridges'

  // Not an admin: nothing to see here (signed-out users are sent to the login page by App)
  $effect(() => {
    if ($currentUser && !$currentUser.isAdmin) void push('/')
  })

  let data = $state<AdminBridges | null>(null)
  let loadError = $state('')
  let loading = $state(false)
  let now = $state(new Date())

  async function refresh(): Promise<void> {
    loading = true
    const d = await loadBridges().catch(() => null)
    loading = false
    if (!d) {
      loadError = "Couldn't load the bridges."
      return
    }
    data = d
    now = new Date()
    loadError = ''
  }
  $effect(() => {
    if ($currentUser?.isAdmin) void refresh()
  })

  let filters = $state<BridgeFilters>(filtersFrom(get(querystring) ?? ''))
  function setFilter<K extends keyof BridgeFilters>(key: K, value: BridgeFilters[K]): void {
    filters = { ...filters, [key]: value }
    const q = filtersQuery(filters)
    void replace(q ? `/admin/bridges?${q}` : '/admin/bridges')
  }
  const filtered = $derived(data ? data.bridges.filter(b => matches(b, filters)) : [])
  const anyFilter = $derived(filtersQuery({ ...filters, q: '' }) !== '' || filters.q !== '')

  let open = $state<AdminBridge | null>(null)
  let sorting = $state<SortingState>([])

  const options = (counts: BridgeCount[], label: (k: string) => string, all: string) => [
    { value: '', label: all },
    ...counts.map(c => ({ value: c.key, label: `${label(c.key)} (${c.count})` })),
  ]
  const share = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}% of all` : undefined)

  const helper = createColumnHelper<Features, AdminBridge>()
  const columns = helper.columns([
    helper.accessor('name', { id: 'board', header: 'Board', cell: info => renderSnippet(boardCell, info.row.original) }),
    helper.accessor(b => b.version ?? '', {
      id: 'version',
      header: 'Version',
      cell: info => renderSnippet(versionCell, info.row.original),
    }),
    helper.accessor(b => osKey(b), { id: 'os', header: 'OS', cell: info => osLabel(info.getValue()) }),
    helper.accessor(b => b.source ?? 'unknown', {
      id: 'detection',
      header: 'Detection',
      cell: info => renderSnippet(detectionCell, info.row.original),
    }),
    helper.accessor(b => b.bmVersion ?? '', { id: 'bm', header: 'Board Manager', cell: info => info.getValue() || '—' }),
    helper.accessor('channel', { header: 'Channel', cell: info => channelLabel(info.getValue()) }),
    helper.accessor(b => b.level ?? 0, { id: 'level', header: 'Level', cell: info => info.row.original.level ?? '—' }),
    helper.accessor(b => (b.online ? Infinity : b.seenAt ? Date.parse(b.seenAt) : 0), {
      id: 'seen',
      header: 'Last seen',
      cell: info => renderSnippet(seenCell, info.row.original),
    }),
  ])
</script>

{#snippet onlineDot(b: AdminBridge)}
  <span class="size-2 shrink-0 rounded-full {b.online ? 'bg-accent' : 'bg-line-3'}" aria-hidden="true"></span>
{/snippet}

{#snippet boardCell(b: AdminBridge)}
  <div class="flex min-w-0 flex-col">
    <span class="truncate font-semibold">{b.name}</span>
    <a href={hrefs.profile(b.owner.id)} class="truncate text-caption text-text-muted" onclick={e => e.stopPropagation()}>{b.owner.name}</a>
  </div>
{/snippet}

{#snippet versionCell(b: AdminBridge)}
  <span class="inline-flex items-center gap-2 whitespace-nowrap">
    {b.version ?? '—'}
    {#if b.update}
      <span class="rounded-full border border-warn-line px-1.5 text-micro text-warn" title="{b.update} is out for its channel"
        >Update {b.update}</span
      >
    {/if}
  </span>
{/snippet}

{#snippet detectionCell(b: AdminBridge)}
  <span class="inline-flex flex-col">
    {sourceLabel(sourceKey(b))}
    {#if b.camera && b.camera !== 'ok'}<span class="text-caption text-warn">{CAMERA_LABELS[b.camera]}</span>{/if}
  </span>
{/snippet}

{#snippet seenCell(b: AdminBridge)}
  <span class="inline-flex items-center gap-2 whitespace-nowrap">
    {@render onlineDot(b)}{seenText(b, now)}
    {#if b.clockSkewS !== null && Math.abs(b.clockSkewS) > CLOCK_SKEW_WARN_S}
      <span class="text-caption text-warn" title="Its clock is off by {Math.round(b.clockSkewS)} s">clock off</span>
    {/if}
  </span>
{/snippet}

{#snippet narrowRow(b: AdminBridge)}
  <!-- The table's cards take no row click: the card is the button -->
  <button
    type="button"
    class="flex w-full cursor-pointer flex-col gap-1 p-3 text-left hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent"
    aria-label="Open the bridge of {b.name}"
    onclick={() => (open = b)}
  >
    <span class="flex w-full items-center gap-2">
      {@render onlineDot(b)}<span class="min-w-0 flex-1 truncate font-semibold">{b.name}</span>
      <span class="text-caption text-text-muted">{seenText(b, now)}</span>
    </span>
    <span class="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-text-muted">
      {@render versionCell(b)}
      <span>{osLabel(osKey(b))}</span>
      <span>{sourceLabel(sourceKey(b))}</span>
      <span>{b.owner.name}</span>
    </span>
  </button>
{/snippet}

{#snippet emptyState()}
  {data?.bridges.length ? 'No bridge matches these filters.' : 'No board has been paired yet.'}
{/snippet}

<Layout title="Bridges">
  {#if $currentUser?.isAdmin}
    <PageMain>
      <header class="flex flex-wrap items-end justify-between gap-3">
        <PageHeader
          as="div"
          trail={bridgesTrail()}
          title="Bridges"
          sub={data?.latest
            ? `Every board's bridge. Latest release: ${data.latest}`
            : "Every board's bridge, its version, machine and detection"}
        />
        <Button variant="outline" size="md" aria-label="Refresh" class="w-11 px-0" disabled={loading} onclick={() => void refresh()}>
          <RefreshCw size={16} />
        </Button>
      </header>

      {#if loadError}<ErrorText>{loadError}</ErrorText>{/if}

      {#if data}
        {@const t = data.totals}
        <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-testid="bridge-kpis">
          <StatTile label="Bridges" value={String(t.total)} sub="One per paired board" />
          <StatTile
            label="Online now"
            value={String(t.online)}
            sub={share(t.online, t.total)}
            spark={data.onlineHourly.length > 1 ? data.onlineHourly.map(h => h.bridges) : undefined}
          />
          <StatTile label="Stale" value={String(t.stale)} sub="Offline over 7 days" />
          <StatTile
            label="On the latest"
            value={t.onLatest === null ? '—' : String(t.onLatest)}
            sub={data.latest ? `${data.latest} or newer` : 'No release known'}
          />
          <StatTile label="Early access" value={String(t.early)} sub="On the early access channel" />
          <StatTile label="Dartcade Vision" value={String(t.cameras)} sub="Scoring with their own cameras" />
        </div>

        <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ChartCard title="Bridge versions" note={data.latest ? `latest ${data.latest} in lime, older in amber` : undefined}>
            <CountBars
              label="Bridges per version"
              items={data.versions.map(v => ({
                key: v.key,
                label: versionLabel(v.key),
                count: v.count,
                tone: v.state === 'latest' ? 'accent' : v.state === 'outdated' ? 'warn' : undefined,
              }))}
              selected={filters.version}
              onpick={(k: string) => setFilter('version', k)}
            />
          </ChartCard>
          <ChartCard title="Operating system">
            <Donut
              label="Bridges per OS"
              items={data.os.map(c => ({ key: c.key, label: osLabel(c.key), count: c.count }))}
              selected={filters.os}
              onpick={(k: string) => setFilter('os', k)}
            />
          </ChartCard>
          <ChartCard title="Detection">
            <Donut
              label="Bridges per detection source"
              items={data.sources.map(c => ({ key: c.key, label: sourceLabel(c.key), count: c.count }))}
              selected={filters.source}
              onpick={(k: string) => setFilter('source', k)}
            />
          </ChartCard>
          <ChartCard title="Release channel">
            <Donut
              label="Bridges per release channel"
              items={data.channels.map(c => ({ key: c.key, label: channelLabel(c.key), count: c.count }))}
              selected={filters.channel}
              onpick={(k: string) => setFilter('channel', k)}
            />
          </ChartCard>
          <ChartCard title="Board Manager versions" note="Board Manager bridges">
            <CountBars label="Bridges per Board Manager version" items={data.bmVersions.map(c => ({ ...c, label: c.key }))} />
          </ChartCard>
          <ChartCard title="Last connected">
            <CountBars
              label="Bridges by when they were last connected"
              items={data.lastSeen.map(c => ({
                ...c,
                label: lastSeenLabel(c.key),
                tone: c.key === 'online' ? 'accent' : c.key === 'older' ? 'warn' : undefined,
              }))}
            />
          </ChartCard>
          <ChartCard title="Protocol level" note="the adbridge level each bridge speaks">
            <CountBars label="Bridges per protocol level" items={data.levels.map(c => ({ ...c, label: levelLabel(c.key) }))} />
          </ChartCard>
        </div>

        <section class="flex flex-col gap-3" aria-labelledby="bridges-table-title">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="bridges-table-title" class="text-body-lg font-semibold">All bridges</h2>
            <span class="text-small text-text-muted" data-testid="bridge-count">{filtered.length} of {data.bridges.length}</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <SearchInput
              value={filters.q}
              oninput={(v: string) => setFilter('q', v)}
              label="Board or owner"
              class="w-full sm:max-w-[260px]"
            />
            <Select
              label="Status"
              value={filters.status}
              options={[
                { value: '', label: 'Online and offline' },
                { value: 'online', label: 'Online' },
                { value: 'offline', label: 'Offline' },
              ]}
              onchange={(v: string) => setFilter('status', v === 'online' || v === 'offline' ? v : '')}
            />
            <Select
              label="Version"
              value={filters.version}
              options={options(data.versions, versionLabel, 'Every version')}
              onchange={(v: string) => setFilter('version', v)}
            />
            <Select
              label="OS"
              value={filters.os}
              options={options(data.os, osLabel, 'Every OS')}
              onchange={(v: string) => setFilter('os', v)}
            />
            <Select
              label="Detection"
              value={filters.source}
              options={options(data.sources, k => sourceLabel(k), 'Every detection')}
              onchange={(v: string) => setFilter('source', v)}
            />
            <Select
              label="Channel"
              value={filters.channel}
              options={options(data.channels, channelLabel, 'Every channel')}
              onchange={(v: string) => setFilter('channel', v)}
            />
            {#if anyFilter}
              <Button
                variant="ghost"
                size="md"
                onclick={() => {
                  filters = { ...NO_FILTERS }
                  void replace('/admin/bridges')
                }}><X size={16} />Clear</Button
              >
            {/if}
          </div>
          <DataTable
            data={filtered}
            {columns}
            bind:sorting
            {emptyState}
            {narrowRow}
            onrowclick={(b: AdminBridge) => (open = b)}
            rowLabel={(b: AdminBridge) => `Open the bridge of ${b.name}`}
            isSelected={(b: AdminBridge) => b.id === open?.id}
            tableClass="min-w-[920px]"
          />
        </section>
      {:else if !loadError}
        <LoadingBlock label="Loading the bridges">
          {#snippet skeleton()}
            <div class="flex flex-col gap-4 md:gap-5">
              <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                {#each [0, 1, 2, 3, 4, 5] as i (i)}<Skeleton class="h-24 rounded-card" />{/each}
              </div>
              <Skeleton class="h-72 rounded-card" />
              <Skeleton class="h-96 rounded-card" />
            </div>
          {/snippet}
        </LoadingBlock>
      {/if}
    </PageMain>
  {/if}
</Layout>

{#if open}
  <BridgeDrawer bridge={open} {now} onclose={() => (open = null)} />
{/if}
