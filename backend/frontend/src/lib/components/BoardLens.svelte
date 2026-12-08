<!--
  The correction lens: a round magnifier over the dartboard (see boardAim.ts). It draws the board's own
  picture (`<use>` of the board SVG's content, so every dart, target and photo shows), magnified around
  the spot, with a crosshair on it, the segment under it outlined and named in the rim.
-->
<script lang="ts">
  import { scale } from 'svelte/transition'
  import { lensCentre, lensViewBox, type LensPlace, type Pt } from '$lib/boardAim'

  let {
    content,
    spot,
    view,
    size,
    pxPerUnit,
    zoom,
    place,
    label,
    off = false,
    highlight = null,
    boardZoom = 1,
    frame = null,
  }: {
    /** The id of the board SVG's drawing, shown magnified. */
    content: string
    /** The spot on screen (viewport pixels). */
    spot: Pt
    /** The same spot in the board SVG's units (y down). */
    view: Pt
    /** The lens's diameter in pixels. */
    size: number
    /** How many pixels the board draws one of its units at. */
    pxPerUnit: number
    zoom: number
    /** Right over the spot, or clear of a finger: above it or beside it. */
    place: LensPlace
    /** What a dart there would be: "T20", "Miss", or "Cancel" off the board; null: no name in the rim. */
    label: string | null
    /** Off the board: lifting there places nothing. */
    off?: boolean
    /** The segment under the spot, outlined: a wedge's path or a bull's radius, in board SVG units. */
    highlight?: { wedge: string } | { bull: number } | null
    /** The board's own magnification (DartBoard's `zoom`), which its drawing and so the outline are scaled by. */
    boardZoom?: number
    /** Inside this box (its own pixels, `spot` too) instead of the screen: the Settings preview. */
    frame?: { width: number; height: number } | null
  } = $props()

  const noMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let viewport = $state({
    width: typeof window === 'undefined' ? 0 : window.innerWidth,
    height: typeof window === 'undefined' ? 0 : window.innerHeight,
  })
  const at = $derived(lensCentre(spot, size, place, frame ?? viewport))
  const box = $derived(lensViewBox(view, size, pxPerUnit, zoom))
  const tone = $derived(off ? 'var(--color-live-text)' : 'var(--color-accent)')
</script>

<svelte:window bind:innerWidth={viewport.width} bind:innerHeight={viewport.height} />

<div
  data-board-lens
  data-flipped={at.flipped || undefined}
  aria-hidden="true"
  in:scale={{ duration: noMotion ? 0 : 120, start: 0.85, opacity: 0 }}
  class="{frame
    ? 'absolute'
    : 'fixed'} z-70 pointer-events-none rounded-full bg-bg-deep border-2 border-line-popover shadow-popover overflow-hidden"
  style="left: {at.x - size / 2}px; top: {at.y - size / 2}px; width: {size}px; height: {size}px"
>
  <svg viewBox="{box.x} {box.y} {box.w} {box.w}" class="block size-full">
    <use href="#{content}" />
    {#if highlight}
      <g transform="scale({boardZoom})">
        {#if 'wedge' in highlight}
          <path d={highlight.wedge} fill="none" stroke={tone} stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        {:else}
          <circle cx="0" cy="0" r={highlight.bull} fill="none" stroke={tone} stroke-width="2" vector-effect="non-scaling-stroke" />
        {/if}
      </g>
    {/if}
  </svg>
  <!-- Crosshair, two-tone so it reads on every board colour -->
  <svg viewBox="-50 -50 100 100" class="absolute inset-0 size-full">
    {#each [{ c: 'rgba(8,9,7,0.8)', w: 3.2 }, { c: tone, w: 1.4 }] as s (s.w)}
      <circle r="6" fill="none" stroke={s.c} stroke-width={s.w} />
      <path d="M-15 0h7M8 0h7M0 -15v7M0 8v7" stroke={s.c} stroke-width={s.w} stroke-linecap="round" />
    {/each}
  </svg>
  <!-- Glass: a soft highlight up top and the rim's inner shadow -->
  <div
    class="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_32%_22%,rgba(255,255,255,0.14),transparent_42%)] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06),inset_0_-10px_24px_rgba(0,0,0,0.45)]"
  ></div>
  {#if label}<span
      class="absolute bottom-[9%] left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-bg/85 border font-display font-bold text-lead leading-tight whitespace-nowrap"
      style="color: {tone}; border-color: {tone}">{label}</span
    >{/if}
</div>
