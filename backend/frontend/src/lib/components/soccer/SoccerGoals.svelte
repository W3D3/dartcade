<!-- A side's goals as a row of balls up to the target, the ones still to score dashed. -->
<script lang="ts">
  import SoccerBall from '$lib/components/soccer/SoccerBall.svelte'

  let { goals, target, side, size }: { goals: number; target: number; side: number; size: number } = $props()
</script>

<span class="flex flex-wrap gap-[5px]" aria-hidden="true">
  {#each { length: target }, i (i)}
    {#if i < goals}<SoccerBall {size} class={side === 0 ? 'text-accent' : 'text-ink-2'} />{:else}<span
        class="block box-border rounded-full border-[1.5px] border-dashed border-line-chip"
        style:width="{size}px"
        style:height="{size}px"
      ></span>{/if}
  {/each}
</span>
