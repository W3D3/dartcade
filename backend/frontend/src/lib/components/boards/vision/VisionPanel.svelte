<script lang="ts">
  // The Calibration tab's content: asks the bridge for its cameras' calibration, then shows the cameras
  // (CalibrationTab) or the Calibrate page for the cameras picked there.
  import { onDestroy, onMount } from 'svelte'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { api, type VisionState } from '$lib/api'
  import type { CameraHealth } from '$lib/vision/calibration'
  import CalibrationTab from './CalibrationTab.svelte'
  import CalibrateFlow from './CalibrateFlow.svelte'

  let {
    boardId,
    boardName,
    health,
    calibrateAll = false,
    onclosecalibrate,
  }: {
    boardId: string
    boardName: string
    health: CameraHealth | null
    /** Open straight on the Calibrate page for every camera (the source was just switched to the cameras) */
    calibrateAll?: boolean
    onclosecalibrate: () => void
  } = $props()

  let vision = $state<VisionState | null>(null)
  let error = $state<string | null>(null)
  let calibrating = $state<number[] | null>(null)
  let tick = $state(Date.now())
  const ticker = setInterval(() => (tick = Date.now()), 1000)
  onDestroy(() => clearInterval(ticker))

  async function load() {
    const res = await api.GET('/api/boards/{id}/vision', { params: { path: { id: boardId } } }).catch(() => null)
    if (res?.data) {
      vision = res.data
      error = null
      if (calibrateAll && !calibrating) calibrating = res.data.cameras.map((_, i) => i)
    } else error = res?.error.error ?? 'Could not reach the board'
  }
  onMount(load)

  function recalibrate(cams: number[]) {
    calibrating = cams
  }
</script>

{#if error}
  <ErrorText class="text-label">{error}</ErrorText>
{:else if !vision}
  <LoadingBlock rows={2} label="Loading the cameras" />
{:else if calibrating}
  <CalibrateFlow
    {boardId}
    {boardName}
    {vision}
    cams={calibrating}
    {tick}
    onclose={() => {
      calibrating = null
      onclosecalibrate()
      void load()
    }}
  />
{:else}
  <CalibrationTab {boardId} {vision} {health} {tick} onrecalibrate={recalibrate} />
{/if}
