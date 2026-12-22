<!-- A creation's picture (Create artboard): a mission's first steps, numbered (`mini`: three bars, as on the phone's rows); a hole drawn small; a course's first holes side by side. -->
<script lang="ts">
  import { Flag } from '@lucide/svelte'
  import HoleView from '$lib/components/minigolf/HoleView.svelte'
  import type { Creation } from '$lib/create/view'

  let { preview, mini = false, class: className = 'h-[150px]' }: { preview: Creation['preview']; mini?: boolean; class?: string } = $props()
  const empty = $derived(preview.kind === 'holes' && preview.holes.length === 0)
  const single = $derived(preview.kind === 'holes' && preview.holes.length === 1)
</script>

{#if preview.kind === 'steps' && mini}
  <div class="flex flex-col justify-center gap-1 rounded-xl bg-surface-1 p-2 {className}" aria-hidden="true">
    {#each ['w-[90%]', 'w-[75%]', 'w-[82%]'] as width, i (i)}
      <span class="h-1.5 rounded-full {i === 0 ? 'bg-accent' : 'bg-line-chip'} {width}"></span>
    {/each}
  </div>
{:else if preview.kind === 'steps'}
  <div
    class="flex flex-col justify-center gap-2 overflow-hidden rounded-xl bg-linear-160 from-surface-picked to-surface-1 px-4 py-3.5 {className}"
    aria-hidden="true"
  >
    {#each preview.steps.slice(0, 3) as step, i (i)}
      <div class="flex items-center gap-2 truncate text-caption text-ink-2">
        <span
          class="flex size-[18px] flex-none items-center justify-center rounded-[5px] bg-surface-chip font-display text-caption font-bold text-accent"
          >{i + 1}</span
        >{step}
      </div>
    {/each}
  </div>
{:else if empty}
  <div
    class="flex items-center justify-center rounded-xl bg-surface-1 text-text-dim {className}"
    role="img"
    aria-label="No holes yet"
    title="No holes yet"
  >
    <Flag size={28} aria-hidden="true" />
  </div>
{:else}
  <div class="flex items-center justify-center gap-1.5 overflow-hidden rounded-xl bg-surface-1 p-3 {className}" aria-hidden="true">
    {#each preview.holes as hole, i (i)}
      <!-- pointer-events-none: HoleView's svg is touch-none, which would stop the list scrolling on touch -->
      <div class="pointer-events-none h-full {single ? 'w-full max-w-[220px]' : 'min-w-0 flex-1'}">
        <HoleView {hole} ball={hole.tee} halo={false} detail={false} />
      </div>
    {/each}
  </div>
{/if}
