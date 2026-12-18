<script lang="ts">
  import { plural } from '$lib/fmt'
  import { Spinner } from '$lib/components/ui/spinner'
  // The Coach page (Coach-Review): counts over your last 50 legs, then every coached leg grouped by
  // its game, filtered server-side, each opening its leg review. The filter lives in the querystring
  // (#/coach?filter=lost) so back and forward step through it. The canvas's Recommendations tab
  // isn't built, so there is no tab strip.
  import { hrefs } from '$lib/routes'
  import { querystring } from 'svelte-spa-router'
  import { ChevronRight, Clock, Target } from '@lucide/svelte'
  import Layout from '$lib/components/Layout.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import EmptyState from '$lib/components/lobby/EmptyState.svelte'
  import CountCards from '$lib/components/coach/CountCards.svelte'
  import CoachTargetSelect from '$lib/components/coach/CoachTargetSelect.svelte'
  import { Button } from '$lib/components/ui/button'
  import { api, type CoachLegCounts, type CoachLegPage, type CoachLegRow } from '$lib/api'
  import { flag, flagsLoaded } from '$lib/flags'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import LegRowsSkeleton from '$lib/components/coach/LegRowsSkeleton.svelte'
  import CoachGame from '$lib/components/coach/CoachGame.svelte'
  import ListSkeleton from '$lib/components/coach/ListSkeleton.svelte'
  import { Chip } from '$lib/components/ui/chip'
  import {
    COACH_FILTERS,
    COACH_FILTER_IDS,
    LEG_COLUMNS as COLUMNS,
    groupByGame,
    needsAnotherPage,
    shouldRefresh,
    type CoachFilter,
  } from '$lib/coach/list'
  import { readParam } from '$lib/urlState'
  import { formatWhen } from '$lib/history'
  import { createRequestGuard } from '$lib/requestGuard'

  const enabled = flag('coach.enabled')
  const requests = createRequestGuard()
  const filter = $derived<CoachFilter>(readParam($querystring, 'filter', COACH_FILTER_IDS, 'all'))

  let counts = $state<CoachLegCounts | null>(null)
  let legs = $state<CoachLegRow[]>([])
  let nextCursor = $state<string | null>(null)
  let updatedAt = $state<string | null>(null)
  let loading = $state(true)
  let loadingMore = $state(false)
  let error = $state('')
  let loadMoreError = $state('')
  // The first request is slow while the server reviews games (after an update): say so after a moment
  let slow = $state(false)
  // How many of your latest games the server still has to review; while some do, the page asks again
  let pending = $state(0)
  let refreshing = $state(false)
  const now = new Date()

  const games = $derived(groupByGame(legs))
  const updated = $derived.by(() => {
    if (!updatedAt) return null
    const w = formatWhen(updatedAt, now)
    return w.day === 'Today' ? w.time : `${w.day} ${w.time}`
  })

  async function fetchPage(f: CoachFilter, cursor: string | null): Promise<CoachLegPage> {
    const { data } = await api.GET('/api/coach/legs', { params: { query: { filter: f, ...(cursor !== null && { cursor }) } } })
    if (!data) throw new Error("Couldn't load your legs")
    return data
  }

  /** Shows `page` (the last one fetched) with `rows`, the whole list */
  function show(page: CoachLegPage, rows: CoachLegRow[]) {
    counts = page.counts
    updatedAt = page.updatedAt
    legs = rows
    nextCursor = page.nextCursor
    pending = page.pending
  }

  async function load(f: CoachFilter, cursor: string | null, token: number) {
    const page = await fetchPage(f, cursor)
    if (requests.isCurrent(token)) show(page, cursor === null ? page.legs : [...legs, ...page.legs]) // else a newer filter took over
  }

  /** Asks again while reviews are being built: as many rows as the user has open, swapped in at once */
  async function refresh(f: CoachFilter, shown: number, token: number) {
    refreshing = true
    try {
      let page = await fetchPage(f, null)
      const rows = [...page.legs]
      while (requests.isCurrent(token) && needsAnotherPage(rows.length, shown, page.nextCursor)) {
        page = await fetchPage(f, page.nextCursor)
        rows.push(...page.legs)
      }
      if (requests.isCurrent(token)) show(page, rows)
    } catch {
      if (requests.isCurrent(token)) pending = 0 // a failed ask stops asking
    } finally {
      refreshing = false
    }
  }

  /** Loads the first page for filter `f`, replacing the list */
  function reload(f: CoachFilter) {
    const token = requests.start()
    loading = true
    loadingMore = false
    error = ''
    loadMoreError = ''
    slow = false
    const slowTimer = setTimeout(() => (slow = true), 1500)
    load(f, null, token)
      .catch((e: unknown) => {
        if (requests.isCurrent(token)) error = e instanceof Error ? e.message : "Couldn't load your legs"
      })
      .finally(() => {
        clearTimeout(slowTimer)
        if (requests.isCurrent(token)) loading = false
      })
  }

  // While the server is still reviewing recent games, ask again a second after the last answer: each
  // request reviews up to 10 more. Runs again when `refreshing` turns off, so asks never overlap.
  $effect(() => {
    if (!shouldRefresh(pending, loading || loadingMore || refreshing)) return
    const token = requests.current()
    const f = filter
    const shown = legs.length
    const timer = setTimeout(() => void refresh(f, shown, token), 1000)
    return () => clearTimeout(timer)
  })
  // Leaving the page drops the request in flight, so a refresh stops fetching pages
  $effect(() => () => void requests.start())

  // A new filter (or the flag turning on) starts over
  $effect(() => {
    if ($enabled) reload(filter)
  })

  async function more() {
    if (nextCursor === null || loadingMore || refreshing) return
    const token = requests.current()
    loadingMore = true
    loadMoreError = ''
    try {
      await load(filter, nextCursor, token)
    } catch (e) {
      if (requests.isCurrent(token)) loadMoreError = e instanceof Error ? e.message : "Couldn't load more legs"
    } finally {
      if (requests.isCurrent(token)) loadingMore = false
    }
  }
