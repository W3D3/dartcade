<script lang="ts">
  // The dart being played, over the enemies (Dungeon-Pixel-Pop): its number pops in, each modifier
  // pops in above it and drops in, changing the number (gold once changed), an effect that leaves the
  // number alone floats away, and the number drops into the enemy. Nothing stays once it landed. Hidden
  // with reduced motion: This visit shows the result. `now` is lib/dungeon/pop.ts's.
  import type { ItemNames } from '$lib/dungeon/battle'
  import type { PopNow } from '$lib/dungeon/pop'
  import { stacks } from '$lib/dungeon/pop'
  import type { Ring } from '$shared/dungeon/hit'
  import { Shield } from '@lucide/svelte'
  import PopChip from './PopChip.svelte'

  let {
    now,
    dart,
    compact = false,
    items = {},
  }: { now: PopNow | null; dart: { number: number; ring: Ring } | null; compact?: boolean; items?: ItemNames } = $props()
</script>

<span
  role="status"
  aria-label="Dart damage"
  class="pointer-events-none absolute z-10 motion-reduce:hidden {compact
    ? 'top-0 left-1/2 h-[92px] w-[150px] -translate-x-1/2'
    : 'top-0 left-1/2 h-[152px] w-[260px] -translate-x-1/2'}"
  data-testid="dart-pop"
>
  {#if now}
    {#key now.id}
      {#if now.chip && !now.landing}
        <span class="absolute inset-x-0 top-0 flex justify-center {stacks(now.chip) ? 'chip-drop' : 'chip-float'}">
          <PopChip step={now.chip} {dart} {items} tip={false} size={compact ? 'small' : 'pop'} />
        </span>
      {/if}
      <span
        class="absolute inset-x-0 bottom-1 flex items-center justify-center {compact ? 'top-9' : 'top-11'} {now.landing
          ? compact
            ? 'num-land-short'
            : 'num-land'
          : now.chip
            ? 'num-swap'
            : 'num-pop'}"
      >
        <span
          class="font-display leading-none font-bold whitespace-nowrap {compact
            ? 'text-5xl [text-shadow:0_2px_0_#0e0a14]'
            : 'text-8xl [text-shadow:0_5px_0_#0e0a14]'} {now.modified ? 'text-dg-gold' : 'text-dg-text'}"
          data-testid="dart-pop-number">{now.value}</span
        >
        {#if now.blocked}
          <span
            class="ml-2 inline-flex items-center gap-1 font-display font-bold whitespace-nowrap text-dg-block {compact
              ? 'text-base'
              : 'text-2xl'}"
            data-testid="dart-pop-blocked"><Shield class={compact ? 'size-4' : 'size-6'} aria-hidden="true" />{now.blocked} blocked</span
          >
        {/if}
      </span>
    {/key}
  {/if}
</span>

<style>
  .num-pop {
    animation: num-pop 0.3s ease-out both;
  }
  .num-swap {
    animation: num-swap 0.26s ease-out both;
  }
  .num-land {
    animation: num-land 0.4s ease-in both;
  }
  .num-land-short {
    animation: num-land-short 0.4s ease-in both;
  }
  .chip-drop {
    animation: chip-drop 0.34s ease-out both;
  }
  .chip-float {
    animation: chip-float 0.34s ease-out both;
  }
  @keyframes num-pop {
    0% {
      opacity: 0;
      transform: scale(0.6);
    }
    35% {
      opacity: 1;
      transform: scale(1.35);
    }
    100% {
      transform: scale(1);
    }
  }
  @keyframes num-swap {
    0% {
      transform: scale(1.7);
    }
    100% {
      transform: scale(1);
    }
  }
  @keyframes num-land {
    0% {
      opacity: 1;
      transform: none;
    }
    100% {
      opacity: 0;
      transform: translateY(120px) scale(0.35);
    }
  }
  @keyframes num-land-short {
    0% {
      opacity: 1;
      transform: none;
    }
    100% {
      opacity: 0;
      transform: translateY(70px) scale(0.35);
    }
  }
  @keyframes chip-drop {
    0% {
      opacity: 0;
      transform: translateY(10px) scale(0.4);
    }
    30% {
      opacity: 1;
      transform: scale(1.18);
    }
    50%,
    75% {
      opacity: 1;
      transform: none;
    }
    100% {
      opacity: 0;
      transform: translateY(46px) scale(0.35);
    }
  }
  @keyframes chip-float {
    0% {
      opacity: 0;
      transform: translateY(10px) scale(0.4);
    }
    30% {
      opacity: 1;
      transform: scale(1.18);
    }
    50%,
    75% {
      opacity: 1;
      transform: none;
    }
    100% {
      opacity: 0;
      transform: translateY(-30px) scale(0.8);
    }
  }
</style>
