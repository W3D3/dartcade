<script lang="ts">
  // One pixel canvas over the battle stage for the pixelfx hit effects (lib/dungeon/fx/pixelfx): each
  // new `shot` plays one, drawn at 2 screen pixels per effect pixel, animated only while an effect
  // plays, nothing with reduced motion. With a `clock` (the animation lab's) it draws on the clock's
  // frames instead of its own loop, so the lab can slow, pause and step it.
  import { FX, reducedMotion, type FxShot } from '$lib/dungeon/fx/effects'
  import type { FxClock } from '$lib/dungeon/fx/clock'
  import { clearFrame, composite, createFrame, createFx, type Frame, type Fx } from '$lib/dungeon/fx/pixelfx'
  import { onDestroy } from 'svelte'

  let { shot = null, clock = undefined }: { shot?: FxShot | null; clock?: FxClock } = $props()

  const SCALE = 2
  let canvas: HTMLCanvasElement | undefined = $state()
  let live: Fx[] = []
  let frame: Frame | null = null
  let raf = 0
  let last = 0

  $effect(() => {
    if (shot) play(shot)
  })

  $effect(() =>
    clock?.listen(dt => {
      if (live.length) draw(dt)
    }),
  )

  function play({ kind, x, y, opts }: FxShot): void {
    if (!canvas || reducedMotion()) return
    const { mod, lift, palette } = FX[kind]
    const colours = opts?.palette ?? palette
    live.push(
      createFx(mod, {
        x: Math.round(x / SCALE),
        y: Math.round(y / SCALE + lift),
        seed: opts?.seed ?? live.length + Math.round(x),
        ...(colours ? { palette: colours } : {}),
        ...(opts?.flip ? { flip: true } : {}),
      }),
    )
    if (clock) draw(0)
    else if (!raf) {
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }
  }

  /** Advances every live effect by `dt` seconds and draws the frame; false once none is left. */
  function draw(dt: number): boolean {
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return false
    const w = Math.max(1, Math.round(canvas.clientWidth / SCALE))
    const h = Math.max(1, Math.round(canvas.clientHeight / SCALE))
    if (canvas.width !== w || canvas.height !== h || !frame) {
      canvas.width = w
      canvas.height = h
      frame = createFrame(w, h)
    }
    clearFrame(frame)
    for (const fx of live) {
      fx.update(dt)
      fx.draw(frame)
    }
    live = live.filter(fx => !fx.done())
    const img = new ImageData(w, h)
    composite(frame, img.data)
    ctx.putImageData(img, 0, 0)
    if (!live.length) ctx.clearRect(0, 0, w, h)
    return live.length > 0
  }

  function tick(now: number): void {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    raf = draw(dt) ? requestAnimationFrame(tick) : 0
  }

  onDestroy(() => raf && cancelAnimationFrame(raf))
</script>

<canvas
  bind:this={canvas}
  class="pointer-events-none absolute inset-0 z-20 size-full [image-rendering:pixelated]"
  aria-hidden="true"
  data-shot={shot?.kind}
></canvas>
