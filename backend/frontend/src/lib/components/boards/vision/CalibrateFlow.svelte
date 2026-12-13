<script lang="ts">
  // Calibrating a camera board (Boards-Calibrate, Boards-Calibrate-Fitted boards), full window so the picture,
  // the instruction and the button never need scrolling: one tap on the single 20 per camera, the bridge
  // fits the wires from it and a good fit moves on to the next camera. A run of several cameras ends on a
  // check of them all, with Fit board and Done. Leaving the page tells the bridge to score again.
  import { onDestroy } from 'svelte'
  import { Dialog } from 'bits-ui'
  import { Check, CircleCheck, ListChecks, Ruler, TriangleAlert, Undo2 } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Spinner } from '$lib/components/ui/spinner'
  import { api, type VisionState } from '$lib/api'
  import {
    autoNext,
    currentCam,
    failed,
    fitAdvice,
    fitQuality,
    fitOf,
    fitted,
    frameUrl,
    hasCheck,
    jumped,
    nextStep,
    placed,
    qualityLine,
    refitted,
    startRun,
    stepState,
    undone,
    type Point,
    type Step,
    type StepTone,
  } from '$lib/vision/calibration'
  import CameraFrame from './CameraFrame.svelte'
  import TwentyHint from './TwentyHint.svelte'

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

  const ADVANCE_MS = 1500
  const TONE: Record<StepTone, string> = {
    current: 'bg-surface-active border-2 border-accent text-text',
    good: 'border border-line text-accent',
    warn: 'border border-warn-line text-warn',
    idle: 'border border-line text-text-muted',
  }

  // svelte-ignore state_referenced_locally
  let run = $state(startRun(cams))
  let advancing = $state(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let fitting = $state(false)
  let fitNote = $state<{ ok: boolean; text: string } | null>(null)
  let finished = false
  // Calibrate and Fit board pause scoring when they reach the bridge, so done must come after the last of them
  let inFlight: Promise<unknown> = Promise.resolve()
  function tracked<T>(request: Promise<T>): Promise<T> {
    inFlight = Promise.allSettled([inFlight, request])
    return request
  }

  const cam = $derived(currentCam(run))
  const now = $derived(cam === null ? null : run.byCam[cam])
  const fit = $derived(now?.fit ?? null)
  const next = $derived(nextStep(run))

  function stopAdvance() {
    clearTimeout(timer)
    advancing = false
  }

  function go(at: Step) {
    stopAdvance()
    run = jumped(run, at)
  }

  async function calibrate(c: number, twenty: Point) {
    stopAdvance()
    run = placed(run, c, twenty)
    const res = await tracked(
      api
        .POST('/api/boards/{id}/vision/cameras/{index}/calibrate', { params: { path: { id: boardId, index: c } }, body: { twenty } })
        .catch(() => null),
    )
    if (!res?.data) {
      run = failed(run, c, res?.error.error ?? 'Could not reach the board')
      return
    }
    run = fitted(run, c, res.data.cameras[c])
    const to = autoNext(run, c)
    if (to === null) return
    advancing = true
    timer = setTimeout(() => go(to), ADVANCE_MS)
  }

  function retry() {
    const point = now?.points.at(-1)
    if (cam !== null && point) void calibrate(cam, point)
  }

  function undo() {
    if (cam === null) return
    const back = undone(run, cam)
    if (!back) return
    run = back.run
    void calibrate(cam, back.point)
  }

  async function fitBoard() {
    fitting = true
    fitNote = null
    const res = await tracked(api.POST('/api/boards/{id}/vision/fit', { params: { path: { id: boardId } } }).catch(() => null))
    fitting = false
    if (res?.data) {
      run = refitted(run, res.data)
      fitNote = { ok: true, text: 'Fitted to your board’s rings.' }
    } else fitNote = { ok: false, text: res?.error.error ?? 'Could not reach the board' }
  }

  async function finish() {
    if (finished) return
    finished = true
    // A request sent while waiting chains onto inFlight, so wait until nothing new came
    let last: Promise<unknown>
    do {
      last = inFlight
      await last
    } while (last !== inFlight)
    await api.POST('/api/boards/{id}/vision/done', { params: { path: { id: boardId } } }).catch(() => null)
  }

  // Closes at once; done follows once what is in flight answered
  function leave() {
    stopAdvance()
    void finish()
    onclose()
  }

  // Leaving some other way (another board, another tab) still lets the bridge score again
  onDestroy(() => {
    clearTimeout(timer)
    void finish()
  })
</script>

<Dialog.Root open onOpenChange={open => !open && leave()}>
  <Dialog.Portal>
    <Dialog.Content
      class="fixed inset-0 z-50 h-dvh box-border bg-bg flex flex-col gap-3 p-3 md:p-5 lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-5 lg:p-6"
    >
      <aside class="flex flex-col gap-2 lg:gap-[14px] min-h-0">
        <div class="flex items-center gap-3 lg:flex-col lg:items-start lg:gap-[14px]">
          <button
            type="button"
            onclick={leave}
            class="shrink-0 border-0 bg-transparent p-0 text-label font-semibold text-accent cursor-pointer">‹ Calibration</button
          >
          <Dialog.Title class="type-section-title lg:type-card-title font-bold leading-[0.95] truncate lg:whitespace-normal">
            Calibrate<br class="hidden lg:inline" /><span class="lg:hidden">&nbsp;·&nbsp;</span>{boardName}
          </Dialog.Title>
        </div>
        <Dialog.Description class="hidden lg:block text-label leading-[1.45] text-text-muted"
          >One click per camera. We find the wires from there.</Dialog.Description
        >
        <ol aria-label="Cameras" class="flex gap-2 lg:flex-col lg:gap-[10px] lg:overflow-y-auto">
          {#each vision.cameras as camera, i (i)}
            {@const s = stepState(run, i, camera.calibrated)}
            {@const at = run.cams.indexOf(i)}
            <li class="flex-1 lg:flex-none min-w-0">
              <button
                type="button"
                disabled={at === -1}
                onclick={() => go(at)}
                aria-current={i === cam ? 'step' : undefined}
                class="w-full flex items-center gap-3 p-2 lg:p-[10px] rounded-lg bg-transparent text-left cursor-pointer disabled:cursor-default {TONE[
                  s.tone
                ]}"
              >
                <CameraFrame
                  src={frameUrl(boardId, i, tick)}
                  frame={camera}
                  wires={fitOf(run, i)?.wires}
                  fit="cover"
                  class="hidden lg:block w-24 h-16 shrink-0 rounded-sm border border-line"
                />
                <span class="flex flex-col gap-[3px] min-w-0">
                  <span class="text-body font-semibold text-text"
                    ><span class="lg:hidden">Cam</span><span class="hidden lg:inline">Camera</span> {i + 1}</span
                  >
                  <span class="flex items-center gap-[6px] text-small truncate">
                    {#if s.tone === 'good'}<CircleCheck size={14} class="shrink-0" />{:else if s.tone === 'warn'}<TriangleAlert
                        size={14}
                        class="shrink-0"
                      />{/if}<span class="truncate"
                      ><span class="lg:hidden">{s.short}</span><span class="hidden lg:inline">{s.text}</span></span
                    >
                  </span>
                </span>
              </button>
            </li>
          {/each}
          {#if hasCheck(run)}
            <li class="flex-none min-w-0">
              <button
                type="button"
                onclick={() => go('check')}
                aria-current={run.at === 'check' ? 'step' : undefined}
                class="size-full flex items-center gap-2 p-2 lg:p-[10px] rounded-lg bg-transparent cursor-pointer text-body font-semibold {TONE[
                  run.at === 'check' ? 'current' : 'idle'
                ]}"
              >
                <ListChecks size={18} class="shrink-0" /><span class="sr-only lg:not-sr-only">Check</span>
              </button>
            </li>
          {/if}
        </ol>
        <p class="hidden lg:block px-[14px] py-3 rounded-lg bg-surface-1 border border-line-2 text-small leading-normal text-text-muted">
          Darts out of the board and light ring on. Throws aren’t counted while you calibrate.
        </p>
      </aside>

      {#if cam !== null && now}
        <section aria-label="Camera {cam + 1}" class="flex flex-1 flex-col gap-3 min-h-0 min-w-0">
          <div class="flex items-center gap-3">
            <TwentyHint class="size-12 shrink-0" />
            <div class="flex flex-col gap-1 min-w-0">
              <span class="type-section-title font-bold leading-none">Camera {cam + 1} of {vision.cameras.length}</span>
              <span class="text-label text-text-muted">Tap the middle of the single 20, between the treble and double ring</span>
            </div>
          </div>
          <div class="relative flex flex-1 min-h-[160px]">
            <CameraFrame
              src={frameUrl(boardId, cam, tick)}
              frame={vision.cameras[cam]}
              wires={fit?.wires}
              ok={!fit || fitQuality(fit.errorMm) !== 'redo'}
              marker={now.points.at(-1)}
              fit="contain"
              label="CAM {cam + 1} · live"
              pickLabel="Click the single 20 in camera {cam + 1}"
              onpick={now.busy ? undefined : (p: Point) => void calibrate(cam, p)}
              class="flex-1 min-w-0 rounded-popover border border-line"
            />
            {#if now.busy || fit}
              <span
                role="status"
                class="absolute left-1/2 bottom-3 -translate-x-1/2 z-2 pointer-events-none w-max max-w-[calc(100%-24px)] flex items-center gap-2 px-4 py-[10px] rounded-lg border text-label
                       {fit && !now.busy ? 'bg-accent-tint/90 border-accent-line text-accent' : 'bg-bg/85 border-line-chip text-text'}"
              >
                {#if now.busy}
                  <Spinner />Finding the wires…
                {:else if fit}
                  <Check size={16} class="shrink-0" /><span><b>{qualityLine(fit.errorMm)}.</b> {fitAdvice(fit.errorMm)}</span>
                {/if}
              </span>
            {/if}
          </div>
          {#if now.error}
            <p role="alert" class="flex flex-wrap items-center gap-3 text-label text-live-text">
              {now.error}
              <Button variant="outline" size="sm" onclick={retry}>Try again</Button>
            </p>
          {/if}
          <div class="flex flex-wrap gap-[10px] items-center">
            <Button variant="outline" size="xl" class="text-body font-semibold" disabled={now.busy || now.points.length < 2} onclick={undo}>
              <Undo2 size={16} />Undo
            </Button>
            <span class="hidden md:block flex-1 min-w-[180px] text-small text-text-muted">Wrong spot? Just tap again on the 20.</span>
            {#if next === null}
              <Button variant="primary" class="ml-auto" disabled={!fit || now.busy} onclick={leave}><Check size={18} />Save · done</Button>
            {:else}
              <Button variant="primary" class="ml-auto" disabled={!fit || now.busy} onclick={() => go(next)}>
                {#if advancing}<Spinner />{:else}<Check size={18} />{/if}{next === 'check' ? 'Check cameras' : 'Next camera'}
              </Button>
            {/if}
          </div>
        </section>
      {:else}
        <section aria-label="Check the cameras" class="flex flex-1 flex-col gap-3 min-h-0 min-w-0">
          <div class="flex flex-col gap-1">
            <span class="type-section-title font-bold leading-none">Check the cameras</span>
            <span class="text-label text-text-muted">The lime lines should sit on the wires in every camera. Redo any that don’t.</span>
          </div>
          <div class="flex-1 min-h-0 grid grid-cols-1 auto-rows-fr lg:grid-cols-3 lg:auto-rows-auto lg:content-center gap-3">
            {#each run.cams as c (c)}
              {@const f = run.byCam[c].fit}
              {@const q = f ? fitQuality(f.errorMm) : 'redo'}
              <figure
                class="flex flex-col min-h-0 rounded-card overflow-hidden border bg-surface-1 {q === 'redo'
                  ? 'border-warn-line'
                  : 'border-line'}"
              >
                <CameraFrame
                  src={frameUrl(boardId, c, tick)}
                  frame={vision.cameras[c]}
                  wires={f?.wires}
                  ok={q !== 'redo'}
                  fit="contain"
                  label="CAM {c + 1}"
                  class="flex-1 min-h-0 lg:flex-none lg:aspect-video"
                />
                <figcaption class="flex items-center gap-[10px] px-3 py-2">
                  <span class="flex-1 flex items-center gap-[7px] text-label font-semibold {q === 'redo' ? 'text-warn' : 'text-accent'}">
                    {#if q === 'redo'}<TriangleAlert size={16} />{:else}<CircleCheck size={16} />{/if}
                    {f ? qualityLine(f.errorMm) : 'Not calibrated in this run'}
                  </span>
                  <Button
                    variant={q === 'redo' ? 'accent' : 'outline'}
                    size="sm"
                    class="font-semibold"
                    onclick={() => go(run.cams.indexOf(c))}>Redo</Button
                  >
                </figcaption>
              </figure>
            {/each}
          </div>
          {#if fitNote}
            <p role={fitNote.ok ? 'status' : 'alert'} class="text-label {fitNote.ok ? 'text-accent' : 'text-live-text'}">{fitNote.text}</p>
          {/if}
          <div class="flex flex-wrap gap-[10px] items-center">
            <Button variant="outline" size="xl" class="text-body font-semibold" disabled={fitting} onclick={fitBoard}>
              {#if fitting}<Spinner />Measuring the rings…{:else}<Ruler size={16} />Fit board{/if}
            </Button>
            <span class="hidden md:block flex-1 min-w-[180px] text-small text-text-muted"
              >Optional: measures your board’s rings on every camera for a closer fit. Board empty; takes up to a minute.</span
            >
            <Button variant="primary" class="ml-auto" disabled={fitting} onclick={leave}><Check size={18} />Done</Button>
          </div>
        </section>
      {/if}
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
