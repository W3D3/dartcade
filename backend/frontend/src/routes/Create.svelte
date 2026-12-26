<!--
  The Create page (`#/create`; Create and Create-Phone artboards): start a new mission, minigolf hole
  or course; continue the unfinished ones; Your creations with a filter per kind and Drafts, and a
  sort; Shared with you, the friends' creations to copy. Behind create.enabled (else it goes to Play);
  missions show while missions.enabled is on, holes and courses while minigolf.userCourses.enabled is
  (admins always, whose new ones are official). Design: docs/superpowers/specs/2026-12-14-create-page.md.
-->
<script lang="ts">
  import { Skeleton } from '$lib/components/ui/skeleton'
  import { Cloud } from '@lucide/svelte'
  import { push, replace } from 'svelte-spa-router'
  import Layout from '$lib/components/Layout.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import StartMissionDialog from '$lib/components/missions/StartMissionDialog.svelte'
  import StartCards from '$lib/components/create/StartCards.svelte'
  import CreationCard from '$lib/components/create/CreationCard.svelte'
  import CreationPreview from '$lib/components/create/CreationPreview.svelte'
  import CreationTags from '$lib/components/create/CreationTags.svelte'
  import { Chip } from '$lib/components/ui/chip/index.js'
  import { api } from '$lib/api'
  import { currentUser } from '$lib/auth'
  import { flag, flagsLoaded } from '$lib/flags'
  import { isPhone } from '$lib/viewport'
  import { deleteMission } from '$lib/missions/api'
  import { startTestRun } from '$lib/missions/builder'
  import type { MissionCard } from '$lib/missions/view'
  import { newHole } from '$lib/minigolf/editor/course'
  import { limitMessage } from '$lib/minigolf/editor/area'
  import { copyCourse } from '$lib/minigolf/browse'
  import { hrefs } from '$lib/routes'
  import {
    continuing,
    creationsOf,
    editedWhen,
    FILTER_LABEL,
    FILTERS,
    matches,
    SORT_LABEL,
    SORTS,
    sortCreations,
    type Creation,
    type CreationFilter,
    type CreationSort,
    type SharedCreation,
  } from '$lib/create/view'

  const enabled = flag('create.enabled')
  const missionsOn = flag('missions.enabled')
  const userCourses = flag('minigolf.userCourses.enabled')
  $effect(() => {
    if ($flagsLoaded && !$enabled) void replace('/play')
  })
  const golfOn = $derived(!!$currentUser?.isAdmin || $userCourses)

  let data = $state<{ mine: Creation[]; shared: SharedCreation[] } | null>(null)
  let failed = $state(false)
  let notice = $state('')
  let busy = $state(false)
  let filter = $state<CreationFilter>('all')
  let sort = $state<CreationSort>('edited')
  let playing = $state<MissionCard | null>(null)
  let deleting = $state<Creation | null>(null)
  const now = new Date()

  async function load(): Promise<void> {
    failed = false
    const res = await api.GET('/api/creations')
    if (res.data) data = creationsOf(res.data)
    else failed = true
  }
  $effect(() => {
    if ($enabled) void load()
  })

  const shown = $derived(
    data
      ? sortCreations(
          data.mine.filter(c => matches(c, filter)),
          sort,
        )
      : [],
  )
  const counts = $derived(Object.fromEntries(FILTERS.map(f => [f, data?.mine.filter(c => matches(c, f)).length ?? 0])))
  const unfinished = $derived(data ? continuing(data.mine) : [])

  const open = (href: string) => void push(href.slice(1))

  function play(c: Creation): void {
    if (c.play?.kind === 'mission') playing = c.play.card
    else if (c.play?.kind === 'test') void testRun(c.play.id)
    else if (c.play) open(c.play.href)
  }

  /** A draft mission is only ever tested: no times, no lobby. */
  async function testRun(id: string): Promise<void> {
    const res = await startTestRun(id)
    if ('ok' in res) void push(`/session/${res.ok}`)
    else notice = res.error
  }

  /** A new or copied hole, then its editor; the server makes an admin's official. */
  async function makeHole(body: { hole: ReturnType<typeof newHole> } | { copyOf: string }): Promise<void> {
    busy = true
    const res = await api.POST('/api/minigolf/holes', { body })
    busy = false
    if (res.data) open(hrefs.minigolfHole(res.data.id, res.data.ownerUserId === null))
    else notice = 'limit' in res.error ? limitMessage(res.error.limit, res.error.max) : "Couldn't create the hole."
  }
  async function newCourse(): Promise<void> {
    busy = true
    const res = await api.POST('/api/minigolf/courses', { body: { name: 'New course', description: '', difficulty: 1, holeIds: [] } })
    busy = false
    if (res.data) open(hrefs.minigolfCourse(res.data.id, res.data.ownerUserId === null))
    else notice = 'limit' in res.error ? limitMessage(res.error.limit, res.error.max) : "Couldn't create a course."
  }

  /** A copy of a course (with copies of its holes), then its editor. */
  async function makeCourseCopy(id: string): Promise<void> {
    busy = true
    const res = await copyCourse(id)
    busy = false
    if ('href' in res) open(res.href)
    else notice = res.error
  }

  function duplicate(c: Creation): () => void {
    if (c.kind === 'mission') return () => open(hrefs.missionNew(c.id))
    if (c.kind === 'hole') return () => void makeHole({ copyOf: c.id })
    return () => void makeCourseCopy(c.id)
  }

  function copyShared(c: SharedCreation): void {
    if (c.copy.kind === 'link') open(c.copy.href)
    else if (c.copy.kind === 'hole') void makeHole({ copyOf: c.copy.id })
    else void makeCourseCopy(c.copy.id)
  }

  async function confirmDelete(c: Creation): Promise<void> {
    deleting = null
    const path = { params: { path: { id: c.id } } }
    let error: string | null = null
    if (c.kind === 'mission') {
      const res = await deleteMission(c.id)
      if ('error' in res) error = res.error
    } else if (c.kind === 'hole') {
      const res = await api.DELETE('/api/minigolf/holes/{id}', path)
      if (res.response.status === 409) error = 'A course still uses this hole. Take it out of the course first.'
      else if (!res.response.ok) error = "Couldn't delete the hole."
    } else {
      const res = await api.DELETE('/api/minigolf/courses/{id}', path)
      if (!res.response.ok) error = "Couldn't delete the course."
    }
    notice = error ?? ''
    if (!error) void load()
  }
