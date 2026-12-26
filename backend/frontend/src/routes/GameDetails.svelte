<script lang="ts">
  import { Skeleton } from '$lib/components/ui/skeleton'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  // A finished game's details (X01-Details*, ATC-Details* boards): the result, the match stats
  // for any mode, and the mode's own section. Finished games don't change: loaded once.
  import { hrefs } from '$lib/routes'
  import { onMount } from 'svelte'
  import { push, querystring } from 'svelte-spa-router'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import InvalidateGameModal from '$lib/components/admin/InvalidateGameModal.svelte'
  import { currentUser } from '$lib/auth'
  import { authInfo } from '$lib/authInfo'
  import { invalidatedNote } from '$lib/details/invalidated'
  import {
    DELETE_WARNING,
    deleteGame,
    invalidateGame,
    invalidationText,
    restoreGame,
    RESTORE_WARNING,
    type Invalidation,
  } from '$lib/admin/games'
  import GuestClaimDialog from '$lib/components/guestClaims/GuestClaimDialog.svelte'
  import { loadGuestClaims, type GuestClaims } from '$lib/guestClaims/actions'
  import MinigolfSection from '$lib/components/details/MinigolfSection.svelte'
  import RateCourse from '$lib/components/minigolf/ratings/RateCourse.svelte'
  import Layout from '$lib/components/Layout.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import DetailsHeader from '$lib/components/details/DetailsHeader.svelte'
  import ResultCard from '$lib/components/details/ResultCard.svelte'
  import StatBars from '$lib/components/details/StatBars.svelte'
  import X01Section from '$lib/components/details/X01Section.svelte'
  import AtcTargets from '$lib/components/details/AtcTargets.svelte'
  import CricketSection from '$lib/components/details/CricketSection.svelte'
  import ShanghaiSection from '$lib/components/details/ShanghaiSection.svelte'
  import Bobs27Details from '$lib/components/details/Bobs27Details.svelte'
  import SoccerSection from '$lib/components/details/SoccerSection.svelte'
  import KillerSection from '$lib/components/details/KillerSection.svelte'
  import DefuseSection from '$lib/components/details/DefuseSection.svelte'
  import RunSummary from '$lib/components/dungeon/RunSummary.svelte'
  import RaceChart from '$lib/components/details/RaceChart.svelte'
  import HighlightPicker from '$lib/components/details/HighlightPicker.svelte'
  import Catch40Summary from '$lib/components/catch40/Catch40Summary.svelte'
  import P121Summary from '$lib/components/p121/P121Summary.svelte'
  import { api, type GameDetail } from '$lib/api'
  import { gamesTrail } from '$lib/admin/breadcrumbs'
  import { historyHref } from '$lib/urlState'
  import { sessionStore } from '$lib/returnTo'
  import { getGameView } from '$lib/gameViews'
  import { detailSides, highlightDefault, isGameDetail, layoutOf, loadPhase } from '$lib/details/page'

  // `admin`: opened from the admin game list, so any finished game, with every seat's account
  let { params, admin = false }: { params: { id: string }; admin?: boolean } = $props()
  // ?leg=<n>: a shared leg's link opens the X01 section on it
  const legOf = (query: string | undefined) => {
    const leg = new URLSearchParams(query ?? '').get('leg') ?? ''
    return /^\d+$/.test(leg) ? Number(leg) : null
  }
  const back = $derived(admin ? { href: hrefs.adminGames(), label: 'Games' } : { href: historyHref(sessionStore()), label: 'History' })
  let detail = $state<GameDetail | null>(null)
  // Admin view only: how a moderator invalidated the game, if one did
  let invalidated = $state<Invalidation>(null)
  let phase = $state<'loading' | 'ready' | 'missing' | 'failed'>('loading')
  let atcHighlight = $state<number | null>(null)

  async function fetchGame(): Promise<{ data: unknown; invalidated: Invalidation; response: Response }> {
    const path = { params: { path: { id: params.id } } }
    if (admin) {
      const res = await api.GET('/api/admin/games/{id}', path)
      return { data: res.data, invalidated: res.data?.invalidated ?? null, response: res.response }
    }
    const res = await api.GET('/api/games/{id}', path)
    return { data: res.data, invalidated: null, response: res.response }
  }

  async function load() {
    phase = 'loading'
    try {
      const res = await fetchGame()
      if (isGameDetail(res.data)) {
        detail = res.data
        invalidated = res.invalidated
        phase = 'ready'
      } else phase = loadPhase(res.response.status)
    } catch {
      phase = 'failed'
    }
  }
  onMount(() => void load())

  // The host of a finished game may ask friends to take over its guest seats
  let guestClaims = $state<GuestClaims | null>(null)
  let claiming = $state(false)
  $effect(() => {
    guestClaims = null
    if (!admin && phase === 'ready') void loadGuestClaims(params.id).then(c => (guestClaims = c))
  })

  // Admin or moderator: invalidate this game; the page then shows it as invalidated
  let confirmingInvalidate = $state(false)
  let invalidateError = $state('')
  async function confirmInvalidate(reason: string): Promise<void> {
    confirmingInvalidate = false
    invalidateError = ''
    const result = await invalidateGame(params.id, reason)
    if ('error' in result) invalidateError = result.error
    else await load()
  }

  // Admins only: delete it for good, then back to the list
  let confirmingDelete = $state(false)
  async function confirmDelete(): Promise<void> {
    confirmingDelete = false
    invalidateError = ''
    const result = await deleteGame(params.id)
    if ('error' in result) invalidateError = result.error
    else void push('/admin/games')
  }

  // ... and take it back
  let confirmingRestore = $state(false)
  async function confirmRestore(): Promise<void> {
    confirmingRestore = false
    invalidateError = ''
    const result = await restoreGame(params.id)
    if ('error' in result) invalidateError = result.error
    else await load()
  }
