<!--
  A course from the Browse page, hole by hole, with what the data says about it (holes, par, plays,
  what is on its holes, when the player last played it) and Play this course, which sets up a
  Minigolf game on it. A player's course can be copied to edit, a community course reported.
-->
<script lang="ts">
  import CourseRating from '../ratings/CourseRating.svelte'
  import { Copy, Flag } from '@lucide/svelte'
  import Modal from '$lib/components/ui/modal/modal.svelte'
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js'
  import CoursePreviewPane from './CoursePreviewPane.svelte'
  import CourseSummary from './CourseSummary.svelte'
  import { plural } from '$lib/fmt'
  import { hrefs } from '$lib/routes'
  import { featureLabel, loadPreview, type CourseCard, type CoursePreview } from '$lib/minigolf/catalog'

  let {
    course,
    oncopy,
    onreport,
    onclose,
  }: {
    course: CourseCard
    /** Copy it as the player's own draft; null when they can't (official or already theirs). */
    oncopy: (() => void) | null
    onreport: (() => void) | null
    onclose: () => void
  } = $props()

  let preview = $state<CoursePreview | null>(null)
  let missing = $state(false)
  $effect(() => {
    void loadPreview(course.id).then(p => {
      preview = p
      missing = !p
    })
  })
  const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
</script>

<Modal
  title={course.name}
  subtitle={`${plural(course.holeCount, 'hole')} · par ${course.par}`}
  {onclose}
  widthClass="md:max-w-[760px]"
  class="max-md:h-dvh max-md:max-h-dvh max-md:rounded-none"
>
  <CourseSummary {course} />
  {#if missing}
    <p class="text-label text-text-muted">This course isn't available any more.</p>
  {:else}
    <CoursePreviewPane {preview} class="h-[340px] shrink-0 md:h-[420px]" />
  {/if}
  <dl class="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
    {#each [['Holes', String(course.holeCount)], ['Par', String(course.par)], ['Played', plural(course.plays, 'time')], ['Published', course.publishedAt ? date(course.publishedAt) : '—']] as [term, value] (term)}
      <div class="flex flex-col gap-[2px]">
        <dt class="label-caps text-micro text-text-dim">{term}</dt>
        <dd class="font-mono text-label">{value}</dd>
      </div>
    {/each}
  </dl>
  {#if course.rating !== undefined}<CourseRating rating={course.rating} myRating={course.myRating} />{/if}
  {#if course.features.length || course.lastPlayedAt}
    <div class="flex flex-wrap items-center gap-2 text-small text-text-muted">
      {#each course.features as f (f)}<span class="rounded-sm border border-line-2 px-2 py-[2px] text-ink-2">{featureLabel(f)}</span>{/each}
      {#if course.lastPlayedAt}<span>You last played it on {date(course.lastPlayedAt)}</span>{/if}
    </div>
  {/if}
  {#snippet footer()}
    <div class="flex w-full flex-wrap items-center gap-2">
      {#if oncopy}<Button variant="ghost" onclick={oncopy}><Copy size={14} />Make a copy</Button>{/if}
      {#if onreport}<Button variant="ghost" onclick={onreport}><Flag size={14} />Report</Button>{/if}
      <a
        href={hrefs.play(`course=${encodeURIComponent(course.id)}`)}
        class="{buttonVariants({ variant: 'accent' })} ml-auto h-12 px-[26px] text-body-lg">Play this course</a
      >
    </div>
  {/snippet}
</Modal>
