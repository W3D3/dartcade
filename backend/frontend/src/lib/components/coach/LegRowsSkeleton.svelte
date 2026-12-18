<!-- The Coach page's leg list while it loads: its column header and one game of `rows` legs the
     size of the real ones (Coach.svelte), so the list doesn't jump when the legs arrive. -->
<script lang="ts">
  import { Skeleton } from '$lib/components/ui/skeleton'
  import { LEG_COLUMNS } from '$lib/coach/list'

  let { rows = 5 }: { rows?: number } = $props()
</script>

<div aria-hidden="true" class="hidden gap-3.5 px-3.5 pb-1 text-[12px] font-semibold label-caps text-text-dim lg:grid {LEG_COLUMNS}">
  <span>Leg</span><span class="text-right">Result</span><span class="text-right">Darts</span><span class="text-right">Avg</span><span
    >Grades</span
  ><span>Coach found</span><span></span>
</div>
<div aria-hidden="true" class="flex items-center gap-3 px-3.5 py-3">
  <span class="flex grow flex-col gap-1.5"><Skeleton class="h-[18px] w-40" /><Skeleton class="h-3.5 w-64 max-w-full" /></span>
  <Skeleton class="h-6 w-12 rounded-full" />
</div>
<ul aria-hidden="true" class="flex flex-col">
  {#each { length: rows }, i (i)}
    <li class="border-t border-surface-inset">
      <div class="hidden items-center gap-3.5 px-3.5 py-2.5 lg:grid {LEG_COLUMNS}">
        <Skeleton class="h-[18px] w-12" />
        <Skeleton class="h-6 w-12 justify-self-end rounded-full" />
        <Skeleton class="h-6 w-8 justify-self-end" />
        <Skeleton class="h-6 w-10 justify-self-end" />
        <Skeleton class="h-[42px] w-[168px]" />
        <Skeleton class="h-6 w-32 rounded-full" />
        <Skeleton class="h-[38px] w-[104px] justify-self-end rounded-md" />
      </div>
      <div class="flex flex-col gap-2 p-3 lg:hidden">
        <div class="flex items-start justify-between gap-3">
          <Skeleton class="h-[18px] w-12" />
          <Skeleton class="h-6 w-12 rounded-full" />
        </div>
        <div class="flex items-center justify-between gap-4">
          <span class="flex gap-4"><Skeleton class="h-[26px] w-16" /><Skeleton class="h-[26px] w-16" /></span><Skeleton
            class="h-[42px] w-[168px]"
          />
        </div>
        <div class="flex items-center justify-between gap-2">
          <Skeleton class="h-6 w-32 rounded-full" /><Skeleton class="h-[38px] w-[104px] rounded-md" />
        </div>
      </div>
    </li>
  {/each}
</ul>
