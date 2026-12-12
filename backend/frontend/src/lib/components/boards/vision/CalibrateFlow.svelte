<script lang="ts">
  // Calibrating a camera board (Boards-Calibrate, Boards-Calibrate-Fitted boards): one click on the single 20
  // per camera; the bridge fits the wires from it and they are drawn at once. Click again when they're off,
  // Save when they sit on the wires. Leaving the page tells the bridge to score again.
  import { onDestroy } from 'svelte'
  import { Check, CircleCheck, MousePointerClick } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Spinner } from '$lib/components/ui/spinner'
  import { api, type VisionCamera, type VisionState } from '$lib/api'
  import { frameUrl, stripState, type Point } from '$lib/vision/calibration'
  import CameraFrame from './CameraFrame.svelte'

  let {
    boardId,
    boardName,
    vision,
    cams,
    tick,
    onclose,
  }: {
    boardId: string
    boardName: string
    vision: VisionState
    /** The cameras to calibrate, in order */
    cams: number[]
    tick: number
    onclose: () => void
  } = $props()

  let step = $state(0)
  // This visit's fits, by camera: drawn over the picture and kept for the strip
  let fitted = $state<Partial<Record<number, VisionCamera>>>({})
  let busy = $state(false)
  let error = $state<string | null>(null)
  let finished = false

  const current = $derived(cams[step])
  const fit = $derived(fitted[current])
  const last = $derived(step === cams.length - 1)

  async function pick(twenty: Point) {
    busy = true
    error = null
    const cam = current
    const res = await api
      .POST('/api/boards/{id}/vision/cameras/{index}/calibrate', { params: { path: { id: boardId, index: cam } }, body: { twenty } })
      .catch(() => null)
    busy = false
    if (res?.data) fitted[cam] = res.data.cameras[cam]
    else error = res?.error.error ?? 'Could not reach the board'
  }

  function clickAgain() {
    fitted[current] = undefined
    error = null
  }

  async function finish() {
    if (finished) return
    finished = true
    await api.POST('/api/boards/{id}/vision/done', { params: { path: { id: boardId } } }).catch(() => null)
  }

  async function save() {
    if (!last) {
      step += 1
      error = null
      return
    }
    await finish()
    onclose()
  }

  async function back() {
    await finish()
    onclose()
  }

  // Leaving some other way (another board, another tab) still lets the bridge score again
  onDestroy(() => void finish())
</script>

<div class="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-5 items-start">
  <aside class="flex flex-col gap-[14px]">
    <button type="button" onclick={back} class="self-start border-0 bg-transparent p-0 text-label font-semibold text-accent cursor-pointer"
      >‹ Calibration</button
    >
    <h3 class="type-card-title font-bold leading-[0.95]">Calibrate<br />{boardName}</h3>
    <p class="text-label leading-[1.45] text-text-muted">One click per camera. We find the wires from there.</p>
    <ol class="flex flex-col gap-[10px]">
      {#each vision.cameras as camera, i (i)}
        {@const s = stripState(i, { cams, step, fitted: fitted[i] !== undefined, calibrated: camera.calibrated })}
        <li
          class="flex items-center gap-3 p-[10px] rounded-lg {i === current
            ? 'bg-surface-active border-2 border-accent'
            : 'border border-line'}"
          aria-current={i === current ? 'step' : undefined}
        >
          <CameraFrame
            src={frameUrl(boardId, i, tick)}
            frame={camera}
            wires={fitted[i]?.wires}
            fit="cover"
            class="w-24 h-16 shrink-0 rounded-sm border border-line"
          />
          <span class="flex flex-col gap-[3px]">
            <span class="text-body font-semibold">Camera {i + 1}</span>
            <span class="flex items-center gap-[6px] text-small {s.done ? 'text-accent' : 'text-text'}">
              {#if s.done}<CircleCheck size={14} />{/if}{s.text}
            </span>
          </span>
        </li>
      {/each}
    </ol>
    <p class="px-[14px] py-3 rounded-lg bg-surface-1 border border-line-2 text-small leading-normal text-text-muted">
      Darts out of the board and light ring on. Throws aren’t counted while you calibrate.
    </p>
  </aside>

  <section aria-label="Camera {current + 1}" class="flex flex-col gap-[14px] min-w-0">
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span class="type-section-title font-bold leading-none">Camera {step + 1} of {cams.length}</span>
      <span class="text-label text-text-muted">Click where the single 20 is in this picture</span>
    </div>
    <div class="relative">
      <CameraFrame
        src={frameUrl(boardId, current, tick)}
        frame={vision.cameras[current]}
        wires={fit?.wires}
        fit="contain"
        label="CAM {current + 1} · live"
        pickLabel="Click the single 20 in camera {current + 1}"
        onpick={busy ? undefined : pick}
        class="h-[360px] md:h-[560px] rounded-popover border border-line"
      />
      <span
        role="status"
        class="absolute left-1/2 bottom-[18px] -translate-x-1/2 z-2 pointer-events-none flex items-center gap-2 px-4 py-[10px] rounded-lg border
               text-label text-center {fit ? 'bg-accent-tint/90 border-accent-line text-accent' : 'bg-bg/85 border-line-chip text-text'}"
      >
        {#if busy}
          <Spinner />Finding the wires…
        {:else if fit}
          <Check size={16} />Lines fitted. Check they sit on the wires.
        {:else}
          <MousePointerClick size={16} />Click the middle of the single 20, between the treble and double ring
        {/if}
      </span>
    </div>
    {#if error}<p role="alert" class="text-label text-live-text">{error}</p>{/if}
    <div class="flex flex-wrap gap-[10px] items-center">
      {#if fit}
        <Button variant="outline" size="xl" class="text-body font-semibold" onclick={clickAgain}>Click again</Button>
      {/if}
      <span class="flex-1 min-w-[180px] text-small text-text-muted">Wrong spot? Just click again on the 20.</span>
      <Button variant="primary" disabled={!fit} onclick={save}><Check size={18} />{last ? 'Save · done' : 'Save · next camera'}</Button>
    </div>
  </section>
</div>
