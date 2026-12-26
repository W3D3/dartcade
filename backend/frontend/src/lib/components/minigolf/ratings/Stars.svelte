<!-- An average as five stars, filled to the value (4.3 fills four and a third). Read out as "4.3 out of 5 stars". -->
<script lang="ts">
  import { Star } from '@lucide/svelte'
  import { fmtAverage } from '$lib/minigolf/ratings'

  let { value, size = 14, class: cls = '' }: { value: number; size?: number; class?: string } = $props()
  const fill = $derived(`${(Math.min(5, Math.max(0, value)) / 5) * 100}%`)
</script>

<span role="img" aria-label="{fmtAverage(value)} out of 5 stars" class="relative inline-flex shrink-0 {cls}">
  <span class="flex text-line-chip" aria-hidden="true">
    {#each [1, 2, 3, 4, 5] as n (n)}<Star {size} fill="currentColor" strokeWidth={0} />{/each}
  </span>
  <span class="absolute inset-y-0 left-0 flex overflow-hidden text-gold" style:width={fill} aria-hidden="true">
    {#each [1, 2, 3, 4, 5] as n (n)}<Star {size} fill="currentColor" strokeWidth={0} class="shrink-0" />{/each}
  </span>
</span>
