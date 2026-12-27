<script lang="ts">
  // Stats' Overview tab (Stats.dc.html and Stats-<Mode>.dc.html; History is the other tab): one page for
  // every game mode, so the header, the range and the mode tabs stay put and only the numbers below
  // change. X01's page counts a range of legs or days, each compared with the same range before, with
  // its own filters; the other modes count a period. The range and filters live in the querystring
  // (#/stats?range=days30&kind=ranked, #/stats/cricket?range=all) so Back, reload and a shared link
  // keep them; the server picks the start score and out rule you played most when none is asked for.
  import { hrefs } from '$lib/routes'
  import { querystring, replace } from 'svelte-spa-router'
  import Layout from '$lib/components/Layout.svelte'
  import HubTabs from '$lib/components/HubTabs.svelte'
  import { Play } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button'
  import { Chip } from '$lib/components/ui/chip'
  import { Select } from '$lib/components/ui/select'
  import { Skeleton } from '$lib/components/ui/skeleton'
  import StatsRangePicker from '$lib/components/stats/StatsRangePicker.svelte'
  import StatsSkeleton from '$lib/components/stats/StatsSkeleton.svelte'
  import StatsState from '$lib/components/stats/StatsState.svelte'
  import StatsModeTabs from '$lib/components/stats/StatsModeTabs.svelte'
  import StatsOverview from '$lib/components/stats/StatsOverview.svelte'
  import StatsScoring from '$lib/components/stats/StatsScoring.svelte'
  import StatsCheckout from '$lib/components/stats/StatsCheckout.svelte'
  import CricketStats from '$lib/components/stats/CricketStats.svelte'
  import AtcStats from '$lib/components/stats/AtcStats.svelte'
  import P121Stats from '$lib/components/stats/P121Stats.svelte'
  import KillerStats from '$lib/components/stats/KillerStats.svelte'
  import Bobs27Stats from '$lib/components/stats/Bobs27Stats.svelte'
  import HiloStats from '$lib/components/stats/HiloStats.svelte'
  import { flag, flagsLoaded } from '$lib/flags'
  import { loadingGate } from '$lib/loadingGate.svelte'
  import { readParam, setParam } from '$lib/urlState'
  import { plural } from '$lib/fmt'
  import { StatsData, type StatsRequest } from '$lib/stats/data.svelte'
  import { DEFAULT_PERIOD, PERIOD_IDS, modeHref, modeName } from '$lib/stats/modes'
  import { KINDS, KIND_IDS, OUT_IDS, OUT_LABELS, RANGE_IDS, compareNote, rangeNoun } from '$lib/stats/view'
  import { isStatsMode, type StatsMode } from '$shared/statsModes'

  let { params }: { params: { mode: string | null } } = $props()
  // X01's page is bare /stats, another mode's names it; a mode without a page here goes to X01's
  const mode = $derived<StatsMode | null>(
    params.mode === null ? 'x01' : isStatsMode(params.mode) && params.mode !== 'x01' ? params.mode : null,
  )

  const enabled = flag('stats.enabled')
  // Without the Overview, Stats is its History tab
  $effect(() => {
    if ($flagsLoaded && !$enabled) void replace(hrefs.history().slice(1))
    else if (mode === null) void replace(hrefs.stats().slice(1))
  })

  const request = $derived.by((): StatsRequest | null => {
    if (mode === null) return null
    if (mode !== 'x01') return { mode, query: { range: readParam($querystring, 'range', PERIOD_IDS, DEFAULT_PERIOD) } }
    const n = Number(new URLSearchParams($querystring ?? '').get('start'))
    return {
      mode,
      query: {
        range: readParam($querystring, 'range', RANGE_IDS, 'legs50'),
        kind: readParam($querystring, 'kind', KIND_IDS, 'all'),
        out: readParam($querystring, 'out', OUT_IDS, undefined),
        start: Number.isInteger(n) && n >= 2 ? n : undefined,
      },
    }
  })
  const range = $derived(request?.query.range ?? DEFAULT_PERIOD)

  const data = new StatsData()
  $effect(() => {
    if ($enabled && request) data.load(request)
  })
  const retry = () => request && data.load(request)

  // This mode's numbers: the last ones stay on screen while another range loads, another mode's never
  const shown = $derived(data.shown?.mode === mode ? data.shown : null)
  // The skeleton only stands in for a mode's first numbers; it shows after a short wait and is held a moment
  const gate = loadingGate(() => shown === null && !data.failed)

  const x01 = $derived(shown?.mode === 'x01' ? shown.stats : null)
  const empty = $derived(
    shown === null
      ? false
      : shown.mode === 'x01'
        ? shown.stats.totalLegs === 0 && shown.stats.options.starts.length === 0
        : shown.stats.games === 0,
  )

  // Nothing played: X01 says what shows up, another mode whether a longer period would help
  const emptyCopy = $derived.by(() => {
    if (mode === 'x01' || mode === null)
      return { title: 'No stats yet', text: 'Finish an X01 game and your averages, scoring and checkouts show up here.' }
    const name = modeName(mode)
    return range === 'all'
      ? { title: 'No stats yet', text: `Finish a game of ${name} and your numbers show up here.` }
      : { title: `No ${name} in ${rangeNoun(range)}`, text: `Try a longer period, or play a game of ${name}.` }
  })

  const playLabel = $derived(`Play ${modeName(mode ?? 'x01')}`)

  const param = (key: string, value: string | null) => setParam('/stats', $querystring, key, value)
  const pickStart = (v: string) => param('start', v)
  const pickKind = (v: string) => param('kind', v === 'all' ? null : v)
  const pickOut = (v: string) => param('out', v)

  const SECTIONS = [
    { id: 'stats-overview', label: 'Overview' },
    { id: 'stats-scoring', label: 'Scoring' },
    { id: 'stats-checkout', label: 'Checkout' },
  ]
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const CHIP = 'h-8 min-w-0 rounded-full border-line-2 px-3 text-[13px] text-ink-2'
</script>