</script>

{#snippet continueRow(c: Creation)}
  <a
    href={c.editHref}
    class="flex min-w-0 flex-1 items-center gap-3 rounded-card border border-dashed border-line-dashed bg-surface-1 px-3.5 py-3 text-text no-underline"
  >
    <CreationPreview preview={c.preview} mini class="size-10 flex-none rounded-md! p-1!" />
    <span class="flex min-w-0 flex-1 flex-col gap-0.5">
      <span class="flex items-center gap-2">
        <span class="truncate text-body font-semibold" title={c.name}>{c.name}</span>
        <CreationTags kind={c.kind} />
      </span>
      <span class="truncate text-small text-text-muted">{c.progress} · edited {editedWhen(c.updatedAt, now)}</span>
    </span>
    <span class="text-label font-semibold whitespace-nowrap text-accent">Continue ›</span>
  </a>
{/snippet}

{#snippet sharedCard(c: SharedCreation)}
  <li class="flex flex-col gap-2.5 rounded-card border border-line bg-surface-1 p-3">
    <CreationPreview preview={c.preview} class="h-[100px]" />
    <div class="flex items-center gap-1.5">
      <CreationTags kind={c.kind} />
      <span class="ml-auto truncate text-caption text-text-dim">by {c.author}</span>
    </div>
    <span class="text-body font-semibold wrap-anywhere">{c.name}</span>
    <span class="-mt-1.5 text-small text-text-muted">{c.facts}</span>
    <button
      type="button"
      disabled={busy}
      onclick={() => copyShared(c)}
      class="flex h-9 items-center justify-center rounded-key border border-line-chip text-small font-semibold text-text disabled:opacity-50"
      >Make a copy to edit</button
    >
  </li>
{/snippet}

<Layout title="Create">
  <main class="flex min-h-0 grow flex-col gap-4 overflow-y-auto p-4 md:gap-[22px] md:px-8 md:py-10 xl:px-11">
    <PageHeader title="Create" sub="Make your own missions, minigolf holes and courses, then play them with friends.">
      {#snippet actions()}
        <span class="flex items-center gap-1.5 text-small text-text-dim"><Cloud size={15} aria-hidden="true" />Drafts save as you go</span>
      {/snippet}
    </PageHeader>

    {#if !$enabled}
      {#if !$flagsLoaded}<LoadingBlock />{/if}
    {:else}
      <section class="flex flex-col gap-3" aria-labelledby="create-start">
        <h2 id="create-start" class="type-eyebrow font-semibold text-text-dim md:hidden">Start something new</h2>
        <StartCards
          missions={$missionsOn}
          golf={golfOn}
          compact={$isPhone}
          {busy}
          onhole={() => void makeHole({ hole: newHole() })}
          oncourse={() => void newCourse()}
        />
      </section>

      {#if notice}<p role="status" class="text-label text-text-muted">{notice}</p>{/if}

      {#if failed}
        <ErrorText>Couldn't load your creations. Try again in a moment.</ErrorText>
      {:else if data === null}
        <LoadingBlock label="Loading your creations" onretry={() => void load()}>
          {#snippet skeleton()}
            <div class="flex flex-col gap-3.5">
              <div class="flex flex-wrap items-center gap-1.5">
                {#each ['w-32', 'w-16', 'w-24', 'w-20', 'w-24'] as w, i (i)}<Skeleton class="h-8 rounded-full {w}" />{/each}
              </div>
              <div class="grid grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-4 2xl:grid-cols-3">
                {#each [0, 1, 2, 3] as i (i)}<Skeleton class="h-40 rounded-card" />{/each}
              </div>
            </div>
          {/snippet}
        </LoadingBlock>
      {:else}
        {#if unfinished.length > 0 && !$isPhone}
          <section class="flex flex-col gap-2.5" aria-labelledby="create-continue">
            <h2 id="create-continue" class="type-eyebrow font-semibold text-text-dim">Continue where you left off</h2>
            <div class="flex gap-3">
              {#each unfinished as c (c.key)}{@render continueRow(c)}{/each}
            </div>
          </section>
        {/if}

        <div class="flex flex-col gap-6 xl:flex-row xl:items-start">
          <section class="flex min-w-0 flex-1 flex-col gap-3.5" aria-labelledby="create-mine">
            <div class="flex flex-wrap items-center gap-2">
              <h2 id="create-mine" class="mr-2 w-full type-eyebrow font-semibold text-text-dim md:w-auto">Your creations</h2>
              <div class="flex flex-wrap gap-1.5" role="group" aria-label="Show">
                {#each FILTERS as f (f)}
                  <Chip variant="plain" selected={filter === f} onclick={() => (filter = f)}
                    >{FILTER_LABEL[f]}<span class="font-medium text-text-dim">{counts[f]}</span></Chip
                  >
                {/each}
              </div>
              <label class="ml-auto hidden items-center gap-1.5 text-small text-text-muted md:flex"
                >Sort:
                <select bind:value={sort} class="rounded-md border border-line-chip bg-surface-1 px-2 py-1 font-semibold text-text">
                  {#each SORTS as s (s)}<option value={s}>{SORT_LABEL[s]}</option>{/each}
                </select>
              </label>
            </div>
            {#if shown.length === 0}
              <p class="rounded-card border border-dashed border-line-dashed px-5 py-8 text-center text-label text-text-muted">
                {data.mine.length === 0
                  ? 'Nothing here yet. Start a mission, hole or course above; drafts show up here as you go.'
                  : `No ${FILTER_LABEL[filter].toLowerCase()} yet.`}
              </p>
            {:else}
              <ul class="grid grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-4 2xl:grid-cols-3" aria-label="Your creations">
                {#each shown as c (c.key)}
                  <li class="flex flex-col">
                    <CreationCard
                      item={c}
                      {now}
                      compact={$isPhone}
                      onplay={() => play(c)}
                      onduplicate={duplicate(c)}
                      ondelete={() => (deleting = c)}
                    />
                  </li>
                {/each}
              </ul>
            {/if}
            {#if golfOn}
              <p class="text-small text-text-dim md:hidden">
                Hole and course editing works best on a bigger screen; on the phone you can name, test and share them.
              </p>
            {/if}
          </section>

          {#if data.shared.length > 0}
            <aside class="flex flex-col gap-3 xl:w-[300px] xl:flex-none" aria-labelledby="create-shared">
              <h2 id="create-shared" class="type-eyebrow font-semibold text-text-dim">Shared with you</h2>
              <ul class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-1">
                {#each data.shared as c (c.key)}{@render sharedCard(c)}{/each}
              </ul>
              <p class="text-small text-text-dim">
                Friends’ creations stay theirs. Copy one to change it; the copy is yours and starts as a draft.
              </p>
            </aside>
          {/if}
        </div>
      {/if}
    {/if}
  </main>
</Layout>

{#if playing}
  <StartMissionDialog card={playing} onclose={() => (playing = null)} />
{/if}
{#if deleting}
  {@const c = deleting}
  <ConfirmModal
    title="Delete {c.name}?"
    body={c.kind === 'mission' ? "Its highscores go with it. This can't be undone." : "This can't be undone."}
    confirmLabel="Delete"
    cancelLabel="Keep it"
    danger
    onconfirm={() => void confirmDelete(c)}
    oncancel={() => (deleting = null)}
  />
{/if}
