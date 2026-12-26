<!--
  Every minigolf course the player may play (`#/play/minigolf/courses`, design: Minigolf-Courses):
  by source (official, theirs, their friends', the community's: the last three need user courses),
  searched by name or author and filtered by difficulty, length, what is on the holes and whether
  they played it, sorted, a page at a time. The address holds the filters, so a view can be shared
  or come back to. Preview shows a course hole by hole; Play sets up a game on it.
-->
<script lang="ts">
  import { querystring, replace, push } from 'svelte-spa-router'
  import { onDestroy } from 'svelte'
  import { Plus } from '@lucide/svelte'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import ReasonModal from '$lib/components/admin/ReasonModal.svelte'
  import CourseTile from '$lib/components/minigolf/courses/CourseTile.svelte'
  import CoursePreviewModal from '$lib/components/minigolf/courses/CoursePreviewModal.svelte'
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js'
  import { Chip } from '$lib/components/ui/chip/index.js'
  import { SearchInput } from '$lib/components/ui/input/index.js'
  import Select from '$lib/components/ui/select/select.svelte'
  import { Skeleton } from '$lib/components/ui/skeleton/index.js'
  import { currentUser } from '$lib/auth'
  import { flag } from '$lib/flags'
  import { plural } from '$lib/fmt'
  import { createRequestGuard } from '$lib/requestGuard'
  import { debounced, SEARCH_DEBOUNCE_MS } from '$lib/utils'
  import { copyCourse, reportCourse } from '$lib/minigolf/browse'
  import { buildCourseHref } from '$lib/minigolf/userCourses'
  import {
    DIFFICULTIES,
    DIFFICULTY_LABEL,
    HOLE_RANGES,
    HOLE_RANGE_KEYS,
    NO_FILTERS,
    PAGE_SIZE,
    SORTS,
    sortsFor,
    SORT_LABEL,
    SOURCE_LABEL,
    USER_SOURCES,
    featureLabel,
    filtersToQuery,
    isFiltered,
    loadCatalog,
    parseFilters,
    type BrowseFilters,
    type CourseCard,
    type CourseSource,
  } from '$lib/minigolf/catalog'

  const userCourses = flag('minigolf.userCourses.enabled')
  const ratings = flag('minigolf.ratings.enabled')
  const sources = $derived<CourseSource[]>($userCourses || $currentUser?.isAdmin ? ['official', ...USER_SOURCES] : ['official'])

  // The address is the one source of truth for the filters
  const filters = $derived(parseFilters($querystring))
  function set(next: Partial<BrowseFilters>): void {
    const q = filtersToQuery({ ...filters, ...next })
    void replace(`/play/minigolf/courses${q ? `?${q}` : ''}`)
  }
  // The search box types ahead of the address, which follows once typing pauses
  let search = $state(parseFilters($querystring).search)
  const searchLater = debounced(() => set({ search }), SEARCH_DEBOUNCE_MS)
  onDestroy(searchLater.cancel)

  const requests = createRequestGuard()
  let courses = $state<CourseCard[] | null>(null)
  let total = $state(0)
  let features = $state<string[]>([])
  let error = $state('')
  let loadingMore = $state(false)
  function load(f: BrowseFilters): void {
    const token = requests.start()
    courses = null
    error = ''
    void loadCatalog(f).then(page => {
      if (!requests.isCurrent(token)) return
      if (!page) return void (error = "Couldn't load the courses.")
      courses = page.courses
      total = page.total
      // Keep the chips of features filtered on, so one can always be turned off again
      features = [...new Set([...(page.features ?? []), ...f.features])].sort()
    })
  }
  $effect(() => load(filters))
  async function more(): Promise<void> {
    if (!courses) return
    const token = requests.current()
    loadingMore = true
    const page = await loadCatalog(filters, courses.length)
    loadingMore = false
    if (!requests.isCurrent(token)) return
    if (!page) error = "Couldn't load more courses."
    else courses = [...courses, ...page.courses]
  }

  let previewing = $state<CourseCard | null>(null)
  let reporting = $state<CourseCard | null>(null)
  let notice = $state('')
  async function copy(c: CourseCard): Promise<void> {
    const result = await copyCourse(c.id)
    if ('href' in result) void push(result.href.slice(1))
    else notice = result.error
  }
  async function sendReport(reason: string): Promise<void> {
    const target = reporting
    if (!target) return
    reporting = null
    const result = await reportCourse(target.id, reason)
    notice = 'ok' in result ? 'Thanks, a moderator will take a look.' : result.error
  }

  const toggleFeature = (f: string) =>
    set({ features: filters.features.includes(f) ? filters.features.filter(x => x !== f) : [...filters.features, f] })
  function clear(): void {
    search = ''
    set({ ...NO_FILTERS, source: filters.source, sort: filters.sort })
  }

  /** What an empty list says: about the filters, or about the source being empty. */
  const emptyText = $derived(
    isFiltered(filters)
      ? 'No course matches these filters.'
      : filters.source === 'mine'
        ? "You haven't published a course yet."
        : filters.source === 'friends'
          ? "Your friends haven't shared a course yet."
          : filters.source === 'community'
            ? 'No other player has published a course yet.'
            : 'There are no courses yet.',
  )
  const ANY = 'any'
</script>

