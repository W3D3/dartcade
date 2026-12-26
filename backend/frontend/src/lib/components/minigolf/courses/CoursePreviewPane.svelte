<!--
  One course hole by hole (design: Play-Minigolf's Choose a course): the hole drawn big, the course's
  description and difficulty over it, a strip of numbered holes to step through (arrow keys too) and
  the hole's line. 3D loads the hole's 3D view, seen from straight above, only when asked for (it brings three.js). `preview`
  null: still loading. `mixed`: the random course, which has no holes to show.
-->
<script lang="ts">
  import { Shuffle } from '@lucide/svelte'
  import HoleView from '../HoleView.svelte'
  import HoleThumb from '../editor/HoleThumb.svelte'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import { Skeleton } from '$lib/components/ui/skeleton/index.js'
  import DifficultyPill from './DifficultyPill.svelte'
  import { toHole } from '$lib/minigolf/editor/store.svelte'
  import { holeLine, teeToCup, type CoursePreview } from '$lib/minigolf/catalog'

  let { preview, mixed = false, class: className = '' }: { preview: CoursePreview | null; mixed?: boolean; class?: string } = $props()

  // A new course remounts the pane (the callers key it), so it starts on its first hole in 2D
  let at = $state(0)
  let view = $state<'2d' | '3d'>('2d')
  const holes = $derived(preview?.holes ?? [])
  const shown = $derived(holes[at] ? toHole(holes[at]) : null)
  let strip = $state<HTMLDivElement>()

  function step(by: number): void {
    if (holes.length === 0) return
    at = (at + by + holes.length) % holes.length
    strip?.querySelectorAll('button')[at]?.focus()
  }
  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'ArrowRight') step(1)
    else if (e.key === 'ArrowLeft') step(-1)
    else return
    e.preventDefault()
  }
</script>

<div class="flex min-h-0 min-w-0 flex-col gap-2 {className}">
  {#if mixed}
    <div
      class="flex grow flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line-chip px-8 py-6 text-center text-text-muted"
    >
      <Shuffle size={28} aria-hidden="true" />
      <span class="font-display text-[24px] font-bold uppercase text-text">Mixed course</span>
      <span class="text-small">9 holes drawn at random from the official courses. Par is shown as each hole comes up.</span>
    </div>
    <div class="flex gap-1" aria-hidden="true">
      {#each Array.from({ length: 9 }, (_, i) => i) as i (i)}
        <span
          class="flex h-10 flex-1 items-center justify-center rounded-sm border border-dashed border-line-chip type-mono-sm text-text-dim"
          >?</span
        >
      {/each}
    </div>
    <span class="text-caption text-text-dim">Different every round</span>
  {:else if !preview}
    <div class="relative grow rounded-md bg-surface-inset" aria-busy="true" aria-label="Loading the course">
      <Skeleton class="absolute inset-6 rounded-md" />
    </div>
    <div class="flex gap-1" aria-hidden="true">
      {#each Array.from({ length: 9 }, (_, i) => i) as i (i)}<Skeleton class="h-10 flex-1 rounded-sm" />{/each}
    </div>
    <Skeleton class="w-48">Hole 1 of 9 · par 2</Skeleton>
  {:else}
    <div class="relative grow overflow-hidden rounded-md bg-surface-inset">
      {#if shown && view === '3d'}
        <!-- The 2D view's inset, so the description line stays clear of the hole -->
        <div class="absolute inset-0 px-2 pb-2 pt-[30px]">
          {#await import('$lib/components/minigolf/Hole3D.svelte')}
            <LoadingBlock label="Loading the 3D view" class="h-full" />
          {:then { default: Hole3D }}
            {#key shown.id}<Hole3D hole={shown} ball={shown.tee} overview />{/key}
          {/await}
        </div>
      {:else if shown}
        <!-- pointer-events-none: HoleView's svg is touch-none, which would stop a phone scrolling the sheet -->
        <div
          class="pointer-events-none absolute inset-0 px-2 pb-2 pt-[30px]"
          role="img"
          aria-label={`${preview.course.name}, ${holeLine(holes, at)}`}
        >
          <HoleView hole={shown} ball={shown.tee} halo={false} />
        </div>
      {/if}
      {#if preview.course.description}
        <span class="pointer-events-none absolute left-3 right-28 top-2 truncate text-caption text-text-muted"
          >{preview.course.description}</span
        >
      {/if}
      <DifficultyPill difficulty={preview.course.difficulty} class="absolute right-[10px] top-2" />
    </div>
    {#if holes.length > 0}
      <div bind:this={strip} class="flex gap-1" role="group" aria-label="Holes">
        {#each holes as h, i (h.id)}
          <button
            type="button"
            class="relative flex h-10 min-w-0 flex-1 cursor-pointer overflow-hidden rounded-sm border bg-surface-inset p-[3px] {i === at
              ? 'border-2 border-accent'
              : 'border-line-2 hover:border-text-dim'}"
            aria-label={`Hole ${i + 1}, par ${h.par}`}
            aria-pressed={i === at}
            tabindex={i === at ? 0 : -1}
            onclick={() => (at = i)}
            {onkeydown}
          >
            <HoleThumb hole={h} class="size-full" />
            <span class="absolute left-[3px] top-[2px] font-mono text-[9px] font-bold text-text [text-shadow:0_0_3px_#000]">{i + 1}</span>
          </button>
        {/each}
      </div>
      <div class="flex items-center gap-3">
        <span class="min-w-0 grow truncate type-mono-sm text-text-muted"
          >{`${holeLine(holes, at)} · ${teeToCup(holes[at])} tee to cup`}</span
        >
        <div class="flex shrink-0 gap-1 rounded-sm bg-surface-inset p-[2px]" role="group" aria-label="View">
          {#each [['2d', '2D'], ['3d', '3D']] as const as [v, label] (v)}
            <button
              type="button"
              aria-pressed={view === v}
              class="h-7 rounded-sm px-2 text-caption font-semibold {view === v
                ? 'bg-surface-2 text-text'
                : 'text-text-muted hover:text-text'}"
              onclick={() => (view = v)}>{label}</button
            >
          {/each}
        </div>
      </div>
    {:else}
      <span class="text-small text-text-muted">This course has no holes yet.</span>
    {/if}
  {/if}
</div>
