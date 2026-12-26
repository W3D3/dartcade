<!--
  The game's course in Minigolf's settings (design: Play-Minigolf): its first hole, name and line,
  and Change course, which opens Choose a course. Read only (a lobby member, not the host), it only
  shows the course. A course the player may not see (a friend's friends-only course the host
  picked) shows by `fallbackName`, without a picture.
-->
<script lang="ts">
  import { Shuffle } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Skeleton } from '$lib/components/ui/skeleton/index.js'
  import HoleThumb from '../editor/HoleThumb.svelte'
  import CoursePicker from './CoursePicker.svelte'
  import { MIXED_COURSE, authorTag, courseLine, loadPreview, type CourseCard } from '$lib/minigolf/catalog'

  let {
    value,
    fallbackName,
    readonly = false,
    onchange,
  }: { value: string; fallbackName: string; readonly?: boolean; onchange: (id: string) => void } = $props()

  // undefined: loading; null: no card (Mixed, or one the player can't see)
  let card = $state<CourseCard | null | undefined>(undefined)
  $effect(() => {
    const id = value
    card = id === MIXED_COURSE ? null : undefined
    if (id === MIXED_COURSE) return
    void loadPreview(id).then(p => {
      if (value === id) card = p?.course ?? null
    })
  })
  let choosing = $state(false)
</script>

<div class="flex items-center gap-3 rounded-md border border-line-2 bg-bg py-[10px] pl-[10px] pr-3">
  <span class="flex min-w-0 grow items-center gap-[14px]">
    {#if value === MIXED_COURSE}
      <span
        class="flex h-14 w-[88px] shrink-0 items-center justify-center rounded-chip border border-dashed border-line-chip text-text-muted"
      >
        <Shuffle size={22} aria-hidden="true" />
      </span>
    {:else if card === undefined}
      <Skeleton class="h-14 w-[88px] shrink-0 rounded-chip" />
    {:else}
      <HoleThumb hole={card?.thumbnail ?? null} class="h-14 w-[88px] p-1" />
    {/if}
    <span class="flex min-w-0 flex-col gap-[3px]">
      <span class="truncate font-display text-[24px] font-bold uppercase leading-none">
        {value === MIXED_COURSE ? 'Mixed course' : (card?.name ?? fallbackName)}
      </span>
      <span class="truncate type-mono-sm text-text-muted">
        {#if value === MIXED_COURSE}9 random holes · different every round
        {:else if card === undefined}<Skeleton class="w-40">9 holes · par 27 · Easy</Skeleton>
        {:else if card}{courseLine(card)}{authorTag(card)}
        {/if}
      </span>
    </span>
  </span>
  {#if !readonly}
    <Button variant="outline" class="shrink-0" onclick={() => (choosing = true)}>Change course</Button>
  {/if}
</div>

{#if choosing}
  <CoursePicker
    {value}
    current={card ?? null}
    onpick={(id: string) => {
      choosing = false
      if (id !== value) onchange(id)
    }}
    onclose={() => (choosing = false)}
  />
{/if}
