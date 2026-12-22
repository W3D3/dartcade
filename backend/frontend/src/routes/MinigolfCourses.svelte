<!--
  Course editor (#/admin/minigolf/courses for admins, #/create/minigolf/courses for everyone with the
  minigolf.userCourses.enabled flag; /courses/:id on both): the courses on the left, the
  picked course's details and holes in the centre, the hole library on the right. Edits go to the
  course's draft (autosaved, lib/minigolf/editor/store.svelte.ts) until Publish changes.
  Spec: docs/superpowers/specs/2026-10-14-minigolf-course-editor-design.md, "The course editor".
-->
<script lang="ts">
  import { Skeleton } from '$lib/components/ui/skeleton'
  import RatingBreakdown from '$lib/components/minigolf/ratings/RatingBreakdown.svelte'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import { RadioGroup, RadioGroupItem } from '$lib/components/ui/radio-group/index.js'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { untrack } from 'svelte'
  import { push } from 'svelte-spa-router'
  import { Plus } from '@lucide/svelte'
  import { currentUser } from '$lib/auth'
  import { flag, flagsLoaded } from '$lib/flags'
  import { api } from '$lib/api'
  import Layout from '$lib/components/Layout.svelte'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import CourseHeader from '$lib/components/minigolf/editor/CourseHeader.svelte'
  import CourseHoles from '$lib/components/minigolf/editor/CourseHoles.svelte'
  import HoleLibrary from '$lib/components/minigolf/editor/HoleLibrary.svelte'
  import HoleThumb from '$lib/components/minigolf/editor/HoleThumb.svelte'
  import PhoneBanner from '$lib/components/minigolf/editor/PhoneBanner.svelte'
  import { COURSE_TEXT_MAX } from '$shared/minigolf/limits'
  import { ADMIN_AREA, limitMessage, listedCourses, makesOfficial, mayEdit, type Area } from '$lib/minigolf/editor/area'
  import { sortable, type SortableDrop } from '$lib/actions/sortable'
  import { listKeyMove, listPlacement, reorder, type Direction, type Placement } from '$lib/lobby/dnd'
  import { createReorder } from '$lib/lobby/reorder.svelte'
  import { createCourseStore, isUnsaved, type CourseContent } from '$lib/minigolf/editor/store.svelte'
  import { plural } from '$lib/fmt'
  import {
    courseStatus,
    courseTotals,
    holeOf,
    newHole,
    publishOutcome,
    shareWithOf,
    type CourseRow,
    type HoleRow,
    type ShareWith,
  } from '$lib/minigolf/editor/course'

  // The router passes null on the list route
  let { params = null, area = ADMIN_AREA }: { params?: { id?: string } | null; area?: Area } = $props()

  // Not allowed (not an admin; or, for players, the flag is off): nothing to see here (signed-out
  // users are sent to the login page by App)
  const userCoursesOn = flag('minigolf.userCourses.enabled')
  const allowed = $derived(!!$currentUser && mayEdit(area, $currentUser, $userCoursesOn))
  $effect(() => {
    if ($currentUser && $flagsLoaded && !allowed) void push('/')
  })

  let courses = $state<CourseRow[]>([])
  let holes = $state<HoleRow[]>([])
  let listError = $state('')
  let listLoaded = $state(false)
  async function loadLists(): Promise<void> {
    const [c, h] = await Promise.all([api.GET('/api/minigolf/courses'), api.GET('/api/minigolf/holes')])
    if (c.data) courses = c.data.courses
    if (h.data) holes = h.data.holes
    listError = c.data && h.data ? '' : "Couldn't load the courses."
    listLoaded = !!c.data
  }
  $effect(() => {
    if (allowed) untrack(() => void loadLists())
  })

  const courseId = $derived(params?.id ?? null)
  let store = $state<ReturnType<typeof createCourseStore> | null>(null)
  let problems = $state<string[]>([])
  let error = $state<string | null>(null)
  let busy = $state(false)
  let confirming = $state<'discard' | 'unpublish' | 'delete' | null>(null)
  /** The name of a course that turned out to be deleted, shown on the list we went back to. */
  let gone = $state<string | null>(null)
  $effect(() => {
    const id = courseId
    if (!id) {
      store = null
      return
    }
    return untrack(() => {
      const s = createCourseStore(id)
      store = s
      problems = []
      error = null
      void s.load()
      // Leaving the course (another course, another page) saves what's pending
      return () => void s.flush()
    })
  })
  $effect(() => {
    if (store?.status !== 'missing') return
    untrack(() => {
      gone = content?.name ?? 'This course'
      void push(`${area.base}/courses`)
      void loadLists()
    })
  })

  const content = $derived(store?.content ?? null)
  const holesById = $derived(new Map(holes.map(h => [h.id, h])))
  const holeAt = (id: string) => {
    const row = holesById.get(id)
    return row ? holeOf(row) : null
  }
  const holeName = (id: string) => holeAt(id)?.name ?? 'Missing hole'
  const items = $derived((content?.holeIds ?? []).map(id => ({ id, name: holeName(id), row: holesById.get(id) })))

  function edit(patch: Partial<CourseContent>): void {
    if (!store?.content || store.status === 'conflict') return
    const next = { ...store.content, ...patch }
    store.edit(next)
    problems = []
    error = null
    courses = courses.map(c => (c.id === courseId ? { ...c, draft: next, hasChanges: true } : c))
  }
  const setHoles = (holeIds: string[]) => edit({ holeIds })

  const moves = createReorder(
    () => items,
    (id, placement) => {
      setHoles(reorder(content?.holeIds ?? [], id, placement.position))
      return Promise.resolve(true)
    },
  )
  const place = (id: string, placement: Placement) =>
    void moves.place(id, placement, (list, h) => `${h.name} moved to hole ${list.indexOf(h) + 1} of ${list.length}.`)
  const LIB = 'lib:'
  function ondrop({ id, zone, beforeId }: SortableDrop): void {
    if (zone !== 'course' || !content) return
    if (!id.startsWith(LIB)) return place(id, listPlacement(moves.people, id, beforeId))
    add(id.slice(LIB.length), beforeId)
  }
  /** Adds a library hole before `beforeId` (null: at the end), unless it's already in the course. */
  function add(holeId: string, beforeId: string | null = null): void {
    if (!content || content.holeIds.includes(holeId)) return
    const at = beforeId === null ? -1 : content.holeIds.indexOf(beforeId)
    setHoles(at === -1 ? [...content.holeIds, holeId] : content.holeIds.toSpliced(at, 0, holeId))
  }
  function onkey(id: string, dir: Direction): void {
    if (id.startsWith(LIB)) return
    const placement = listKeyMove(moves.people, id, dir)
    if (placement) place(id, placement)
  }

  async function createHole(body: { hole: ReturnType<typeof newHole> } | { copyOf: string }): Promise<HoleRow | null> {
    busy = true
    const official = makesOfficial(area, selected)
    const res = await api.POST('/api/minigolf/holes', { body, params: { query: { official } } })
    busy = false
    if (!res.data) {
      error = 'limit' in res.error ? limitMessage(res.error.limit, res.error.max) : "Couldn't create the hole."
      return null
    }
    holes = [...holes, res.data]
    return res.data
  }
  async function onnew(): Promise<void> {
    const row = await createHole({ hole: newHole() })
    if (!row || !content || !store) return
    setHoles([...content.holeIds, row.id])
    await store.flush()
    void push(`${area.base}/holes/${row.id}?course=${courseId}`)
  }
  async function onduplicate(holeId: string): Promise<void> {
    const row = await createHole({ copyOf: holeId })
    if (row && content) setHoles(content.holeIds.map(id => (id === holeId ? row.id : id)))
  }
  const onremove = (holeId: string) => setHoles((content?.holeIds ?? []).filter(id => id !== holeId))

  async function publish(): Promise<void> {
    if (!store || !content) return
    busy = true
    const holeIds = content.holeIds
    const res = await store.publish(shareWith).catch(() => 'threw' as const)
    busy = false
    ;({ problems, error } = publishOutcome(res, holeIds))
    if (res === null) await loadLists()
  }
  async function discard(): Promise<void> {
    confirming = null
    if (!store) return
    busy = true
    problems = []
    error = await store.discard().then(
      () => null,
      () => "Couldn't discard the draft.",
    )
    busy = false
    await loadLists()
  }

  async function unpublish(): Promise<void> {
    confirming = null
    if (!store) return
    busy = true
    problems = []
    error = await store.unpublish().then(
      ok => (ok ? null : "Couldn't save the draft, so the course is still published."),
      () => "Couldn't unpublish the course.",
    )
    busy = false
    await loadLists()
  }
  async function remove(): Promise<void> {
    confirming = null
    if (!store || !courseId) return
    const id = courseId
    busy = true
    problems = []
    error = await store.delete().then(
      () => null,
      () => "Couldn't delete the course.",
    )
    busy = false
    if (error) return
    courses = courses.filter(c => c.id !== id)
    void push(`${area.base}/courses`)
  }

  const listed = $derived(listedCourses(area, courses, $currentUser?.id ?? '', $currentUser?.isAdmin ?? false))
  // A course that isn't listed (another player's, or an official one for a player) can't be edited here
  $effect(() => {
    if (!area.admin && listLoaded && courseId && !listed.some(c => c.id === courseId)) void push(`${area.base}/courses`)
  })
  const selected = $derived(courses.find(c => c.id === courseId) ?? null)
  // Who a player's course is for: what it has, until picked otherwise for this course
  let picked = $state<{ courseId: string; shareWith: ShareWith } | null>(null)
  const shareWith = $derived<ShareWith>(
    picked && picked.courseId === courseId ? picked.shareWith : selected ? shareWithOf(selected) : 'public',
  )
  const hasDraft = $derived(!!selected && (!!selected.hasChanges || selected.published === null))

  async function newCourse(): Promise<void> {
    busy = true
    const res = await api.POST('/api/minigolf/courses', {
      body: { name: 'New course', description: '', difficulty: 1, holeIds: [] },
      params: { query: { official: area.admin } },
    })
    busy = false
    if (!res.data) {
      listError = 'limit' in res.error ? limitMessage(res.error.limit, res.error.max) : "Couldn't create a course."
      return
    }
    courses = [...courses, res.data]
    void push(`${area.base}/courses/${res.data.id}`)
  }

  const DIFFICULTY = [
    { value: 1, label: 'Easy' },
    { value: 2, label: 'Medium' },
    { value: 3, label: 'Hard' },
  ] as const
  const listContent = (c: CourseRow) => (c.id === courseId && content) || c.draft || c.published
  const firstHole = (c: CourseRow) => {
    const id = listContent(c)?.holeIds[0]
    return id ? holeAt(id) : null
  }
  const parOf = (holeIds: string[]) => courseTotals(holeIds.map(id => ({ par: holeAt(id)?.par ?? 0 }))).par

  function onbeforeunload(e: BeforeUnloadEvent): void {
    if (store?.content && isUnsaved(store.status)) e.preventDefault()
  }
