<script lang="ts">
  // The damage numbers over an enemy: each hit pops up (a short rise and fade) and is then gone, so
  // nothing sticks to the enemy once the visit is told. With reduced motion they only fade in place.
  // The full list stays in the Details log.
  import { onDestroy } from 'svelte'

  let { hits, big = false }: { hits: number[]; big?: boolean } = $props()

  /** How long a number lives: the animation's length, then it is removed. */
  const POP_MS = 1000
  let pops = $state<{ id: number; n: number; last: boolean }[]>([])
  let seen = 0
  let nextId = 0
  const timers: ReturnType<typeof setTimeout>[] = []

  $effect(() => {
    // fewer hits than seen: a new visit started its list over
    if (hits.length < seen) seen = 0
    for (; seen < hits.length; seen++) {
      const id = nextId++
      pops.push({ id, n: hits[seen], last: seen === hits.length - 1 })
      timers.push(setTimeout(() => (pops = pops.filter(p => p.id !== id)), POP_MS))
    }
  })
  onDestroy(() => timers.forEach(clearTimeout))
</script>

{#if pops.length}
  <span
    aria-hidden="true"
    class="pointer-events-none absolute top-0 -left-2 z-10 flex flex-col items-end font-display font-bold text-dg-gold [text-shadow:0_2px_0_#0e0a14]"
    data-testid="hit-pops"
  >
    {#each pops as p (p.id)}
      <span class="hit-pop {p.last ? (big ? 'text-3xl' : 'text-2xl') : big ? 'text-2xl' : 'text-base'}">-{p.n}</span>
    {/each}
  </span>
{/if}

<style>
  .hit-pop {
    animation: hit-pop 1s ease-out both;
  }
  @keyframes hit-pop {
    0% {
      opacity: 0;
      transform: translateY(8px) scale(0.6);
    }
    15% {
      opacity: 1;
      transform: translateY(0) scale(1.25);
    }
    35% {
      transform: translateY(-6px) scale(1);
    }
    100% {
      opacity: 0;
      transform: translateY(-26px) scale(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .hit-pop {
      animation: hit-fade 1s ease-out both;
    }
    @keyframes hit-fade {
      0%,
      60% {
        opacity: 1;
      }
      100% {
        opacity: 0;
      }
    }
  }
</style>
