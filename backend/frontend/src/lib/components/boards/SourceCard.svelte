<script lang="ts">
  // Where the board's darts come from: its Board Manager or the bridge's own cameras. The bridge
  // switches and reconnects on the new source; a camera board that isn't calibrated leads straight
  // into calibration (oncalibrate), as it scores nothing until it is.
  import { ScanEye } from '@lucide/svelte'
  import { RadioGroup } from 'bits-ui'
  import { api, type Board } from '$lib/api'
  import SectionCard from './SectionCard.svelte'

  type Source = 'board-manager' | 'cameras'

  let { board, onchanged, oncalibrate }: { board: Board; onchanged: () => Promise<void> | void; oncalibrate?: () => void } = $props()

  const SOURCES: { value: Source; label: string; sub: string }[] = [
    { value: 'board-manager', label: 'Board Manager', sub: "The board's own detection, on the machine next to it." },
    { value: 'cameras', label: 'Bridge cameras', sub: "The bridge scores darts from the board's cameras itself." },
  ]

  let switching = $state<Source | null>(null)
  let error = $state<string | null>(null)
  let uncalibrated = $state(false)

  const shown = $derived(switching ?? board.detectionSource ?? 'board-manager')

  let checked: string | null = null // the camera board whose calibration was looked at: once, not on every refresh

  $effect(() => {
    const source = board.detectionSource
    let justSwitched = false
    if (switching) {
      if (source !== switching) return
      switching = null // the board reconnected on the source asked for
      justSwitched = true
    }
    if (source !== 'cameras') {
      uncalibrated = false
      checked = null
      return
    }
    if (checked === board.id && !justSwitched) return
    checked = board.id
    void checkCalibration(justSwitched)
  })

  async function checkCalibration(justSwitched: boolean) {
    const { data } = await api.GET('/api/boards/{id}/vision', { params: { path: { id: board.id } } }).catch(() => ({ data: undefined }))
    uncalibrated = data ? data.cameras.some(c => !c.calibrated) : false
    if (uncalibrated && justSwitched) oncalibrate?.()
  }

  async function choose(next: string) {
    if ((next !== 'board-manager' && next !== 'cameras') || next === shown) return
    error = null
    const { response, error: refused } = await api
      .PUT('/api/boards/{id}/source', { params: { path: { id: board.id } }, body: { source: next } })
      .catch(() => ({ response: undefined, error: undefined }))
    if (response?.status !== 204) {
      error = refused?.error ?? 'Could not reach the board'
      return
    }
    switching = next
    uncalibrated = false
    await onchanged()
  }
</script>

<SectionCard title="Dart source" icon={ScanEye}>
  <RadioGroup.Root
    bind:value={() => shown, (next: string) => void choose(next)}
    disabled={switching !== null}
    aria-label="Where the board's darts come from"
    class="grid sm:grid-cols-2 gap-[10px]"
  >
    {#each SOURCES as s (s.value)}
      <RadioGroup.Item
        value={s.value}
        class="flex flex-col gap-1 text-left p-[14px] rounded-lg border-[1.5px] border-line-2 bg-surface-panel cursor-pointer
               transition-colors hover:border-line-popover disabled:cursor-default
               data-[state=checked]:border-accent data-[state=checked]:bg-card-active"
      >
        <span class="text-body font-semibold text-text">{s.label}</span>
        <span class="text-small leading-[1.45] text-text-muted">{s.sub}</span>
      </RadioGroup.Item>
    {/each}
  </RadioGroup.Root>
  {#if switching}
    <span class="text-label text-text-muted" role="status">Switching: the board reconnects in a few seconds.</span>
  {:else if uncalibrated}
    <div class="flex flex-wrap items-center gap-3 text-label text-text-muted" role="status">
      <span>The cameras aren't calibrated yet, so the board scores nothing.</span>
      {#if oncalibrate}
        <button type="button" class="text-accent font-semibold" onclick={oncalibrate}>Calibrate</button>
      {/if}
    </div>
  {/if}
  {#if error}<span class="text-small text-live-text" role="alert">{error}</span>{/if}
</SectionCard>
