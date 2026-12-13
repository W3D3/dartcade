<script lang="ts">
  // A camera board's Calibration tab (Boards-Calibration board): each camera's live picture with its fitted
  // wires, whether they still sit on the board's wires, and Recalibrate for one camera or Calibrate all cameras.
  import { CircleCheck, RefreshCw, TriangleAlert } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Switch } from '$lib/components/ui/switch/index.js'
  import { calibratedLine, cameraLine, driftNotice, movedCameras, frameUrl, verdictOf, type CameraHealth } from '$lib/vision/calibration'
  import type { VisionState } from '$lib/api'
  import CameraFrame from './CameraFrame.svelte'

  let {
    boardId,
    vision,
    health,
    tick,
    onrecalibrate,
  }: {
    boardId: string
    vision: VisionState
    health: CameraHealth | null
    /** Changes every second, so the pictures stay live */
    tick: number
    onrecalibrate: (cams: number[]) => void
  } = $props()

  let showLines = $state(true)
  const notice = $derived(driftNotice(movedCameras(health), health?.calibratedAt ?? null))
  const calibrated = $derived(calibratedLine(health?.calibratedAt ?? null))
  const STEPS = [
    'Pull all darts out and turn the light ring on.',
    'Calibrate all cameras, then tap the single 20 once in each camera (between the treble and double ring).',
    'Check that the lines sit on the wires in every camera, then press Done. Takes about 30 seconds.',
  ]
</script>

<section
  aria-label="Calibration"
  class="box-border p-[18px] md:p-6 rounded-popover bg-surface-panel border border-line flex flex-col gap-[18px]"
>
  <div class="flex flex-wrap items-end gap-4">
    <div class="flex flex-col gap-[6px] flex-1 min-w-[260px]">
      <h3 class="type-wordmark font-bold leading-none">Calibration</h3>
      <p class="text-label leading-[1.45] text-text-muted">
        The lime lines should sit exactly on the board’s wires in every camera. If they don’t, recalibrate that camera: one click on the 20
        is enough.
      </p>
    </div>
    <label class="flex items-center gap-[10px] text-label text-ink-2 cursor-pointer">
      <Switch size="sm" bind:checked={showLines} />
      Show calibration lines
    </label>
    <Button variant="primary" size="lg" class="text-body font-semibold" onclick={() => onrecalibrate(vision.cameras.map((_, i) => i))}>
      <RefreshCw size={16} />Calibrate all cameras
    </Button>
  </div>

  {#if notice}
    <p role="status" class="flex items-start gap-3 px-4 py-3 rounded-lg bg-warn-soft border border-warn-line text-label leading-[1.45]">
      <TriangleAlert size={18} class="shrink-0 mt-px text-warn" />
      <span><b class="text-warn">{notice.title}</b> {notice.text}</span>
    </p>
  {/if}

  <div class="grid grid-cols-1 md:grid-cols-3 gap-[14px]">
    {#each vision.cameras as camera, i (i)}
      {@const line = cameraLine(camera, verdictOf(health, i))}
      <figure class="flex flex-col rounded-card overflow-hidden border bg-surface-1 {line.ok ? 'border-line' : 'border-warn-line'}">
        <CameraFrame
          src={frameUrl(boardId, i, tick)}
          frame={camera}
          wires={showLines ? camera.wires : undefined}
          ok={line.ok}
          fit="cover"
          label="CAM {i + 1}"
          class="h-[250px]"
        />
        <figcaption class="flex flex-col gap-[10px] px-4 py-[14px]">
          <span class="flex items-center gap-[7px] text-label font-semibold {line.ok ? 'text-accent' : 'text-warn'}">
            {#if line.ok}<CircleCheck size={16} />{:else}<TriangleAlert size={16} />{/if}{line.text}
          </span>
          <span class="flex items-center gap-[10px]">
            <span class="flex-1 text-small text-text-dim">{camera.calibrated ? (calibrated ?? 'Calibrated') : 'Not calibrated'}</span>
            <Button variant={line.ok ? 'outline' : 'accent'} size="sm" class="font-semibold" onclick={() => onrecalibrate([i])}>
              <RefreshCw size={14} />Recalibrate
            </Button>
          </span>
        </figcaption>
      </figure>
    {/each}
  </div>

  <ol class="grid grid-cols-1 md:grid-cols-3 gap-3">
    {#each STEPS as step, i (i)}
      <li class="flex gap-[10px] px-4 py-[14px] rounded-lg bg-surface-1 border border-line-2">
        <span class="size-6 shrink-0 flex items-center justify-center rounded-full bg-accent-tint text-accent text-caption font-bold"
          >{i + 1}</span
        >
        <span class="text-small leading-[1.45] text-ink-2">{step}</span>
      </li>
    {/each}
  </ol>
</section>