<Layout title="Stats">
  <main class="flex min-h-0 grow flex-col gap-4 overflow-y-auto p-4 md:px-8 md:py-10 xl:px-11">
    <HubTabs
      hub="stats"
      sub={mode === 'x01'
        ? 'How you’ve been playing, and whether it’s getting better.'
        : 'Your numbers, game by game. Guests and other players aren’t counted.'}
    >
      {#snippet actions()}{#if mode}<StatsRangePicker {mode} {range} />{/if}{/snippet}
    </HubTabs>

    {#if mode}
      <div class="flex flex-wrap items-end gap-x-5 gap-y-2 border-b border-surface-paused">
        <StatsModeTabs current={mode} {range} note={x01 && !empty ? plural(x01.totalLegs, 'leg') : undefined} />
        {#if mode === 'x01' && !empty && !data.failed}
          <div class="flex flex-wrap gap-2 pb-2.5 md:ml-auto">
            {#if x01}
              <Select
                label="Start score"
                class={CHIP}
                value={String(x01.applied.start)}
                options={x01.options.starts.map(s => ({ value: String(s), label: String(s) }))}
                onchange={pickStart}
              />
              <Select label="Matches" class={CHIP} value={x01.applied.kind} options={KINDS} onchange={pickKind} />
              <Select
                label="Out rule"
                class={CHIP}
                value={x01.applied.out ?? 'double'}
                options={x01.options.outModes.map(o => ({ value: o, label: OUT_LABELS[o] }))}
                onchange={pickOut}
              />
            {:else}
              {#each ['501', 'All matches', 'Double out'] as label (label)}
                <Skeleton class="rounded-full pr-9 pl-3 text-small leading-8">{label}</Skeleton>
              {/each}
            {/if}
          </div>
        {/if}
      </div>

      {#if data.failed}
        <StatsState kind="error" onretry={retry} />
      {:else if gate.holding}
        <StatsSkeleton {mode} revealed={gate.revealed} />
      {:else if shown}
        <div
          class="flex flex-col gap-4 transition-opacity duration-200 {data.loading ? 'opacity-60' : ''} {gate.waited ? 'fade-in' : ''}"
          aria-busy={data.loading}
        >
          {#if empty}
            <StatsState kind="empty" title={emptyCopy.title} text={emptyCopy.text}>
              {#snippet action()}
                <Button href={hrefs.play(undefined, mode ?? 'x01')} variant="accent"><Play size={16} />{playLabel}</Button>
                {#if mode && mode !== 'x01' && range !== 'all'}
                  <Button href={modeHref(mode, 'all')} variant="outline">Show all time</Button>
                {/if}
              {/snippet}
            </StatsState>
          {:else if shown.mode === 'x01'}
            {@const note = compareNote(shown.stats.applied.range, shown.stats.before)}
            <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <nav aria-label="Sections" class="flex gap-1.5">
                {#each SECTIONS as s (s.id)}<Chip variant="plain" onclick={() => jump(s.id)}>{s.label}</Chip>{/each}
              </nav>
              {#if note}<span class="text-[12px] text-text-dim">{note}</span>{/if}
            </div>
            {#if shown.stats.window.legs === 0}
              <p class="text-[15px] text-text-muted">No legs in this range with these filters. Try a longer range or another filter.</p>
            {:else}
              <StatsOverview stats={shown.stats} />
              <StatsScoring stats={shown.stats} />
              <StatsCheckout stats={shown.stats} />
            {/if}
          {:else if shown.mode === 'hilo'}
            <HiloStats stats={shown.stats} />
          {:else if shown.mode === 'killer'}
            <KillerStats stats={shown.stats} />
          {:else if shown.mode === 'p121'}
            <P121Stats stats={shown.stats} />
          {:else if shown.mode === 'bobs27'}
            <Bobs27Stats stats={shown.stats} />
          {:else if shown.mode === 'atc'}
            <AtcStats stats={shown.stats} />
          {:else}
            <CricketStats stats={shown.stats} />
          {/if}
        </div>
      {/if}
    {/if}
  </main>
</Layout>
