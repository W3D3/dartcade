<script lang="ts">
  import { THEME } from '$lib/theme'
  import {
    LENS_HOLD_MS,
    bedCentre,
    clampToView,
    lensSize,
    nudge,
    snapToBed,
    spotLabel,
    zoomBy,
    type LensPlace,
    type Pt,
  } from '$lib/boardAim'
  import { lensPrefs } from '$lib/lensPrefs.svelte'
  import BoardLens from '$lib/components/BoardLens.svelte'
  import { untrack, type Snippet } from 'svelte'
  import { markerPositions, parseLabel } from '$lib/dartUtils.js'
  import { R, SEGS, HALF, sectorPath, segAngle, segmentAt } from '$shared/board.js'
  import type { Segment } from '$lib/api/game-ws'

  let {
    darts = [],
    target = null,
    nextTarget = null,
    dim = false,
    inPlay = null,
    playerMarkers = [],
    checkoutTargets = [],
    onBoardClick,
    onBoardHover,
    selectedDart = null,
    onDartMove,
    onDartSelect,
    zoom = 1,
    underlay,
    overlay,
    cameraSrc = null,
    previewLens = null,
  }: {
    darts?: Array<{
      segment: Segment
      score: number
      coords?: { x: number; y: number }
    }>
    /** ATC target of the thrower: lime wedge (1–20) or bull ring (25, 50). */
    target?: number | null
    /** ATC target of the next player: white dashed outline. */
    nextTarget?: number | null
    /** Dim the board so the target stands out (ATC). */
    dim?: boolean
    /** Cricket: the numbers the thrower can score on (tinted lime) and still needs (lit); every
     *  other number, closed or not in play, is dimmed. 25 is the bull. */
    inPlay?: { score: number[]; open: number[] } | null
    playerMarkers?: Array<{ initial: string; segment: number; isActive: boolean }>
    checkoutTargets?: string[]
    /** Click anywhere on the board: the exact spot (r = 1 at the outer double wire, y up)
     *  and the segment under it. `outside`: the tap was past the round board, so the coords are
     *  clamped to its edge. */
    onBoardClick?: (hit: { segment: Segment; coords: { x: number; y: number }; outside: boolean }) => void
    /** The pointer over the board, in the same units as onBoardClick; null when it leaves. */
    onBoardHover?: (coords: { x: number; y: number } | null) => void
    /** Index into `darts` of the dart picked for correction; it is highlighted. */
    selectedDart?: number | null
    /** A dart was dragged to a new spot (any dart can be dragged while this is set). */
    onDartMove?: (index: number, hit: { segment: Segment; coords: { x: number; y: number } }) => void
    /** A marker was tapped (not dragged) while a dart is selected: the selected one lets go, another becomes the selected one. */
    onDartSelect?: (index: number) => void
    /** Magnification around the bull (1 = whole board); changes animate. */
    zoom?: number
    /** Extra marks drawn in board units (r = 1 at the outer double wire), zoomed with the board.
     *  Receives the zoom factor so marks can keep a constant on-screen size. */
    overlay?: Snippet<[number]>
    /** Like `overlay`, but under the darts, which always stay on top of it. */
    underlay?: Snippet<[number]>
    /** A camera still of the real board, straightened by the Board Manager: square, the bull at
     *  the centre, r = 1 at a third of its width, 20 at the top. Drawn under the marks in place
     *  of the segment fills; null for the drawn board. */
    cameraSrc?: string | null
    /** A still lens over this board point, inside the board's own frame (Settings' preview of the lens),
     *  for the board drawn `width` pixels wide. */
    previewLens?: { at: Pt; width: number } | null
  } = $props()

  // The still before the current one always stays underneath it: an SVG image paints nothing
  // until it has loaded, so the old picture shows through meanwhile (no empty flash after each
  // dart) and is then covered by the new, opaque one
  let prevSrc = $state<string | null>(null)
  let lastSrc: string | null = untrack(() => cameraSrc)
  $effect.pre(() => {
    if (cameraSrc === lastSrc) return
    prevSrc = cameraSrc === null ? null : lastSrc
    lastSrc = cameraSrc
  })
  const stills = $derived(
    cameraSrc === null ? [] : [prevSrc, cameraSrc].filter((s, i, all): s is string => s !== null && all.indexOf(s) === i),
  )
  // A still that didn't load (e.g. forgotten after its board reconnected): the drawn board shows
  let failedSrc = $state<string | null>(null)
  const photo = $derived(cameraSrc !== null && cameraSrc !== failedSrc)
  // On the photo the wires are only a hint, so they don't hide the real board
  const wireOpacity = $derived(photo ? 0.35 : 1)

  /** The wedge (or bull ring) a suggested checkout target highlights, in board units. */
  function checkoutHighlight(label: string): { wedge: string } | { bull: number } | null {
    if (label === 'Miss') return null
    if (label === 'Bull') return { bull: R.bull50 }
    if (label === '25') return { bull: R.bull25 }
    const { mult, num } = parseLabel(label)
    const si = SEGS.indexOf(num)
    if (si < 0) return null
    const a = segAngle(si)
    const [r1, r2] = mult === 3 ? [R.si, R.tr] : mult === 2 ? [R.so, R.db] : [R.tr, R.so]
    return { wedge: sectorPath(r1, r2, a + HALF, a - HALF) }
  }

  function ringColor(i: number, ring: string) {
    const ev = i % 2 === 0
    if (ring === 'tr' || ring === 'db') return ev ? THEME.boardRed : THEME.boardGreen
    return ev ? '#1a1a17' : THEME.boardCream
  }

  const sectors = SEGS.map((num, i) => {
    const c = segAngle(i),
      a1 = c + HALF,
      a2 = c - HALF
    return {
      num,
      i,
      a1,
      a2,
      paths: [
        { ring: 'si', d: sectorPath(R.bull25, R.si, a1, a2) },
        { ring: 'tr', d: sectorPath(R.si, R.tr, a1, a2) },
        { ring: 'so', d: sectorPath(R.tr, R.so, a1, a2) },
        { ring: 'db', d: sectorPath(R.so, R.db, a1, a2) },
      ],
      tx: Math.cos(c) * 1.06,
      ty: -Math.sin(c) * 1.06,
      wa: c + HALF,
    }
  })

  /** Keep a dot inside the visible, round board area (the view is clipped to it), so a dart
   *  dropped or recorded past the edge stays on screen and can be grabbed again. Board units, y up. */
  const inView = (p: Pt): Pt => clampToView(p, zoom).at

  // A dart without a spot sits in the middle of its bed; a miss just past the double wire at the number it
  // landed closest to, not at a fixed spot (the ✕ fallback is for a dart with no number at all)
  const dartPos = (dart: (typeof darts)[0]): Pt | null => (dart.coords ? inView(dart.coords) : bedCentre(dart.segment))

  let svgEl: SVGSVGElement

  /** Pointer position in board units: zoom undone, y up like camera coords. */
  function rawBoard(e: MouseEvent): { x: number; y: number } | null {
    const ctm = svgEl.getScreenCTM()
    if (!ctm) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return { x: p.x / zoom, y: -p.y / zoom }
  }
  const toBoard = (e: MouseEvent) => {
    const raw = rawBoard(e)
    return raw && inView(raw)
  }

  function boardClick(e: MouseEvent) {
    // The click that ends a drag or a long-press aim is not a new dart
    if (!onBoardClick || justDragged) {
      justDragged = false
      return
    }
    const raw = rawBoard(e)
    if (!raw) return
    const { at, outside } = clampToView(raw, zoom)
    onBoardClick({ segment: segmentAt(at.x, at.y), coords: at, outside })
  }

  // Dragging the selected dart: preview where it goes, report the drop
  let drag = $state<{ index: number; from: { x: number; y: number }; at: { x: number; y: number } } | null>(null)
  let justDragged = false
  const canDrag = (_i: number) => !!onDartMove

  function dragStart(e: PointerEvent, i: number) {
    if (!canDrag(i)) return
    const c = toBoard(e)
    if (!c) return
    e.preventDefault()
    if (e.currentTarget instanceof Element) e.currentTarget.setPointerCapture(e.pointerId)
    drag = { index: i, from: c, at: c }
  }
  function dragMove(e: PointerEvent) {
    if (!drag) return
    const c = toBoard(e)
    if (c) drag = { ...drag, at: snap(c) }
  }
  function dragEnd(e: PointerEvent) {
    if (!drag) return
    const { index, from } = drag
    const c = toBoard(e) ?? drag.at
    drag = null
    const tapped = Math.hypot(c.x - from.x, c.y - from.y) < 0.01
    // Nothing selected: a tap on a marker is an ordinary board tap (it may place a dart on the same
    // spot, as in a bull-bull-bull). While a dart is selected, a tap on a marker picks that dart (or,
    // on the selected one, lets go of it).
    if (tapped && selectedDart === null) return
    swallowClick()
    if (tapped) onDartSelect?.(index)
    else {
      const to = snap(c)
      onDartMove?.(index, { segment: segmentAt(to.x, to.y), coords: to })
    }
  }
  // The click that ends a drag or a held press is not another dart
  function swallowClick() {
    justDragged = true
    setTimeout(() => {
      justDragged = false
    })
  }

  // The correction lens (BoardLens, boardAim.ts): a round magnifier of the spot under the pointer. It opens
  // for a held press, a dragged dart, the mouse over the board while a dart is selected, and the arrow keys
  // moving the selected dart (Enter puts it there). A quick tap still places a dart as before. How it looks
  // and where it floats on touch are this device's settings (lensPrefs).
  /** `at` in board units, `spot` on screen, `px` the board's width when it opened. */
  type Lens = { at: Pt; spot: Pt; px: number; zoom: number; place: LensPlace; via: 'press' | 'drag' | 'hover' | 'keys' }
  let lens = $state<Lens | null>(null)
  /** A dart moved under the lens lands in the middle of its bed, with the setting on. */
  const snap = (p: Pt): Pt => (lensPrefs.snap ? snapToBed(p) : p)
  let hold: { timer: ReturnType<typeof setTimeout>; x: number; y: number } | null = null

  /** The pointer in board units, unclamped (the lens can look a little past the board, to cancel). */
  const lensAt = (e: PointerEvent): Pt | null => {
    const raw = rawBoard(e)
    return raw && { x: Math.max(-1.4, Math.min(1.4, raw.x)), y: Math.max(-1.4, Math.min(1.4, raw.y)) }
  }
  function openLens(e: PointerEvent, via: Lens['via']) {
    const touch = e.pointerType === 'touch'
    const at = lensAt(e)
    if (!at || (touch && lensPrefs.touch === 'off')) return
    const place = !touch ? 'over' : lensPrefs.touch === 'side' ? 'side' : 'above'
    lens = { at, spot: { x: e.clientX, y: e.clientY }, px: svgEl.getBoundingClientRect().width, zoom: lensPrefs.zoom, place, via }
  }
  /** Where a board point is on screen (for the keys, which have no pointer). */
  function screenOf(p: Pt): Pt {
    const r = svgEl.getBoundingClientRect()
    const unit = r.width / 2.3
    return { x: r.left + (p.x * zoom + 1.15) * unit, y: r.top + (-p.y * zoom + 1.15) * unit }
  }
  // Off the board's round background: lifting there (or clicking, with a dart selected) places nothing
  const lensOff = $derived(lens !== null && lens.via !== 'drag' && clampToView(lens.at, zoom).outside)
  const lensLabel = $derived(lens ? (lensOff ? 'Cancel' : spotLabel(inView(lens.at))) : '')
  // A dart is selected on a board that takes taps: the mouse shows the lens just by being over it
  const correcting = $derived(selectedDart !== null && !!onBoardClick)
  $effect(() => {
    if (!correcting && (lens?.via === 'hover' || lens?.via === 'keys')) lens = null
  })
  // The lens on screen: the live one, else the settings' preview (where a finger on touch would show it)
  const shown = $derived.by(() => {
    if (lens) return { ...lens, off: lensOff, frame: null }
    if (!previewLens || lensPrefs.touch === 'off') return null
    const { at, width } = previewLens
    const unit = width / 2.3
    const spot = { x: (at.x * zoom + 1.15) * unit, y: (-at.y * zoom + 1.15) * unit }
    const place: LensPlace = lensPrefs.touch === 'side' ? 'side' : 'above'
    return { at, spot, px: width, zoom: lensPrefs.zoom, place, off: false, frame: { width, height: width } }
  })
  const aimed = $derived(shown && !shown.off ? checkoutHighlight(spotLabel(inView(shown.at))) : null)
  // The selected dart follows the lens's spot (a drag moves its own), so the dart shows where it would land; it
  // takes no pointer then, so the click that puts it there reaches the board instead of letting it go
  const lensDartAt = $derived(lens && lens.via !== 'drag' && !lensOff ? snap(inView(lens.at)) : null)
  // Drawn on the board but not in the lens (BoardLens sets the property on its copy): the dart's name, which the
  // lens's rim already says, and the last dart's extra rings
  const LENS_HIDDEN = 'visibility: var(--board-lens-hidden, visible)'
  // A tick under the finger each time the lens's spot crosses into another segment, where the device can
  let lastLabel = ''
  $effect(() => {
    const label = lensLabel
    if (label && label !== lastLabel && untrack(() => lens?.place !== 'over') && lensPrefs.haptic && 'vibrate' in navigator)
      navigator.vibrate(8)
    lastLabel = label
  })

  function cancelHold() {
    if (hold) clearTimeout(hold.timer)
    hold = null
  }
  function pressStart(e: PointerEvent) {
    if (!onBoardClick && !drag) return
    cancelHold()
    // A press on a thrown dart (dragStart ran first) shows the lens at once: the dart moves under it
    if (drag) return openLens(e, 'drag')
    hold = { x: e.clientX, y: e.clientY, timer: setTimeout(() => ((hold = null), openLens(e, 'press')), LENS_HOLD_MS) }
  }
  function pressMove(e: PointerEvent) {
    if (onBoardHover && e.pointerType === 'mouse') onBoardHover(toBoard(e))
    if (lens && lens.via !== 'keys') {
      const at = lensAt(e)
      if (at) lens = { ...lens, at, spot: { x: e.clientX, y: e.clientY } }
      return
    }
    if (hold) {
      // Moving before the hold is up is a drag or a scroll, not a long press
      if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) cancelHold()
      return
    }
    if (e.pointerType === 'mouse' && correcting) openLens(e, 'hover')
  }
  function pressEnd() {
    cancelHold()
    // A drag reports its own drop (dragEnd); a hover or keys lens stays until the pointer or selection goes
    if (lens?.via === 'drag') lens = null
    if (lens?.via !== 'press') return
    const at = snap(inView(lens.at))
    const off = lensOff
    lens = null
    swallowClick()
    if (!off) onBoardClick?.({ segment: segmentAt(at.x, at.y), coords: at, outside: false })
  }
  function pressCancel() {
    cancelHold()
    lens = null
  }
  function pointerLeave() {
    onBoardHover?.(null)
    if (lens?.via === 'hover') lens = null
  }

  // The wheel zooms the open lens (from the setting's magnification); passive listeners can't stop the page scrolling, so it's added by hand
  $effect(() => {
    const wheel = (e: WheelEvent) => {
      if (!lens) return
      e.preventDefault()
      lens = { ...lens, zoom: zoomBy(lens.zoom, e.deltaY) }
    }
    svgEl.addEventListener('wheel', wheel, { passive: false })
    return () => svgEl.removeEventListener('wheel', wheel)
  })

  // The arrow keys move the selected dart's spot under the lens, Enter puts the dart there (Escape deselects, in the parent)
  function keyMove(e: KeyboardEvent) {
    if (selectedDart === null || !onDartMove || e.defaultPrevented) return
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    if (e.key === 'Enter' && lens?.via === 'keys') {
      e.preventDefault()
      const at = snap(inView(lens.at))
      const index = selectedDart
      lens = null
      onDartMove(index, { segment: segmentAt(at.x, at.y), coords: at })
      onDartSelect?.(index)
      return
    }
    const from = lens?.via === 'keys' ? lens.at : dartPos(darts[selectedDart])
    const at = from && nudge(from, e.key)
    if (!at) return
    e.preventDefault()
    lens = {
      at,
      spot: screenOf(at),
      px: svgEl.getBoundingClientRect().width,
      zoom: lens?.zoom ?? lensPrefs.zoom,
      place: 'over',
      via: 'keys',
    }
  }

  // A dart's label sits right of its dot; near the board's right edge it flips left
  const LABEL_ROOM = 0.3

  // Markers on the same segment are spread so none hides another
  const otherMarkerPos = $derived(markerPositions(playerMarkers.filter(m => !m.isActive).map(m => m.segment)))

  const DOT_COLORS = ['var(--color-accent)', 'var(--color-accent)', 'var(--color-accent)']
  const DOT_STROKE = 'var(--color-bg)'
  // The drawing is clipped to the board's round background; the lens shows it again by its id
  const uid = $props.id()
  const clipId = `board-clip-${uid}`
  const contentId = `board-content-${uid}`
  // The picture is clipped to the board in board units, so its square edge never shows, zoomed or not
  const photoClipId = `photo-clip-${uid}`

  const precise = $derived(!!onBoardClick)
  // Light up the segment under the cursor
  const hoverable = $derived(precise)

  // Suggested checkout target: a pulsing wedge outline (SMIL, not CSS — a <style> tag here
  // breaks SSR under the current Vite/Tailwind setup). Static (no pulse) if reduced motion.
  const noMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
