<script lang="ts">
  import { hpLabel } from '$lib/dungeon/hpLabel'

  // A hero's or enemy's HP bar (3px corners, as the artboards), in their class's colour or HP red,
  // with its numbers inside, outlined so they read over the fill and the empty track.
  // `gain` is HP about to come back (a rest's heal): a striped green stretch after the current HP.
  // `tall` is the 20px bar of the wide plates and the rest, the default 16px fits a phone's plate.
  // `label={false}` is a bare strip (the block bar). At 0 HP only the empty track and "0" show.
  let {
    hp,
    maxHp,
    colour = 'var(--color-dg-hp)',
    gain = 0,
    tall = false,
    label = true,
    narrow = false,
    class: className = '',
  }: {
    hp: number
    maxHp: number
    colour?: string
    gain?: number
    tall?: boolean
    label?: boolean
    narrow?: boolean
    class?: string
  } = $props()
  const pct = (n: number) => (maxHp > 0 ? Math.min(100, (100 * Math.max(0, n)) / maxHp) : 0)
  const text = $derived(hpLabel(hp, maxHp, { gain, narrow }))
</script>

<div
  class="relative overflow-hidden rounded-[3px] bg-dg-bg {tall ? 'h-5' : 'h-4'} {className}"
  role="meter"
  aria-label="HP"
  aria-valuemin={0}
  aria-valuemax={maxHp}
  aria-valuenow={hp}
  aria-valuetext="{hp} of {maxHp}"
>
  {#if hp > 0 && gain > 0}
    <div
      class="absolute inset-y-0 left-0 rounded-[3px] bg-[repeating-linear-gradient(135deg,var(--color-dg-heal)_0_4px,#2f7a45_4px_8px)]"
      style:width="{pct(hp + gain)}%"
    ></div>
  {/if}
  {#if hp > 0}
    <div
      class="absolute inset-y-0 left-0 rounded-[3px] transition-[width] duration-300 motion-reduce:transition-none"
      style:width="{pct(hp)}%"
      style:background={colour}
    ></div>
  {/if}
  {#if label}
    <span
      class="hp-text absolute inset-0 flex items-center justify-center font-display font-bold tabular-nums leading-none whitespace-nowrap text-white {tall
        ? 'text-sm'
        : 'text-xs'}"
      data-testid="hp-text">{text}</span
    >
  {/if}
</div>

<style>
  /* Safari draws the stroke over the glyph without paint-order: stroke first, fill on top */
  .hp-text {
    paint-order: stroke fill;
    -webkit-text-stroke: 3px #0e0a14;
  }
</style>
