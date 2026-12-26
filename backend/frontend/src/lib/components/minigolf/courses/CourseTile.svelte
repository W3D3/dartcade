<!-- A course on the Browse page (design: Minigolf-Courses): its first hole, name, difficulty, line and author; Preview and Play. -->
<script lang="ts">
  import { Check } from '@lucide/svelte'
  import { Button, buttonVariants } from '$lib/components/ui/button/index.js'
  import HoleThumb from '../editor/HoleThumb.svelte'
  import DifficultyPill from './DifficultyPill.svelte'
  import CourseRating from '../ratings/CourseRating.svelte'
  import { plural } from '$lib/fmt'
  import { hrefs } from '$lib/routes'
  import { authorLine, type CourseCard } from '$lib/minigolf/catalog'

  let { course, onpreview }: { course: CourseCard; onpreview: () => void } = $props()
</script>

<li class="card flex min-w-0 flex-col gap-3 p-3">
  <button type="button" class="relative cursor-pointer rounded-chip" aria-label={`Preview ${course.name}`} onclick={onpreview}>
    <HoleThumb hole={course.thumbnail} class="h-[132px] w-full p-2" />
    <DifficultyPill difficulty={course.difficulty} class="absolute right-2 top-2" />
    {#if course.lastPlayedAt}
      <span class="absolute left-2 top-2 inline-flex items-center gap-1 rounded-sm bg-surface-1/85 px-2 py-[3px] text-micro text-ink-2"
        ><Check size={12} aria-hidden="true" />Played</span
      >
    {/if}
  </button>
  <div class="flex min-w-0 grow flex-col gap-[3px]">
    <h3 class="truncate font-display text-player-name font-bold uppercase leading-none">{course.name}</h3>
    <span class="truncate type-mono-sm text-text-muted"
      >{plural(course.holeCount, 'hole')} · par {course.par} · {plural(course.plays, 'play')}</span
    >
    <span class="truncate text-small {course.source === 'official' ? 'text-text-muted' : 'text-accent'}">{authorLine(course)}</span>
    {#if course.rating !== undefined}<CourseRating rating={course.rating} myRating={course.myRating} />{/if}
    {#if course.description}<p class="mt-1 line-clamp-2 text-small text-text-muted">{course.description}</p>{/if}
  </div>
  <div class="flex gap-2">
    <Button variant="outline" size="sm" class="grow" onclick={onpreview}>Preview</Button>
    <a href={hrefs.play(`course=${encodeURIComponent(course.id)}`)} class="{buttonVariants({ variant: 'accent' })} h-9 grow">Play</a>
  </div>
</li>