</script>

<Layout title="Match details">
  <div class="flex flex-col grow min-h-0 min-w-0">
    {#snippet errorCard(retry: () => void)}
      <div class="flex flex-col items-start gap-3 p-8">
        <ErrorText>Couldn't load the game.</ErrorText>
        <Button variant="outline" size="md" onclick={retry}>Try again</Button>
      </div>
    {/snippet}
    {#if phase === 'loading'}
      <LoadingBlock label="Loading the game" onretry={() => void load()}>
        {#snippet skeleton()}
          <div class="flex min-h-14 items-center border-b border-line bg-surface-1 px-4 py-2 md:min-h-16 md:px-7">
            <div class="flex flex-col gap-1.5">
              <Skeleton class="w-28 text-small">History</Skeleton>
              <Skeleton class="w-56 h-9 md:h-[39px]" />
            </div>
          </div>
          <div class="box-border flex flex-col gap-4 p-4 md:gap-6 md:p-6 xl:px-7">
            <Skeleton class="h-[272px] rounded-card" />
            <Skeleton class="h-96 rounded-card" />
          </div>
        {/snippet}
      </LoadingBlock>
    {:else if phase === 'missing'}
      <div class="flex flex-col items-start gap-3 p-8">
        <p class="text-[17px] font-semibold">This game isn't available</p>
        <a href={back.href} class="font-semibold no-underline">Back to {back.label}</a>
      </div>
    {:else if phase === 'failed' || !detail}
      {@render errorCard(() => void load())}
    {:else}
      {@const d = detail}
      <svelte:boundary onerror={(error: unknown) => console.error('details page render failed', error)}>
        {@const layout = layoutOf(d)}
        {@const sides = detailSides(d)}
        <!-- Cricket's party table (a column per player) needs the full width: beside the statistics from xl only -->
        {@const cricketParty = layout === 'party' && d.game.mode === 'cricket'}
        {@const x01 = d.game.mode === 'x01'}
        {@const title = getGameView(d.game.mode).title}
        <DetailsHeader
          detail={d}
          trail={admin ? gamesTrail(title) : [{ label: 'History', href: back.href }, { label: title }]}
          oninvalidate={admin && !invalidated ? () => (confirmingInvalidate = true) : undefined}
          ondelete={admin && $currentUser?.isAdmin ? () => (confirmingDelete = true) : undefined}
          onclaim={guestClaims?.canClaim ? () => (claiming = true) : undefined}
        />
        {#if claiming && guestClaims}
          <GuestClaimDialog
            gameId={params.id}
            claims={guestClaims}
            onclose={() => (claiming = false)}
            onchange={(c: GuestClaims) => {
              guestClaims = c
            }}
          />
        {/if}
        {#if invalidated}
          <div
            role="status"
            class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-live-soft px-4 py-3 text-[14px] text-live-text md:px-7"
          >
            <span class="min-w-0 flex-1 basis-[260px]"
              >{invalidationText(invalidated)}. It no longer counts in stats or ratings, and its players see it marked as invalidated.</span
            >
            <Button variant="outline" size="md" onclick={() => (confirmingRestore = true)}>Restore game</Button>
          </div>
        {/if}
        {#if !admin && d.game.invalidated}
          {@const note = invalidatedNote($authInfo.contactEmail)}
          <div role="status" class="border-b border-line bg-live-soft px-4 py-3 text-[14px] text-live-text md:px-7">
            {note.text}
            {#if note.email}
              Questions? Write to <a href="mailto:{note.email}" class="font-semibold">{note.email}</a>.
            {/if}
          </div>
        {/if}
        {#if invalidateError}<div class="px-4 pt-3 md:px-7"><ErrorText>{invalidateError}</ErrorText></div>{/if}
        {#if d.detail.mode === 'p121'}
          <!-- 121's summary has its own standings and stats, so it takes the whole page -->
          {@const players = [...d.game.players].sort((a, b) => a.seat - b.seat)}
          {@const cfg = d.game.config}
          <P121Summary
            detail={d.detail}
            {players}
            seat={highlightDefault(d)}
            yourBest
            missRule={cfg.missRule === 'down' || cfg.missRule === 'stay' ? cfg.missRule : 'reset'}
            startTarget={typeof cfg.startTarget === 'number' ? cfg.startTarget : 121}
            standings={sides
              .map(s => ({
                name: s.name,
                placement: s.placement,
                highestMade: Object.hasOwn(s.values, 'highestMade') ? s.values.highestMade : null,
              }))
              .sort((a, b) => a.placement - b.placement)}
          />
        {:else if d.detail.mode === 'catch40'}
          {@const players = [...d.game.players].sort((a, b) => a.seat - b.seat)}
          <Catch40Summary
            detail={d.detail}
            {players}
            seat={highlightDefault(d)}
            yourBest
            standings={sides
              .map(s => ({ name: s.name, placement: s.placement, total: Object.hasOwn(s.values, 'total') ? s.values.total : 0 }))
              .sort((a, b) => a.placement - b.placement)}
          />
        {:else if d.detail.mode === 'bobs27'}
          <!-- Bob's 27's standings say who won, so they replace the result hero and the stat bars -->
          <main class="relative grow min-h-0 overflow-y-auto scrollbar-themed box-border p-4 md:p-6 xl:px-7">
            <Bobs27Details detail={d} {sides} />
          </main>
        {:else}
          <main class="relative grow min-h-0 overflow-y-auto scrollbar-themed box-border p-4 md:p-6 xl:px-7 flex flex-col gap-4 md:gap-6">
            <ResultCard detail={d} {sides} />
            {#if x01}
              <!-- The statistics are X01's first tab: the section takes the whole width -->
              <X01Section detail={d} party={layout === 'party'} initialLeg={legOf($querystring)} />
            {:else if d.detail.mode === 'dungeon'}
              <div class="rounded-panel bg-dg-bg p-4 md:p-5">
                <RunSummary
                  summary={d.detail.summary}
                  darts={d.detail.darts}
                  names={d.game.players.toSorted((a, b) => a.seat - b.seat).map(p => p.name)}
                  timeMs={d.game.finishedAt ? Date.parse(d.game.finishedAt) - Date.parse(d.game.createdAt) : null}
                />
              </div>
            {:else}
              <div class="flex flex-col gap-4 md:gap-6 {cricketParty ? 'xl:flex-row' : 'lg:flex-row'}">
                <div
                  class="flex flex-col gap-4 min-w-0 {cricketParty ? 'xl:shrink-0 xl:w-[560px]' : 'lg:shrink-0 lg:w-[420px] xl:w-[520px]'}"
                >
                  <StatBars rows={d.stats.rows} {sides} />
                </div>
                <div class="grow min-w-0 flex flex-col gap-4 md:gap-6">
                  {#if d.game.mode === 'minigolf'}
                    {@const course = d.game.config.course}
                    <MinigolfSection detail={d} />
                    {#if d.game.mySeat !== null && typeof course === 'string'}
                      <RateCourse courseId={course} sessionId={d.game.id} variant="inline" />
                    {/if}
                  {/if}
                  {#if d.game.mode === 'cricket'}<CricketSection detail={d} />{/if}
                  {#if d.game.mode === 'shanghai'}<ShanghaiSection detail={d} />{/if}
                  {#if d.game.mode === 'soccer'}<SoccerSection detail={d} />{/if}
                  {#if d.game.mode === 'killer'}<KillerSection detail={d} />{/if}
                  {#if d.game.mode === 'defuse'}<DefuseSection detail={d} />{/if}
                  {#if d.game.mode === 'atc'}
                    <AtcTargets detail={d} />
                    {#if layout === 'party'}
                      <HighlightPicker
                        options={d.game.players.map(p => ({ key: p.seat, name: p.name }))}
                        value={atcHighlight ?? highlightDefault(d)}
                        onpick={(k: number) => (atcHighlight = k)}
                      />
                    {/if}
                    <RaceChart detail={d} highlight={atcHighlight ?? highlightDefault(d)} />
                  {/if}
                </div>
              </div>
            {/if}
          </main>
        {/if}
        {#snippet failed(_error: unknown, reset: () => void)}
          {@render errorCard(() => void load().then(reset))}
        {/snippet}
      </svelte:boundary>
    {/if}
  </div>
  {#if confirmingDelete}
    <ConfirmModal
      title="Delete this game for good?"
      body={DELETE_WARNING}
      confirmLabel="Delete"
      cancelLabel="Keep it"
      danger
      onconfirm={() => void confirmDelete()}
      oncancel={() => (confirmingDelete = false)}
    />
  {/if}
  {#if confirmingRestore}
    <ConfirmModal
      title="Restore this game?"
      body={RESTORE_WARNING}
      confirmLabel="Restore"
      cancelLabel="Cancel"
      onconfirm={() => void confirmRestore()}
      oncancel={() => (confirmingRestore = false)}
    />
  {/if}
  {#if confirmingInvalidate}
    <InvalidateGameModal onconfirm={(reason: string) => void confirmInvalidate(reason)} oncancel={() => (confirmingInvalidate = false)} />
  {/if}
</Layout>
