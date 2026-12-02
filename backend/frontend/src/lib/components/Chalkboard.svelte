<script lang="ts">
  // Scored | Left for each visit of the leg. Old "left" values are struck through;
  // the thrower's running visit is the highlighted last row. A team's chalkboard marks each
  // visit with the initial of the player who threw it.
  import type { Visit } from '$lib/visitHistory.js'

  let {
    visits,
    current,
    active,
    marks = null,
    currentMark = null,
    label = 'Chalkboard',
    compact = false,
  }: {
    visits: Visit[]
    current: { scored: number; left: number; bust: boolean } | null
    active: boolean
    /** One per visit: who threw it (teams). */
    marks?: string[] | null
    currentMark?: string | null
    label?: string
    /** Phone card: a smaller face, so three digits fit the narrow columns and the rows fit whole. */
    compact?: boolean
  } = $props()
  // One size set per variant, so the markup below has no compact branches
  const t = $derived(
    compact
      ? {
          box: 'px-2 py-[6px]',
          rule: 'inset-y-[6px]',
          head: 'h-6',
          row: 'h-10',
          cur: 'h-11',
          face: 'text-[26px]',
          scoredPad: 'pr-2',
          leftPad: 'pl-2',
        }
      : {
          box: 'min-h-[120px] px-3 py-[10px]',
          rule: 'inset-y-[10px]',
          head: 'h-7',
          row: 'h-11',
          cur: 'h-[46px]',
          face: 'text-[34px]',
          scoredPad: 'pr-[14px]',
          leftPad: 'pl-[14px]',
        },
  )
</script>

{#snippet mark(text: string | null | undefined, highlight: boolean)}
  {#if text}<span class="font-sans text-[13px] font-semibold {highlight ? 'text-accent' : 'text-text-dim'}">{text}</span>{/if}
{/snippet}

<div
  class="relative mt-auto flex-1 max-h-[340px] flex flex-col box-border rounded-lg border {t.box} border-line-2
            {active ? 'bg-surface-chip' : 'bg-surface-inset'}"
  role="region"
  aria-label={label}
>
  <span class="absolute left-1/2 {t.rule} w-px bg-line-chip" aria-hidden="true"></span>
  <div class="grid grid-cols-2 shrink-0 items-center label-caps text-[13px] {t.head} text-text-dim">
    <span class="text-right {t.scoredPad}">Scored</span><span class={t.leftPad}>Left</span>
  </div>
  <!-- Newest at the bottom; older rows scroll out of view at the top -->
  <div class="flex-1 min-h-0 flex flex-col justify-end overflow-hidden">
    {#each visits as v, i (i)}
      {@const latest = !current && i === visits.length - 1}
      <div class="grid grid-cols-2 {t.row} {t.face} shrink-0 items-center font-display leading-none tabular-nums">
        <span
          class="{t.scoredPad} flex items-baseline justify-end gap-[10px] font-bold {v.bust
            ? 'text-danger-text'
            : active
              ? 'text-ink-soft'
              : 'text-ink-3'}"
        >
          {@render mark(marks?.at(i), false)}<span>{v.bust ? 'Bust' : v.scored}</span>
        </span>
        <span class="{t.leftPad} {latest && !active ? 'font-bold text-text' : 'font-semibold text-text-dim line-through'}">{v.left}</span>
      </div>
    {/each}
    {#if current}
      <div
        class="grid grid-cols-2 shrink-0 items-center rounded-sm bg-surface-key font-display font-bold leading-none tabular-nums {t.face} {t.cur}"
      >
        <span class="{t.scoredPad} flex items-baseline justify-end gap-[10px] {current.bust ? 'text-danger-text' : 'text-accent'}">
          {@render mark(currentMark, true)}<span>{current.bust ? 'Bust' : current.scored}</span>
        </span>
        <span class="{t.leftPad} text-text">{current.left}</span>
      </div>
    {/if}
  </div>
</div>
