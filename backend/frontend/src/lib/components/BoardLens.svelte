<!--
  The correction lens: a round magnifier over the dartboard (see boardAim.ts). It draws the board's own
  picture (`<use>` of the board SVG's content, so every dart, target and photo shows), magnified around
  the spot (DartBoard outlines the segment under it, under the darts) and names it in the rim. No crosshair:
  the selected dart itself sits on the spot (DartBoard draws it there), with its one ring; with no dart of
  its own there (a new dart, the bull off, minigolf) a thin crosshair marks the spot instead.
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
    frame = null,
    crosshair = false,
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
    /** Inside this box (its own pixels, `spot` too) instead of the screen: the Settings preview. */
    frame?: { width: number; height: number } | null
    /** Mark the spot with a crosshair: no dart of its own sits on it. */
    crosshair?: boolean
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
    <use href="#{content}" style="--board-lens-hidden: hidden" />
  </svg>
  {#if crosshair}
    <!-- Thin lime lines with a gap at the spot, a soft dark shadow so they read on every colour; no ring -->
    <svg data-lens-crosshair viewBox="-50 -50 100 100" class="absolute inset-0 size-full filter-[drop-shadow(0_0_1px_rgb(0_0_0/0.9))]">
      <path d="M-15 0h11M4 0h11M0 -15v11M0 4v11" stroke={tone} stroke-width="1.4" stroke-linecap="round" />
    </svg>
  {/if}
  <!-- Glass: a soft highlight up top and the rim's inner shadow -->
  <div
    class="absolute inset-0 rounded-full bg-[radial-gradient(circle_at_32%_22%,rgba(255,255,255,0.14),transparent_42%)] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06),inset_0_-10px_24px_rgba(0,0,0,0.45)]"
  ></div>
  {#if label}<span
      class="absolute bottom-[9%] left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-bg/85 border font-display font-bold text-lead leading-tight whitespace-nowrap"
      style="color: {tone}; border-color: {tone}">{label}</span
    >{/if}
</div>
