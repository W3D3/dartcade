<!-- A list of rows while it loads, each the size of the real one: an optional round picture (`avatar`, its size
     class), a title and a line under it in the rows' own text sizes, and an optional button (`action`). -->
<script lang="ts">
  import { Skeleton } from '$lib/components/ui/skeleton'
  import { cn } from '$lib/utils.js'

  let {
    rows = 3,
    avatar = '',
    line = true,
    action = false,
    class: className = 'gap-[10px]',
  }: { rows?: number; avatar?: string; line?: boolean; action?: boolean; class?: string } = $props()
</script>

<ul class={cn('flex flex-col', className)}>
  {#each Array.from({ length: rows }, (_, i) => i) as i (i)}
    <li class="flex items-center gap-3">
      {#if avatar}<Skeleton class="shrink-0 rounded-full {avatar}" />{/if}
      <span class="flex min-w-0 flex-1 flex-col">
        <Skeleton class="w-2/5 text-body">Name</Skeleton>
        {#if line}<Skeleton class="w-3/5 text-small">Line</Skeleton>{/if}
      </span>
      {#if action}<Skeleton class="h-8 w-20 shrink-0 rounded-md" />{/if}
    </li>
  {/each}
</ul>
