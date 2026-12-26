<!-- Five star buttons to rate with: hovering previews, the picked ones stay gold. -->
<script lang="ts">
  import { Star } from '@lucide/svelte'

  let {
    value,
    onpick,
    disabled = false,
    size = 28,
    label = 'Your rating',
  }: { value: number | null; onpick: (stars: number) => void; disabled?: boolean; size?: number; label?: string } = $props()
  let hover = $state<number | null>(null)
  const shown = $derived(hover ?? value ?? 0)
</script>

<div role="group" aria-label={label} class="flex items-center" onpointerleave={() => (hover = null)}>
  {#each [1, 2, 3, 4, 5] as n (n)}
    <button
      type="button"
      aria-label="{n} {n === 1 ? 'star' : 'stars'}"
      aria-pressed={value === n}
      {disabled}
      onpointerenter={() => (hover = n)}
      onfocus={() => (hover = n)}
      onblur={() => (hover = null)}
      onclick={() => onpick(n)}
      class="flex cursor-pointer items-center justify-center rounded-md p-1 outline-none disabled:cursor-default disabled:opacity-60 focus-visible:[outline:2px_solid_var(--color-accent)]
             {n <= shown ? 'text-gold' : 'text-line-chip hover:text-text-dim'}"
    >
      <Star {size} fill="currentColor" strokeWidth={0} />
    </button>
  {/each}
</div>