</script>

<Layout title="Coach">
  <main class="flex min-h-0 grow flex-col gap-4 overflow-y-auto p-4 md:gap-[22px] md:px-8 md:py-10 xl:px-11">
    <PageHeader title="Coach" sub="A second look at any of your last 50 X01 legs.">
      {#snippet actions()}
        {#if $enabled}
          <div class="flex flex-col items-start gap-2 md:items-end">
            <!-- A new target regrades your legs: the list starts over -->
            <CoachTargetSelect onchanged={() => reload(filter)} />
            {#if updated}
              <span class="flex items-center gap-2 text-[13px] text-text-dim"
                ><Clock size={14} />Updated after your last game · {updated}</span
              >
            {/if}
          </div>
        {/if}
      {/snippet}
    </PageHeader>

    {#if !$enabled && !$flagsLoaded}
      <ListSkeleton />
    {:else if !$enabled}
      <p class="text-[15px] text-text-muted">The coach isn't available yet.</p>
    {:else}
      {#if pending > 0 && !loading}
        <p role="status" class="flex items-center gap-2 text-[14px] text-text-muted">
          <Spinner />Reviewing your latest games… {pending} to go
        </p>
      {/if}

      {#if counts?.legs === 0 && pending === 0}
        <EmptyState title="Nothing to review yet" text="Play an X01 game with double out to get a review.">
          {#snippet icon()}<Target size={24} />{/snippet}
          {#snippet actions()}<a class="underline" href={hrefs.play()}>Play</a>{/snippet}
        </EmptyState>
      {:else}
        {#if counts || loading}<CountCards {counts} />{/if}

        <section aria-label="Legs" class="card flex flex-col gap-3 p-4 md:px-[22px] md:py-5">
          <div class="flex flex-wrap items-center gap-2">
            {#each COACH_FILTERS as f (f.id)}
              <Chip variant="plain" href={f.id === 'all' ? hrefs.coach() : hrefs.coach(`filter=${f.id}`)} selected={f.id === filter}
                >{f.label}</Chip
              >
            {/each}
            <span class="ml-auto flex flex-wrap items-center gap-x-3.5 gap-y-1">
              {#if counts}<span class="text-[13px] text-text-muted">X01 · double out · last {plural(counts.legs, 'leg')}</span>{/if}
              <a href={hrefs.coachChecks()} class="inline-flex items-center text-[13px] font-semibold no-underline"
                >What the coach detects <ChevronRight size={14} /></a
              >
            </span>
          </div>

          {#if loading}
            <div aria-busy="true" class="flex flex-col gap-3">
              <p role="status" class="text-[14px] text-text-muted {slow ? '' : 'sr-only'}">
                {slow ? 'Reviewing your latest games… This can take a moment after an update.' : 'Loading your coach reviews…'}
              </p>
              <LegRowsSkeleton />
            </div>
          {:else if error}
            <div class="flex flex-wrap items-center gap-3 py-8">
              <ErrorText class="text-[15px]">{error}</ErrorText>
              <Button variant="outline" onclick={() => reload(filter)}>Retry</Button>
            </div>
          {:else if legs.length === 0}
            <p class="py-8 text-[15px] text-text-muted">No legs match this filter.</p>
          {:else}
            <div aria-hidden="true" class="hidden gap-3.5 px-3.5 pb-1 text-[12px] font-semibold label-caps text-text-dim lg:grid {COLUMNS}">
              <span>Leg</span><span class="text-right">Result</span><span class="text-right">Darts</span><span class="text-right">Avg</span
              ><span>Grades</span><span>Coach found</span><span></span>
            </div>
            <ul class="flex flex-col gap-3">
              {#each games as game, gi (game.gameId)}
                <li>
                  <CoachGame {game} {now} first={gi === 0} />
                </li>
              {/each}
            </ul>
            {#if nextCursor !== null}
              <div class="flex flex-col items-center gap-2 pt-1.5">
                <Button variant="outline" class="h-11 text-[15px] font-semibold" onclick={() => void more()} disabled={loadingMore}>
                  {#if loadingMore}<Spinner />{/if}Show 40 more legs
                </Button>
                {#if loadMoreError}<p role="alert" class="text-[13px] text-text-muted">{loadMoreError}</p>{/if}
              </div>
            {/if}
          {/if}
        </section>
      {/if}
    {/if}
  </main>
</Layout>
