<script lang="ts">
  // A Stats page's numbers while they load for the first time: the page's own boxes (the same grid,
  // paddings and chart heights), greyed, so the numbers take their place without moving anything.
  import { Skeleton } from '$lib/components/ui/skeleton'
  import type { StatsMode } from '$shared/statsModes'

  let { mode, revealed = true }: { mode: StatsMode; revealed?: boolean } = $props()

  // Which page each mode has: X01's sections of tiles (StatsOverview and its siblings), or the band of
  // numbers over a grid of charts (ModeTiles and the cards under it). A new mode picks one here.
  const LAYOUTS: Record<StatsMode, 'sections' | 'band'> = {
    x01: 'sections',
    atc: 'band',
    cricket: 'band',
    hilo: 'band',
    killer: 'band',
    p121: 'band',
    bobs27: 'band',
  }

  const CHART = 'h-[200px] w-full sm:h-auto sm:aspect-440/210'
</script>

{#snippet card(cls = '')}
  <div class="card flex min-w-0 flex-col gap-3 p-4 sm:px-5 sm:py-[18px] {cls}">
    <Skeleton class="w-fit text-body leading-normal font-semibold">Marks per round</Skeleton>
    <Skeleton class="rounded-md {CHART}" />
  </div>
{/snippet}

<div role="status" aria-busy="true" aria-label="Loading your stats" class="flex flex-col gap-4 {revealed ? '' : 'invisible'}">
  {#if LAYOUTS[mode] === 'band'}
    <div class="grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-card border border-line-2 bg-line-2 lg:grid-cols-4">
      {#each { length: 4 } as _, i (i)}
        <div class="flex min-w-0 flex-col gap-1.5 bg-surface-panel p-4 sm:px-[22px]">
          <Skeleton class="w-fit text-caption label-caps">Marks per round</Skeleton>
          <Skeleton class="h-10 w-16" />
        </div>
      {/each}
    </div>
    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px]">
      {#each { length: 5 } as _, i (i)}{@render card()}{/each}
    </div>
  {:else}
    <div class="flex gap-1.5">
      {#each ['Overview', 'Scoring', 'Checkout'] as label (label)}<Skeleton class="rounded-full px-3 text-small leading-8">{label}</Skeleton
        >{/each}
    </div>
    <div class="mt-1 flex flex-col gap-3">
      <Skeleton class="h-12 w-52" />
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {#each { length: 5 } as _, i (i)}
          <div class="card flex min-w-0 flex-col gap-1.5 px-[18px] py-4 {i === 4 ? 'max-lg:col-span-2' : ''}">
            <Skeleton class="w-fit text-micro/normal label-caps">3-dart average</Skeleton>
            <Skeleton class="h-10 w-24" />
            <Skeleton class="w-fit text-caption leading-normal">Your first three visits</Skeleton>
            <Skeleton class="h-[34px] w-[150px] max-w-full" />
          </div>
        {/each}
      </div>
      <div class="grid gap-4 md:grid-cols-2">{@render card()}{@render card()}</div>
    </div>
  {/if}
</div>