</script>

<svelte:window {onbeforeunload} />

<Layout title="Course editor">
  {#if allowed}
    <PhoneBanner />
    <main class="flex min-h-0 grow flex-col overflow-y-auto">
      <CourseHeader
        {area}
        {courseId}
        courseName={content?.name ?? null}
        status={store?.status ?? null}
        savedAt={store?.savedAt ?? null}
        {hasDraft}
        published={!!selected?.published}
        builtIn={!!selected?.builtIn}
        official={!!selected && selected.ownerUserId === null}
        loaded={content !== null}
        {problems}
        {error}
        {busy}
        shareWith={area.admin || selected?.ownerUserId === null ? null : shareWith}
        onsharewith={(s: ShareWith) => courseId && (picked = { courseId, shareWith: s })}
        onpublish={() => void publish()}
        ondiscard={() => (confirming = 'discard')}
        onunpublish={() => (confirming = 'unpublish')}
        ondelete={() => (confirming = 'delete')}
        onreload={() => void store?.load()}
      />
      <div
        class="grid grow gap-6 p-4 md:p-5 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[268px_minmax(0,1fr)_356px]"
        use:sortable={{ ondrop, onkey, oncancel: () => moves.cancelled() }}
      >
        <!-- The courses -->
        <nav aria-label="Courses" class="flex flex-col gap-3">
          <Button variant="outline" disabled={busy} onclick={() => void newCourse()}><Plus size={16} />New course</Button>
          {#if listError}<ErrorText>{listError}</ErrorText>{/if}
          {#if gone}<p role="status" class="rounded-md border border-line-2 bg-surface-2 p-3 text-[14px]">
              {gone} is gone: someone deleted it.
            </p>{/if}
          <h2 class="text-[11px] label-caps text-text-dim">{area.admin ? 'Courses' : 'My courses'}</h2>
          {#if !listLoaded && !listError}
            <LoadingBlock label="Loading the courses">
              {#snippet skeleton()}
                <div class="flex flex-col gap-[6px]">
                  {#each [0, 1, 2] as i (i)}<Skeleton class="h-[58px] rounded-lg" />{/each}
                </div>
              {/snippet}
            </LoadingBlock>
          {:else if !area.admin && listed.length === 0 && !listError}
            <p class="text-[14px] text-text-muted">No courses yet. Start one with New course.</p>
          {/if}
          <ul class="flex flex-col gap-[6px]">
            {#each listed as c (c.id)}
              {@const shown = listContent(c)}
              {@const chip = courseStatus(c)}
              <li>
                <a
                  href="#{area.base}/courses/{c.id}"
                  aria-current={c.id === courseId ? 'page' : undefined}
                  onclick={() => (gone = null)}
                  class="flex items-center gap-[10px] rounded-lg border p-2 text-text no-underline
                         {c.id === courseId ? 'border-accent bg-accent-tint' : 'border-line-2 bg-surface-2 hover:bg-surface-hover'}"
                >
                  <HoleThumb hole={firstHole(c)} class="w-[52px] h-[40px]" />
                  <span class="flex min-w-0 grow flex-col">
                    <span class="truncate text-[14px] font-semibold">{shown?.name ?? 'Untitled'}</span>
                    <span class="text-[12px] text-text-muted"
                      >{plural(shown?.holeIds.length ?? 0, 'hole')} · par {parOf(shown?.holeIds ?? [])}</span
                    >
                  </span>
                  <span
                    class="shrink-0 rounded-full px-2 py-[2px] text-[11px] font-semibold
                           {chip === 'Published' || chip === 'Friends only' ? 'bg-accent-tint text-accent' : 'bg-warn-soft text-warn'}"
                    >{chip}</span
                  >
                </a>
              </li>
            {/each}
          </ul>
        </nav>

        <!-- The picked course -->
        <!-- Changed elsewhere: read-only until Reload -->
        <section aria-label="Course" class="flex min-w-0 flex-col gap-5" inert={store?.status === 'conflict'}>
          {#if !courseId}
            <p class="text-[15px] text-text-muted">Pick a course to edit, or start a new one.</p>
          {:else if store?.status === 'loading'}
            <LoadingBlock label="Loading the course" onretry={() => void loadLists()} />
          {:else if !content}
            <div class="flex flex-col items-start gap-3">
              <p class="text-[15px] text-live-text">Couldn't load this course.</p>
              <Button variant="outline" onclick={() => void store?.load()}>Try again</Button>
            </div>
          {:else}
            {#if selected?.moderation}
              <p role="status" class="rounded-md border border-line-2 bg-warn-soft p-3 text-[14px] text-warn">
                A moderator took this course out of play: {selected.moderation.reason}. You can't publish it until a moderator allows it
                again.
              </p>
            {/if}
            {#if selected?.published && selected.ratingStats !== undefined}<RatingBreakdown stats={selected.ratingStats} />{/if}
            <div class="flex flex-col gap-2">
              <label class="flex flex-col gap-1">
                <span class="text-[11px] label-caps text-text-dim">Course name</span>
                <input
                  value={content.name}
                  maxlength={COURSE_TEXT_MAX.name}
                  oninput={e => edit({ name: e.currentTarget.value })}
                  class="h-[46px] rounded-md border border-line-3 bg-bg px-3 font-display text-[26px] font-bold uppercase text-text outline-none focus-visible:[outline:2px_solid_var(--color-accent)]"
                />
              </label>
              <input
                value={content.description}
                maxlength={COURSE_TEXT_MAX.description}
                oninput={e => edit({ description: e.currentTarget.value })}
                aria-label="Short description"
                placeholder="Short description"
                class="h-[38px] rounded-md border border-line-2 bg-bg px-3 text-[14px] text-ink-2 outline-none focus-visible:[outline:2px_solid_var(--color-accent)]"
              />
            </div>
            <RadioGroup
              value={String(content.difficulty)}
              onValueChange={(v: string) => {
                const d = DIFFICULTY.find(x => String(x.value) === v)
                if (d) edit({ difficulty: d.value })
              }}
              orientation="horizontal"
              aria-label="Difficulty"
              class="flex items-center gap-2 text-[13px] text-text-muted"
            >
              Difficulty
              {#each DIFFICULTY as d (d.value)}
                <RadioGroupItem
                  value={String(d.value)}
                  aria-label={d.label}
                  title={d.label}
                  class="flex size-6  items-center justify-center"
                  ><span class="size-[10px] rounded-full {d.value <= content.difficulty ? 'bg-accent' : 'bg-line-3'}"
                  ></span></RadioGroupItem
                >
              {/each}
              <span class="text-text">{DIFFICULTY[content.difficulty - 1]?.label}</span>
            </RadioGroup>
            <CourseHoles
              {area}
              items={moves.people}
              courseId={courseId ?? ''}
              announcement={moves.announcement}
              {busy}
              {onduplicate}
              {onremove}
              onnew={() => void onnew()}
            />
          {/if}
        </section>

        {#if content}
          <div class="lg:col-span-2 xl:col-span-1" inert={store?.status === 'conflict'}>
            <HoleLibrary {holes} inCourse={content.holeIds} onadd={add} />
          </div>
        {/if}
      </div>
    </main>
    {#if confirming === 'discard'}
      <ConfirmModal
        title="Discard draft?"
        body="This drops every change since the last publish, including its holes' edits – except on holes another course uses too."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        danger
        onconfirm={() => void discard()}
        oncancel={() => (confirming = null)}
      />
    {:else if confirming === 'unpublish'}
      <ConfirmModal
        title="Unpublish course?"
        body="Players can't pick it for new games any more. Its content stays here as a draft, and Publish brings it back."
        confirmLabel="Unpublish"
        cancelLabel="Keep it published"
        onconfirm={() => void unpublish()}
        oncancel={() => (confirming = null)}
      />
    {:else if confirming === 'delete'}
      <ConfirmModal
        title="Delete course?"
        body="This deletes the course for good. Its holes stay in the hole library."
        confirmLabel="Delete"
        cancelLabel="Keep it"
        danger
        onconfirm={() => void remove()}
        oncancel={() => (confirming = null)}
      />
    {/if}
  {/if}
</Layout>
