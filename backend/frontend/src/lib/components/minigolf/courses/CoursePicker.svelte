<!--
  Choose a course (design: Play-Minigolf's dialog): the official courses, the ones the player played
  lately and their own, each with its thumbnail, and the Mixed course; the course picked here shows
  beside the list (above it on a phone): what it is (CourseSummary), then hole by hole. Use this course hands it to the game's
  settings. Browse all opens the Browse page, which finds every course the player may play.
-->
<script lang="ts">
  import { Shuffle } from '@lucide/svelte'
  import Modal from '$lib/components/ui/modal/modal.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { RadioGroup, RadioGroupItem } from '$lib/components/ui/radio-group/index.js'
  import { Skeleton } from '$lib/components/ui/skeleton/index.js'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import HoleThumb from '../editor/HoleThumb.svelte'
  import CoursePreviewPane from './CoursePreviewPane.svelte'
  import CourseSummary from './CourseSummary.svelte'
  import { hrefs } from '$lib/routes'
  import { plural } from '$lib/fmt'
  import { buildCourseHref } from '$lib/minigolf/userCourses'
  import {
    MIXED_COURSE,
    authorTag,
    loadPickerGroups,
    loadPreview,
    type CourseCard,
    type CoursePreview,
    type PickerGroups,
  } from '$lib/minigolf/catalog'

  let {
    value,
    current,
    onpick,
    onclose,
  }: {
    /** The game's course now. */
    value: string
    /** Its card, when it has one (not Mixed, and the player may see it). */
    current: CourseCard | null
    onpick: (id: string) => void
    onclose: () => void
  } = $props()

  let groups = $state<PickerGroups | null>(null)
  let total = $state(0)
  let failed = $state(false)
  // svelte-ignore state_referenced_locally
  let picked = $state(value)
  let preview = $state<CoursePreview | null>(null)

  $effect(() => {
    void loadPickerGroups(current).then(r => {
      if (!r) failed = true
      else ({ groups, total } = r)
    })
  })
  // The picked course's card is known from the list at once; its holes load after
  const pickedCard = $derived(groups?.flatMap(g => g.courses).find(c => c.id === picked) ?? null)
  $effect(() => {
    const id = picked
    preview = null
    if (id === MIXED_COURSE) return
    void loadPreview(id).then(p => {
      if (picked === id) preview = p
    })
  })
</script>

<Modal title="Choose a course" {onclose} widthClass="md:max-w-[860px]" class="max-md:h-dvh max-md:max-h-dvh max-md:rounded-none">
  <div class="flex shrink-0 flex-col gap-2">
    <div class="flex items-center gap-[14px]">
      <span class="field-label">Course</span>
      <a href={hrefs.minigolfBrowse()} class="ml-auto text-small font-semibold">Browse all{total ? ` · ${total}` : ''}</a>
      {#if $buildCourseHref}<a href={$buildCourseHref} class="text-small font-semibold text-ink-2">+ Build a course</a>{/if}
    </div>
    <div class="grid gap-3 md:h-[460px] md:grid-cols-[minmax(200px,250px)_1fr]">
      <div class="flex min-h-0 flex-col gap-3 md:order-last">
        {#if pickedCard}<CourseSummary course={pickedCard} title />{/if}
        {#key picked}<CoursePreviewPane {preview} mixed={picked === MIXED_COURSE} class="h-[300px] md:h-auto md:min-h-0 md:grow" />{/key}
      </div>
      {#if failed}
        <ErrorText>Couldn't load the courses.</ErrorText>
      {:else if !groups}
        <div class="flex flex-col gap-[6px]" aria-busy="true" aria-label="Loading courses">
          {#each [0, 1, 2, 3] as i (i)}<Skeleton class="h-[52px] rounded-md" />{/each}
        </div>
      {:else}
        <RadioGroup
          value={picked}
          onValueChange={(id: string) => (picked = id)}
          aria-label="Course"
          class="flex min-h-0 flex-col gap-[6px] md:overflow-y-auto md:pr-1"
        >
          {#each groups as group (group.label)}
            {#if groups.length > 1}<h3 class="mt-1 label-caps text-micro text-text-dim">{group.label}</h3>{/if}
            {#each group.courses as c (c.id)}
              <RadioGroupItem value={c.id} variant="course">
                <HoleThumb hole={c.thumbnail} class="h-10 w-16" />
                <span class="flex min-w-0 flex-col gap-[2px]">
                  <span class="truncate font-display text-[18px] font-bold uppercase leading-none">{c.name}</span>
                  <span class="truncate font-mono text-micro text-text-muted"
                    >{plural(c.holeCount, 'hole')} · par {c.par}<span class="text-accent">{authorTag(c)}</span></span
                  >
                </span>
              </RadioGroupItem>
            {/each}
          {/each}
          <RadioGroupItem value={MIXED_COURSE} variant="course">
            <span
              class="flex h-10 w-16 shrink-0 items-center justify-center rounded-chip border border-dashed border-line-chip text-text-muted"
            >
              <Shuffle size={18} aria-hidden="true" />
            </span>
            <span class="flex min-w-0 flex-col gap-[2px]">
              <span class="truncate font-display text-[18px] font-bold uppercase leading-none">Mixed course</span>
              <span class="truncate font-mono text-micro text-text-muted">9 random holes</span>
            </span>
          </RadioGroupItem>
        </RadioGroup>
      {/if}
    </div>
  </div>
  {#snippet footer()}
    <Button variant="accent" class="h-12 px-[26px] text-body-lg" onclick={() => onpick(picked)}>Use this course</Button>
  {/snippet}
</Modal>
