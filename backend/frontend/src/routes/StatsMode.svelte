<script lang="ts">
  // Stats' Overview for a game mode other than X01 (Stats-Cricket.dc.html and its siblings; X01's is
  // Stats.svelte): the period, the mode tabs, then the mode's numbers from GET /api/stats/<mode>.
  // The period lives in the querystring (#/stats/cricket?range=all) so Back, reload and a link keep it.
  import { hrefs } from '$lib/routes'
  import { querystring, replace } from 'svelte-spa-router'
  import Layout from '$lib/components/Layout.svelte'
  import HubTabs from '$lib/components/HubTabs.svelte'
  import SegmentedControl from '$lib/components/stats/SegmentedControl.svelte'
  import StatsState from '$lib/components/stats/StatsState.svelte'
  import StatsModeTabs from '$lib/components/stats/StatsModeTabs.svelte'
  import CricketStats from '$lib/components/stats/CricketStats.svelte'
  import AtcStats from '$lib/components/stats/AtcStats.svelte'
  import P121Stats from '$lib/components/stats/P121Stats.svelte'
  import KillerStats from '$lib/components/stats/KillerStats.svelte'
  import {
    api,
    type AtcStats as AtcData,
    type CricketStats as CricketData,
    type KillerStats as KillerData,
    type P121Stats as P121Data,
    type StatsPeriod,
  } from '$lib/api'
  import { flag, flagsLoaded } from '$lib/flags'
  import { createRequestGuard } from '$lib/requestGuard'
  import { readParam } from '$lib/urlState'
  import { DEFAULT_PERIOD, PERIODS, PERIOD_IDS, modeHref, modeName } from '$lib/stats/modes'
  import { rangeNoun } from '$lib/stats/view'
  import { isStatsMode, type StatsMode } from '$shared/statsModes'

  // One entry per mode with its own page here: how it loads, so a new mode fails typecheck until it has one
  type PageMode = Exclude<StatsMode, 'x01'>
  type Loaded =
    | { mode: 'atc'; stats: AtcData }
    | { mode: 'cricket'; stats: CricketData }
    | { mode: 'killer'; stats: KillerData }
    | { mode: 'p121'; stats: P121Data }
  const LOADERS: { [M in PageMode]: (range: StatsPeriod) => Promise<Extract<Loaded, { mode: M }> | null> } = {
    atc: async range => {
      const { data } = await api.GET('/api/stats/atc', { params: { query: { range } } })
      return data ? { mode: 'atc', stats: data } : null
    },
    cricket: async range => {
      const { data } = await api.GET('/api/stats/cricket', { params: { query: { range } } })
      return data ? { mode: 'cricket', stats: data } : null
    },
    killer: async range => {
      const { data } = await api.GET('/api/stats/killer', { params: { query: { range } } })
      return data ? { mode: 'killer', stats: data } : null
    },
    p121: async range => {
      const { data } = await api.GET('/api/stats/p121', { params: { query: { range } } })
      return data ? { mode: 'p121', stats: data } : null
    },
  }

  let { params }: { params: { mode: string } } = $props()
  const mode = $derived(isStatsMode(params.mode) && params.mode !== 'x01' ? params.mode : null)

  const enabled = flag('stats.enabled')
  // Without the Overview, Stats is its History tab; a mode without a page here is X01's
  $effect(() => {
    if ($flagsLoaded && !$enabled) void replace(hrefs.history().slice(1))
    else if (mode === null) void replace(hrefs.stats().slice(1))
  })
  const requests = createRequestGuard()
  const range = $derived(readParam($querystring, 'range', PERIOD_IDS, DEFAULT_PERIOD))

  let loaded = $state<Loaded | null>(null)
  let error = $state(false)

  async function load(m: PageMode, r: StatsPeriod) {
    const token = requests.start()
    error = false
    const data = await LOADERS[m](r).catch(() => null)
    if (!requests.isCurrent(token)) return
    if (data) loaded = data
    else error = true
  }
  $effect(() => {
    if ($enabled && mode) void load(mode, range)
  })
  const retry = () => mode && void load(mode, range)

  // The numbers on screen until the next ones arrive are the last mode's: show them only for this one
  const shown = $derived(loaded && loaded.mode === mode ? loaded : null)
</script>

<Layout title="Stats">
  <main class="flex min-h-0 grow flex-col gap-4 overflow-y-auto p-4 md:px-8 md:py-10 xl:px-11">
    <HubTabs hub="stats" sub="Your numbers, game by game. Guests and other players aren’t counted." />
    {#if $enabled && mode}
      <div class="flex flex-wrap gap-2">
        <SegmentedControl label="Period" value={range} items={PERIODS.map(p => ({ ...p, href: modeHref(mode, p.id) }))} />
      </div>
    {/if}

    {#if !$enabled || !mode}
      <StatsState kind="loading" />
    {:else}
      <div class="flex border-b border-surface-paused">
        <StatsModeTabs current={mode} {range} />
      </div>
      {#if error}
        <StatsState kind="error" onretry={retry} />
      {:else if !shown}
        <StatsState kind="loading" />
      {:else if shown.stats.games === 0}
        <StatsState
          kind="empty"
          title={range === 'all' ? 'No stats yet' : `No ${modeName(mode)} in ${rangeNoun(range)}`}
          text={range === 'all'
            ? `Finish a game of ${modeName(mode)} and your numbers show up here.`
            : `Try a longer period, or play a game of ${modeName(mode)}.`}
        >
          {#snippet action()}<a class="underline" href={hrefs.play()}>Play</a>{/snippet}
        </StatsState>
      {:else if shown.mode === 'killer'}
        <KillerStats stats={shown.stats} />
      {:else if shown.mode === 'p121'}
        <P121Stats stats={shown.stats} />
      {:else if shown.mode === 'atc'}
        <AtcStats stats={shown.stats} />
      {:else}
        <CricketStats stats={shown.stats} />
      {/if}
    {/if}
  </main>
</Layout>
