<script lang="ts">
  import { FOREST_LAYERS } from '$lib/dungeon/forest'
  // The picture behind the battle's heroes and enemies. Each layer is as tall as the stage and tiled
  // sideways (as wide as the stage plus one tile, so any aspect ratio is covered), and drifts one tile left
  // on a loop: a transform only, so it stays on the compositor. It stands still with reduced motion and
  // while the tab is hidden. A dark gradient keeps the plates' text readable.
  let { height }: { height: number } = $props()
  let hidden = $state(false)
</script>

<svelte:document onvisibilitychange={() => (hidden = document.hidden)} />

<div
  aria-hidden="true"
  class="forest pointer-events-none absolute inset-x-0 top-0 overflow-hidden"
  data-testid="forest-backdrop"
  style:height="{height}px"
  data-paused={hidden || undefined}
>
  {#each FOREST_LAYERS as layer (layer.id)}
    <span
      class="layer absolute inset-y-0 left-0"
      data-layer={layer.id}
      style:--tile="calc(100cqh * {layer.ratio})"
      style:--seconds="{layer.seconds}s"
      style:background-image="url({layer.src})"
    ></span>
  {/each}
  <span class="absolute inset-0 bg-linear-to-b from-[#0e0a14]/40 via-transparent to-[#0e0a14]/55"></span>
</div>

<style>
  .forest {
    container-type: size;
  }
  .layer {
    width: calc(100% + var(--tile));
    background-repeat: repeat-x;
    background-position: left bottom;
    background-size: var(--tile) 100%;
    image-rendering: pixelated;
    will-change: transform;
    animation: drift var(--seconds) linear infinite;
  }
  [data-paused] .layer {
    animation-play-state: paused;
  }
  @keyframes drift {
    to {
      transform: translateX(calc(-1 * var(--tile)));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .layer {
      animation: none;
      will-change: auto;
    }
  }
</style>
