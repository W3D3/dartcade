<script lang="ts">
  // A leg's three skill letters in the Coach page's list, each over its skill's name, in the tones
  // the leg review's take uses (TakeCard); a dash for a skill the leg didn't test.
  import type { CoachLegRow } from '$lib/api'
  import { legGrades } from '$lib/coach/list'
  import { pillTone, SKILL_TONE } from '$lib/coach/tone'

  let { row }: { row: Pick<CoachLegRow, 'grades'> } = $props()
</script>

<ul aria-label="Grades" class="flex gap-1.5">
  {#each legGrades(row) as g (g.name)}
    <li class="flex w-[52px] flex-col items-center gap-0.5">
      <span
        class="flex size-7 items-center justify-center rounded-md font-display text-lead font-bold {pillTone(
          SKILL_TONE[g.grade ?? 'none'],
        )}"><span class="sr-only">{g.name} </span>{g.grade ?? '–'}</span
      >
      <span aria-hidden="true" class="text-micro text-text-dim">{g.name}</span>
    </li>
  {/each}
</ul>
