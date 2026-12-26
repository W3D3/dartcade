<!--
  What a course is, above its holes in Choose a course and in the Browse preview: its name (`title`),
  difficulty, author and description. The holes' own pane shows only the holes.
-->
<script lang="ts">
  import DifficultyPill from './DifficultyPill.svelte'
  import { authorLine, type CourseCard } from '$lib/minigolf/catalog'

  let { course, title = false }: { course: CourseCard; title?: boolean } = $props()
</script>

<div class="flex min-w-0 flex-col gap-1">
  {#if title}<h3 class="truncate font-display text-player-name font-bold uppercase leading-none">{course.name}</h3>{/if}
  <!-- The course's rating joins this row once ratings land (#955) -->
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-small">
    <DifficultyPill difficulty={course.difficulty} />
    <span class={course.source === 'official' ? 'text-text-muted' : 'text-accent'}>{authorLine(course)}</span>
  </div>
  {#if course.description}<p class="line-clamp-2 text-small text-text-muted">{course.description}</p>{/if}
</div>