</script>

{#snippet checkoutGlowAnim()}
  <animate attributeName="stroke-opacity" values="0.12;0.75;0.12" dur="1.2s" repeatCount="indefinite" />
  <animate attributeName="stroke-width" values="0.012;0.034;0.012" dur="1.2s" repeatCount="indefinite" />
{/snippet}
{#snippet checkoutLineAnim()}
  <animate attributeName="stroke" values="{THEME.accent};{THEME.accentHover};{THEME.accent}" dur="1.2s" repeatCount="indefinite" />
{/snippet}

<svelte:window onkeydown={keyMove} />

<div class="relative w-full">
  <!-- Pointer-only: tapping where the dart landed; the keypad is the keyboard way to enter darts -->
  <svg
    bind:this={svgEl}
    role={precise || onDartMove ? 'application' : 'img'}
    aria-label="Dartboard"
    viewBox="-1.15 -1.15 2.3 2.3"
    class="w-full select-none {hoverable ? 'cursor-crosshair' : ''}"
    xmlns="http://www.w3.org/2000/svg"
    onclick={precise ? boardClick : undefined}
    style={precise || onDartMove ? 'touch-action:none;-webkit-touch-callout:none' : undefined}
    onpointerdown={precise || onDartMove ? pressStart : undefined}
    onpointermove={pressMove}
    onpointerup={pressEnd}
    onpointercancel={pressCancel}
    onpointerleave={pointerLeave}
    oncontextmenu={e => {
      if (precise) e.preventDefault()
    }}
  >
    <defs>
      <clipPath id={clipId}><circle cx="0" cy="0" r="1.12" /></clipPath>
      <clipPath id={photoClipId}><circle cx="0" cy="0" r="1.12" /></clipPath>
    </defs>
    <circle cx="0" cy="0" r="1.12" fill="var(--color-bg-deep)" />

    <g id={contentId} clip-path="url(#{clipId})">
      <g style="transform: {zoom === 1 ? 'none' : `scale(${zoom})`}; transition: transform 700ms cubic-bezier(0.2, 0.8, 0.2, 1)">
        <!-- Camera still: the image's edge is at r = 1.5 -->
        {#if stills.length}
          <g clip-path="url(#{photoClipId})">
            {#each stills as src (src)}
              <image
                href={src}
                x="-1.5"
                y="-1.5"
                width="3"
                height="3"
                preserveAspectRatio="none"
                aria-hidden="true"
                style="pointer-events:none"
                onerror={() => {
                  if (src === cameraSrc) failedSrc = src
                }}
              />
            {/each}
          </g>
        {/if}

        <!-- Sector fills and wire dividers (on a camera still: wires only) -->
        {#each sectors as { num, i, paths, wa } (num)}
          {#each paths as { ring, d } (ring)}
            <path
              {d}
              fill={photo ? 'transparent' : ringColor(i, ring)}
              stroke="#8d8e84"
              stroke-width="1"
              stroke-opacity={wireOpacity}
              vector-effect="non-scaling-stroke"
              class={hoverable && !photo ? '[@media(hover:hover)]:hover:brightness-125' : ''}
            />
          {/each}
          <line
            x1={R.bull25 * Math.cos(wa)}
            y1={-R.bull25 * Math.sin(wa)}
            x2={R.db * Math.cos(wa)}
            y2={-R.db * Math.sin(wa)}
            stroke="#8d8e84"
            stroke-width="1.2"
            stroke-opacity={wireOpacity}
            vector-effect="non-scaling-stroke"
          />
        {/each}

        <!-- Ring wire circles -->
        {#each [R.bull25, R.si, R.tr, R.so, R.db] as r (r)}
          <circle
            cx="0"
            cy="0"
            {r}
            fill="none"
            stroke="#8d8e84"
            stroke-width="1.2"
            stroke-opacity={wireOpacity}
            vector-effect="non-scaling-stroke"
          />
        {/each}

        <!-- Bull fills -->
        <circle
          cx="0"
          cy="0"
          r={R.bull25}
          fill={photo ? 'transparent' : THEME.boardGreen}
          stroke="#8d8e84"
          stroke-width="1.2"
          stroke-opacity={wireOpacity}
          vector-effect="non-scaling-stroke"
          class={hoverable && !photo ? '[@media(hover:hover)]:hover:brightness-125' : ''}
        />
        <circle
          cx="0"
          cy="0"
          r={R.bull50}
          fill={photo ? 'transparent' : THEME.boardRed}
          stroke="#8d8e84"
          stroke-width="1.2"
          stroke-opacity={wireOpacity}
          vector-effect="non-scaling-stroke"
          class={hoverable && !photo ? '[@media(hover:hover)]:hover:brightness-125' : ''}
        />

        {#if dim}
          <circle cx="0" cy="0" r="1.12" fill="var(--color-bg-deep)" fill-opacity="0.45" style="pointer-events:none" />
        {/if}

        {#if inPlay}
          {@const lit = (n: number) => inPlay.score.includes(n) || inPlay.open.includes(n)}
          <g fill="var(--color-bg-deep)" fill-opacity="0.66" style="pointer-events:none">
            {#each sectors as { num, a1, a2 } (num)}
              {#if !lit(num)}<path data-board="dim" d={sectorPath(R.bull25, R.db, a1, a2)} />{/if}
            {/each}
            {#if !lit(25)}<circle data-board="dim" cx="0" cy="0" r={R.bull25} />{/if}
          </g>
          <g
            fill="var(--color-accent)"
            fill-opacity="0.42"
            stroke="var(--color-accent)"
            stroke-width="0.018"
            stroke-linejoin="round"
            style="pointer-events:none"
          >
            {#each sectors as { num, a1, a2 } (num)}
              {#if inPlay.score.includes(num)}<path data-board="score" d={sectorPath(R.bull25, R.db, a1, a2)} />{/if}
            {/each}
            {#if inPlay.score.includes(25)}<circle data-board="score" cx="0" cy="0" r={R.bull25} />{/if}
          </g>
        {/if}

        <!-- ATC targets: thrower's in lime, next player's dashed white -->
        {#each [{ seg: target, next: false }, { seg: nextTarget, next: true }] as t (t.next)}
          {#if t.seg}
            {@const sector = sectors.find(s => s.num === t.seg)}
            {@const style = t.next
              ? {
                  fill: 'none',
                  'fill-opacity': '0',
                  stroke: 'var(--color-text)',
                  'stroke-width': '0.012',
                  'stroke-dasharray': '0.035 0.024',
                }
              : {
                  fill: 'var(--color-accent)',
                  'fill-opacity': '0.38',
                  stroke: 'var(--color-accent)',
                  'stroke-width': '0.018',
                  'stroke-dasharray': 'none',
                }}
            {#if sector}
              <path d={sectorPath(R.bull25, R.db, sector.a1, sector.a2)} {...style} stroke-linejoin="round" style="pointer-events:none" />
            {:else if t.seg === 25 || t.seg === 50}
              <circle cx="0" cy="0" r={t.seg === 25 ? R.bull25 : R.bull50} {...style} style="pointer-events:none" />
            {/if}
          {/if}
        {/each}

        <!-- Number labels — pointer-events:none so clicks go through to paths -->
        {#each sectors as { num, tx, ty } (num)}
          <text
            x={tx}
            y={ty}
            text-anchor="middle"
            dy="0.35em"
            fill={num === target ? 'var(--color-accent)' : dim ? 'var(--color-text-dim)' : 'var(--color-text)'}
            font-size={num === target ? '0.123' : '0.09'}
            font-family="Barlow Condensed, sans-serif"
            font-weight={num === target ? '700' : '600'}
            style="pointer-events:none"
          >
            {num}
          </text>
        {/each}

        <!-- Other-player markers: white circle with initial -->
        {#each playerMarkers.filter(m => !m.isActive) as marker, k (k)}
          {@const pos = otherMarkerPos[k]}
          {#if pos}
            <circle
              cx={pos.x}
              cy={pos.y}
              r="0.085"
              fill="white"
              stroke="var(--color-bg-deep)"
              stroke-width="0.01"
              style="pointer-events:none"
            />
            <text
              x={pos.x}
              y={pos.y}
              text-anchor="middle"
              dy="0.35em"
              fill="var(--color-bg-deep)"
              font-size="0.072"
              font-family="Barlow Condensed, sans-serif"
              font-weight="bold"
              style="pointer-events:none"
            >
              {marker.initial}
            </text>
          {/if}
        {/each}

        <!-- Next suggested checkout target: the exact ring wedge, glowing (x01). Only the very
           next dart — later darts in the chain show in the dart slots below, not on the board.
           Drawn under the thrown darts so a dart marker always stays on top. -->
        {#if checkoutTargets[0]}
          {@const hl = checkoutHighlight(checkoutTargets[0])}
          {#if hl}
            {#if 'wedge' in hl}
              <path
                d={hl.wedge}
                fill="none"
                stroke="var(--color-accent)"
                stroke-opacity={noMotion ? '0.4' : '0.12'}
                stroke-width={noMotion ? '0.02' : '0.012'}
                stroke-linejoin="round"
                style="pointer-events:none"
              >
                {#if !noMotion}{@render checkoutGlowAnim()}{/if}
              </path>
              <path
                d={hl.wedge}
                fill="none"
                stroke="var(--color-accent)"
                stroke-width="0.02"
                stroke-linejoin="round"
                style="pointer-events:none"
              >
                {#if !noMotion}{@render checkoutLineAnim()}{/if}
              </path>
            {:else}
              <circle
                cx="0"
                cy="0"
                r={hl.bull}
                fill="none"
                stroke="var(--color-accent)"
                stroke-opacity={noMotion ? '0.4' : '0.12'}
                stroke-width={noMotion ? '0.02' : '0.012'}
                style="pointer-events:none"
              >
                {#if !noMotion}{@render checkoutGlowAnim()}{/if}
              </circle>
              <circle cx="0" cy="0" r={hl.bull} fill="none" stroke="var(--color-accent)" stroke-width="0.02" style="pointer-events:none">
                {#if !noMotion}{@render checkoutLineAnim()}{/if}
              </circle>
            {/if}
          {/if}
        {/if}

        <!-- The segment under the lens's spot, outlined on the board and so in the lens: under the darts and
             their labels, which stay on top of it -->
        {#if aimed}
          <g
            data-lens-segment
            fill="none"
            stroke="var(--color-accent)"
            stroke-width="2"
            stroke-linejoin="round"
            style="pointer-events:none"
          >
            {#if 'wedge' in aimed}<path d={aimed.wedge} vector-effect="non-scaling-stroke" />{:else}<circle
                cx="0"
                cy="0"
                r={aimed.bull}
                vector-effect="non-scaling-stroke"
              />{/if}
          </g>
        {/if}

        <g style="pointer-events:none">{@render underlay?.(zoom)}</g>

        <!-- Darts -->
        {#each darts as dart, i (i)}
          {@const moving = drag?.index === i ? drag.at : selectedDart === i ? lensDartAt : null}
          {@const pos = moving ?? dartPos(dart)}
          {@const selected = selectedDart === i}
          {#if pos}
            <!-- The segment label only shows while the dart is hovered, selected or dragged -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <g
              class="group {canDrag(i) ? (drag ? 'cursor-grabbing' : 'cursor-grab') : ''}"
              style="touch-action:none;{moving && drag?.index !== i ? 'pointer-events:none' : ''}"
              onpointerdown={e => dragStart(e, i)}
              onpointermove={dragMove}
              onpointerup={dragEnd}
              onpointercancel={() => (drag = null)}
            >
              {#if selected}
                <circle
                  data-dart-selected
                  cx={pos.x}
                  cy={-pos.y}
                  r="0.085"
                  fill="var(--color-accent)"
                  fill-opacity="0.25"
                  stroke="var(--color-accent)"
                  stroke-width="0.016"
                />
              {/if}
              {#if i === darts.length - 1}
                <!-- The most recent dart is a bit bigger, with a lime ring and a black one outside (not in the lens: one ring there) -->
                <g style={LENS_HIDDEN}>
                  <circle data-last-dart cx={pos.x} cy={-pos.y} r="0.0385" fill="none" stroke="#000000" stroke-width="0.006" />
                  <circle cx={pos.x} cy={-pos.y} r="0.032" fill="none" stroke="var(--color-accent)" stroke-width="0.006" />
                </g>
              {/if}
              <circle
                cx={pos.x}
                cy={-pos.y}
                r={selected ? 0.04 : i === darts.length - 1 ? 0.027 : 0.022}
                fill={DOT_COLORS[i % DOT_COLORS.length]}
                stroke={DOT_STROKE}
                stroke-width="0.006"
              />
              <text
                x={pos.x + (pos.x + LABEL_ROOM > 1.15 ? -0.06 : 0.06)}
                y={-pos.y}
                text-anchor={pos.x + LABEL_ROOM > 1.15 ? 'end' : 'start'}
                dy="0.35em"
                fill="#ffffff"
                stroke="#000000"
                stroke-width="0.016"
                stroke-linejoin="round"
                paint-order="stroke"
                font-size="0.065"
                font-family="system-ui,sans-serif"
                font-weight="bold"
                class="{selected ? '' : 'opacity-0'} group-hover:opacity-100 transition-opacity"
                style="pointer-events:none;{LENS_HIDDEN}"
              >
                {moving ? segmentAt(moving.x, moving.y).name : dart.segment.name}
              </text>
            </g>
          {:else}
            <text
              x={-0.15 + i * 0.14}
              y="1.05"
              text-anchor="middle"
              dy="0.35em"
              fill="var(--color-accent)"
              font-size="0.1"
              font-family="Barlow Condensed, sans-serif"
              style="pointer-events:none">✕</text
            >
          {/if}
        {/each}

        <!-- Overlay marks are informational: clicks go through to the segments -->
        <g style="pointer-events:none">{@render overlay?.(zoom)}</g>
      </g>
    </g>
  </svg>

  {#if selectedDart !== null && onBoardClick && !lens}
    <p
      role="status"
      class="absolute top-1 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-[13px] font-semibold whitespace-nowrap pointer-events-none bg-bg/85 text-accent border border-accent"
    >
      Tap the board to move this dart
    </p>
  {/if}

  {#if shown}
    {@const at = inView(shown.at)}
    {@const label = shown.off ? 'Cancel' : spotLabel(at)}
    <BoardLens
      content={contentId}
      spot={shown.spot}
      view={{ x: shown.at.x * zoom, y: -shown.at.y * zoom }}
      size={lensSize(shown.px, lensPrefs.size)}
      pxPerUnit={shown.px / 2.3}
      zoom={shown.zoom}
      place={shown.place}
      label={lensPrefs.label || shown.off ? label : null}
      off={shown.off}
      frame={shown.frame}
      crosshair={lens?.via === 'press' && selectedDart === null}
    />
  {/if}
  <p class="sr-only" aria-live="polite">{lensLabel}</p>
</div>
