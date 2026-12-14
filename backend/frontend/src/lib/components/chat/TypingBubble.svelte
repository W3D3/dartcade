<script lang="ts">
  // "Lena is typing": three dots in a bubble beside their avatar (still dots with reduced motion).
  import Avatar from '$lib/components/Avatar.svelte'
  import { enter } from '$lib/chat/motion'
  import type { Face } from '$lib/face'

  let { name, face }: { name: string; face: Face | null } = $props()
</script>

<div class="flex items-end gap-[10px] {enter('fade')}">
  <Avatar {name} {face} size={32} />
  <div
    aria-label="{name} is typing"
    class="flex gap-[5px] items-center h-9 px-[14px] rounded-[18px_18px_18px_6px] bg-surface-row border border-line"
  >
    {#each [0, 1, 2] as i (i)}<span class="dot size-[7px] rounded-full bg-text-muted" style:animation-delay="{i * 0.15}s"></span>{/each}
  </div>
</div>

<style>
  @keyframes dot {
    0%,
    80%,
    100% {
      opacity: 0.25;
    }
    40% {
      opacity: 1;
    }
  }
  .dot {
    animation: dot 1.2s infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    .dot {
      animation: none;
    }
  }
</style>
