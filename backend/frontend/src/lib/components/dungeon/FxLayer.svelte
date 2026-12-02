<script lang="ts">
  // One pixel canvas over the battle stage for the pixelfx effects (lib/dungeon/fx/pixelfx): each shot
  // not played yet (a higher `id`) plays once, several at a time, drawn at 2 screen pixels per effect
  // pixel (FX_SCALE), animated only while an effect plays, nothing with reduced motion. An effect with
  // a `stop` (FX) fades out after it. With a `clock` (the animation lab's) it draws on the clock's frames
  // instead of its own loop, so the lab can slow, pause and step it.
  import { FX_SCALE } from '$lib/dungeon/fx/spriteActor'
  import { FX, reducedMotion, type FxShot } from '$lib/dungeon/fx/effects'
  import type { FxClock } from '$lib/dungeon/fx/clock'
  import { clearFrame, composite, createFrame, createFx, type Frame, type Fx } from '$lib/dungeon/fx/pixelfx'
  import { onDestroy } from 'svelte'

  let { shots = [], clock = undefined }: { shots?: readonly FxShot[]; clock?: FxClock } = $props()

  const SCALE = FX_SCALE
  let canvas: HTMLCanvasElement | undefined = $state()
  let live: { fx: Fx; left: number }[] = []
  let frame: Frame | null = null
  let raf = 0
  let last = 0

  let played = 0
  $effect(() => {
    for (const s of shots) if (s.id > played) play(s)
    played = Math.max(played, ...shots.map(s => s.id))
  })

  $effect(() =>
    clock?.listen(dt => {
      if (live.length) draw(dt)
    }),
  )

  function play({ kind, x, y, actor, opts }: FxShot): void {
    if (!canvas || reducedMotion()) return
    const { mod, lift = 0, feet, flip, dx = 0, palette, light, stop } = FX[kind]
    const colours = opts?.palette ?? palette
    const fx = createFx(mod, {
      x: Math.round(x / SCALE) + dx,
      y: Math.round(y / SCALE + (feet ? 0 : lift)),
      seed: opts?.seed ?? live.length + Math.round(x),
      // the lab's Flip mirrors the effect the way the game faces it
      ...(!!flip !== !!opts?.flip ? { flip: true } : {}),
      ...(colours ? { palette: colours } : {}),
      ...(light !== undefined ? { light } : {}),
      ...(actor ? { actor } : {}),
    })
    live.push({ fx, left: stop ?? Infinity })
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
    for (const l of live) {
      l.left -= dt
      if (l.left <= 0) l.fx.stop()
      l.fx.update(dt)
      l.fx.draw(frame)
    }
    live = live.filter(l => !l.fx.done())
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
  data-shot={shots.at(-1)?.kind}
></canvas>
