<script lang="ts">
  // One camera's live picture with the board's fitted wires drawn on top (Boards-Calibration,
  // Boards-Calibrate). The lines share the picture's object-fit, so they stay on the wires at any size.
  // With `onpick`, a click on the picture is reported in the frame's own pixels.
  import { toFramePoint, type Point } from '$lib/vision/calibration'

  let {
    src,
    frame,
    wires = undefined,
    ok = true,
    fit,
    label = '',
    pickLabel = 'Click the single 20',
    onpick = undefined,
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
    class?: string
  } = $props()

  let loaded = $state<boolean | null>(null)
  const aspect = $derived(fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet')

  function pick(e: MouseEvent & { currentTarget: HTMLElement }) {
    const rect = e.currentTarget.getBoundingClientRect()
    const point = toFramePoint({ x: e.clientX - rect.left, y: e.clientY - rect.top }, rect, frame, fit)
    if (point) onpick?.(point)
  }
</script>

<div class="relative overflow-hidden bg-bg-deep {className}">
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
  {#if wires && loaded}
    <svg
      viewBox="0 0 {frame.width} {frame.height}"
      preserveAspectRatio={aspect}
      aria-hidden="true"
      class="absolute inset-0 size-full pointer-events-none"
    >
      {#each wires as line, i (i)}
        <polyline
          points={line.map(p => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke-width="1.5"
          vector-effect="non-scaling-stroke"
          class={ok ? 'stroke-accent' : 'stroke-warn'}
        />
      {/each}
    </svg>
  {/if}
  {#if onpick}
    <button type="button" aria-label={pickLabel} onclick={pick} class="absolute inset-0 z-1 border-0 bg-transparent cursor-crosshair"
    ></button>
  {/if}
  {#if label}
    <span class="absolute left-[10px] top-[10px] z-2 px-[9px] py-1 rounded-segment bg-bg/80 type-mono-sm text-ink-2 uppercase">{label}</span
    >
  {/if}
</div>