<Layout title="Minigolf courses">
  <PageMain>
    <PageHeader title="Minigolf courses" sub="Find a course to play: the official ones, yours, your friends’ and everyone else’s.">
      {#snippet actions()}
        {#if $buildCourseHref}<a href={$buildCourseHref} class={buttonVariants({ variant: 'outline' })}><Plus size={16} />Build a course</a
          >{/if}
      {/snippet}
    </PageHeader>

    {#if sources.length > 1}
      <div class="flex flex-wrap gap-2" role="group" aria-label="Whose courses">
        <Chip variant="plain" selected={filters.source === null} onclick={() => set({ source: null })}>All</Chip>
        {#each sources as s (s)}
          <Chip variant="plain" selected={filters.source === s} onclick={() => set({ source: s })}>{SOURCE_LABEL[s]}</Chip>
        {/each}
      </div>
    {/if}

    <div class="flex flex-wrap items-center gap-2">
      <SearchInput bind:value={search} oninput={() => searchLater.call()} label="Search by course or author" class="w-full sm:w-[280px]" />
      <Select
        label="Difficulty"
        value={filters.difficulty ? String(filters.difficulty) : ANY}
        options={[{ value: ANY, label: 'Any difficulty' }, ...DIFFICULTIES.map(d => ({ value: String(d), label: DIFFICULTY_LABEL[d] }))]}
        onchange={v => set({ difficulty: DIFFICULTIES.find(d => String(d) === v) ?? null })}
      />
      <Select
        label="Length"
        value={filters.holes ?? ANY}
        options={[{ value: ANY, label: 'Any length' }, ...HOLE_RANGE_KEYS.map(h => ({ value: h, label: HOLE_RANGES[h].label }))]}
        onchange={v => set({ holes: HOLE_RANGE_KEYS.find(h => h === v) ?? null })}
      />
      <Select
        label="Played"
        value={filters.played === null ? ANY : filters.played ? 'yes' : 'no'}
        options={[
          { value: ANY, label: 'Played or not' },
          { value: 'no', label: 'Not played yet' },
          { value: 'yes', label: 'Played before' },
        ]}
        onchange={v => set({ played: v === ANY ? null : v === 'yes' })}
      />
      <Select
        label="Sort"
        value={filters.sort}
        options={sortsFor($ratings).map(o => ({ value: o, label: SORT_LABEL[o] }))}
        onchange={v => set({ sort: SORTS.find(o => o === v) ?? 'popular' })}
      />
    </div>
    {#if features.length}
      <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Has on its holes">
        <span class="text-small text-text-muted">Has</span>
        {#each features as f (f)}
          <Chip variant="plain" selected={filters.features.includes(f)} onclick={() => toggleFeature(f)}>{featureLabel(f)}</Chip>
        {/each}
      </div>
    {/if}

    {#if notice}<p role="status" class="text-label text-text-muted">{notice}</p>{/if}
    {#if error}<ErrorText>{error}</ErrorText>{/if}

    {#if courses === null}
      {#if !error}
        <LoadingBlock label="Loading courses" onretry={() => load(filters)}>
          {#snippet skeleton()}
            <ul class="grid gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {#each Array.from({ length: 8 }, (_, i) => i) as i (i)}
                <li class="card flex flex-col gap-3 p-3">
                  <Skeleton class="h-[132px] w-full rounded-chip" />
                  <Skeleton class="w-2/3 font-display text-player-name leading-none">Course name</Skeleton>
                  <Skeleton class="w-1/2 text-caption">9 holes · par 27</Skeleton>
                  <Skeleton class="h-9 w-full rounded-md" />
                </li>
              {/each}
            </ul>
          {/snippet}
        </LoadingBlock>
      {/if}
    {:else if courses.length === 0}
      <div class="card flex flex-col items-start gap-3 p-6">
        <p class="text-body">{emptyText}</p>
        {#if isFiltered(filters)}
          <Button variant="outline" onclick={clear}>Clear filters</Button>
        {:else if filters.source === 'mine' && $buildCourseHref}
          <a href={$buildCourseHref} class={buttonVariants({ variant: 'outline' })}>Build a course</a>
        {/if}
      </div>
    {:else}
      <div class="flex items-center gap-3 text-small text-text-muted">
        <span role="status">{plural(total, 'course')}</span>
        {#if isFiltered(filters)}<button type="button" class="font-semibold text-accent" onclick={clear}>Clear filters</button>{/if}
      </div>
      <ul class="grid gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-label="Courses">
        {#each courses as c (c.id)}
          <CourseTile course={c} onpreview={() => ((notice = ''), (previewing = c))} />
        {/each}
      </ul>
      {#if courses.length < total}
        <Button variant="outline" class="self-center" disabled={loadingMore} onclick={() => void more()}>
          {loadingMore ? 'Loading…' : `Show ${Math.min(PAGE_SIZE, total - courses.length)} more`}
        </Button>
      {/if}
    {/if}
  </PageMain>

  {#if previewing}
    {@const c = previewing}
    <CoursePreviewModal
      course={c}
      oncopy={c.source === 'friends' || c.source === 'community' ? () => void copy(c) : null}
      onreport={c.source === 'friends' || c.source === 'community' ? () => ((previewing = null), (reporting = c)) : null}
      onclose={() => (previewing = null)}
    />
  {/if}
  {#if reporting}
    <ReasonModal
      title="Report this course?"
      subtitle={`Tell a moderator what is wrong with “${reporting.name}”. You can report a course once.`}
      confirmLabel="Send report"
      placeholder="For example: an offensive name"
      required
      onconfirm={(reason: string) => void sendReport(reason)}
      oncancel={() => (reporting = null)}
    />
  {/if}
</Layout>
