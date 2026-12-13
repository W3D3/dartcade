<script lang="ts">
  // One camera's live picture with the board's fitted wires drawn on top (Boards-Calibration,
  // Boards-Calibrate). The lines share the picture's object-fit, so they stay on the wires at any size.
  // With `onpick`, a press on the picture shows a loupe of the spot and lifting reports it in the frame's own
  // pixels; arrows move the marker and Enter picks there, for the keyboard.
  import { nudged, toFramePoint, type Point } from '$lib/vision/calibration'

  let {
    src,
    frame,
    wires = undefined,
    ok = true,
    fit,
    label = '',
    pickLabel = 'Click the single 20',
    onpick = undefined,
    marker = undefined,
    class: className = '',
  }: {
    src: string
    frame: { width: number; height: number }
    wires?: Point[][]
    /** Lime lines when they sit on the wires, amber when the camera moved */
    ok?: boolean
    fit: 'cover' | 'contain'
    label?: string
    pickLabel?: string
    onpick?: (twenty: Point) => void
    /** The point last picked, in frame pixels */
    marker?: Point
    class?: string
  } = $props()

  const ZOOM = 3
  const LOUPE = 132

  let loaded = $state<boolean | null>(null)
  let box = $state({ width: 0, height: 0 })
  // Where the pointer is held down, in frame pixels, and the keyboard's aim before Enter
  let held = $state<Point | null>(null)
  let aim = $state<Point | null>(null)
  const aspect = $derived(fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet')
  const scale = $derived((fit === 'cover' ? Math.max : Math.min)(box.width / frame.width, box.height / frame.height))
  const shown = $derived(held ?? aim ?? marker)
  const loupeAt = $derived(held ?? aim)
  // The loupe sits in the top corner away from the spot, so the finger never covers it
  const loupeLeft = $derived(loupeAt && loupeAt.x * scale + (box.width - frame.width * scale) / 2 < box.width / 2)

  function framePoint(e: PointerEvent & { currentTarget: HTMLElement }): Point | null {
    const rect = e.currentTarget.getBoundingClientRect()
    return toFramePoint({ x: e.clientX - rect.left, y: e.clientY - rect.top }, rect, frame, fit)
  }

  function down(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    held = framePoint(e)
    aim = null
  }

  function move(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (held) held = framePoint(e) ?? held
  }

  function up(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (!held) return
    const point = framePoint(e) ?? held
    held = null
    onpick?.(point)
  }

  function key(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (aim) onpick?.(aim)
      aim = null
      return
    }
    const next = nudged(aim ?? marker ?? { x: frame.width / 2, y: frame.height / 2 }, e.key, e.shiftKey, frame)
    if (!next) return
    e.preventDefault()
    aim = next
  }
</script>

<div class="relative overflow-hidden bg-bg-deep {className}" bind:clientWidth={box.width} bind:clientHeight={box.height}>
  <img
    {src}
    alt=""
    class="absolute inset-0 size-full {fit === 'cover' ? 'object-cover' : 'object-contain'} {loaded === false ? 'invisible' : ''}"
    onload={() => (loaded = true)}
    onerror={() => (loaded = false)}
  />
  {#if loaded === false}
    <span class="absolute inset-0 flex items-center justify-center font-mono text-micro tracking-widest text-text-dim">NO SIGNAL</span>
  {/if}
  {#if (wires && loaded) || (shown && scale)}
    <svg
      viewBox="0 0 {frame.width} {frame.height}"
      preserveAspectRatio={aspect}
      aria-hidden="true"
      class="absolute inset-0 size-full pointer-events-none"
    >
      {#if wires && loaded}
        {#each wires as line, i (i)}
          <polyline
            points={line.map(p => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke-width="1.5"
            vector-effect="non-scaling-stroke"
            class={ok ? 'stroke-accent' : 'stroke-warn'}
          />
        {/each}
      {/if}
      {#if shown && scale}
        <circle
          cx={shown.x}
          cy={shown.y}
          r={10 / scale}
          fill="none"
          stroke-width="5"
          vector-effect="non-scaling-stroke"
          class="stroke-bg"
        />
        <circle
          cx={shown.x}
          cy={shown.y}
          r={10 / scale}
          fill="none"
          stroke-width="2.5"
          vector-effect="non-scaling-stroke"
          class="stroke-accent"
        />
        <circle cx={shown.x} cy={shown.y} r={2 / scale} class="fill-accent" />
      {/if}
    </svg>
  {/if}
  {#if onpick}
    <button
      type="button"
      aria-label={pickLabel}
      aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Enter"
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={() => (held = null)}
      onkeydown={key}
      onblur={() => (aim = null)}
      class="absolute inset-0 z-1 border-0 bg-transparent cursor-crosshair touch-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2"
    ></button>
  {/if}
  {#if loupeAt && loaded}
    <div
      aria-hidden="true"
      data-testid="loupe"
      class="absolute top-[10px] z-3 rounded-full border-2 border-accent shadow-lg pointer-events-none bg-bg-deep bg-no-repeat
             {loupeLeft ? 'right-[10px]' : 'left-[10px]'}"
      style:width="{LOUPE}px"
      style:height="{LOUPE}px"
      style:background-image="url({src})"
      style:background-size="{frame.width * scale * ZOOM}px {frame.height * scale * ZOOM}px"
      style:background-position="{LOUPE / 2 - loupeAt.x * scale * ZOOM}px {LOUPE / 2 - loupeAt.y * scale * ZOOM}px"
    >
      <span class="absolute left-1/2 inset-y-[18%] w-px -translate-x-1/2 bg-accent"></span>
      <span class="absolute top-1/2 inset-x-[18%] h-px -translate-y-1/2 bg-accent"></span>
    </div>
  {/if}
  {#if label}
    <span
      class="absolute top-[10px] z-2 px-[9px] py-1 rounded-segment bg-bg/80 type-mono-sm text-ink-2 uppercase {loupeAt && !loupeLeft
        ? 'right-[10px]'
        : 'left-[10px]'}">{label}</span
    >
  {/if}
</div>
