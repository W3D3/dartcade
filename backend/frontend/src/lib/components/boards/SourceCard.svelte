<script lang="ts">
  // Where the board's darts come from: its Board Manager or Dartcade Vision on the bridge's own
  // cameras. A switch is confirmed first, saying exactly what happens to Autodarts on the board's
  // machine (lib/sourceSwitch.ts); the bridge then switches and reconnects on the new source. A
  // camera board that isn't calibrated leads straight into calibration (oncalibrate), as it
  // scores nothing until it is.
  import { ScanEye } from '@lucide/svelte'
  import { RadioGroup } from 'bits-ui'
  import { api, type Board } from '$lib/api'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import { Spinner } from '$lib/components/ui/spinner/index.js'
  import { SOURCE_LABEL, confirmWords, controlNote, optionStatus, switchingWords, type Source, type SwitchPhase } from '$lib/sourceSwitch'
  import SectionCard from './SectionCard.svelte'

  let { board, onchanged, oncalibrate }: { board: Board; onchanged: () => Promise<void> | void; oncalibrate?: () => void } = $props()

  const SOURCES: { value: Source; sub: string }[] = [
    { value: 'board-manager', sub: "Autodarts' own detection, on the machine next to the board." },
    { value: 'cameras', sub: "The bridge scores darts from the board's cameras itself." },
  ]

  let phase = $state<SwitchPhase>({ kind: 'idle' })
  let uncalibrated = $state(false)

  const inUse = $derived<Source>(board.detectionSource ?? 'board-manager')
  const shown = $derived(phase.kind === 'switching' ? phase.to : inUse)
  const note = $derived(controlNote(board.boardManagerControl))

  let checked: string | null = null // the camera board whose calibration was looked at: once, not on every refresh

  $effect(() => {
    const source = board.detectionSource
    let justSwitched = false
    if (phase.kind === 'switching') {
      if (source !== phase.to) return
      phase = { kind: 'idle' } // the board reconnected on the source asked for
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

  function choose(next: string) {
    if ((next !== 'board-manager' && next !== 'cameras') || next === shown || phase.kind === 'switching') return
    phase = { kind: 'confirm', to: next }
  }

  async function run(to: Source) {
    phase = { kind: 'switching', to }
    uncalibrated = false
    const { response, error: refused } = await api
      .PUT('/api/boards/{id}/source', { params: { path: { id: board.id } }, body: { source: to } })
      .catch(() => ({ response: undefined, error: undefined }))
    if (response?.status !== 204) {
      phase = { kind: 'failed', to, error: refused?.error ?? 'Could not reach the board' }
      return
    }
    await onchanged()
  }
</script>

<SectionCard title="Dart source" icon={ScanEye}>
  <RadioGroup.Root
    bind:value={() => shown, (next: string) => choose(next)}
    disabled={phase.kind === 'switching'}
    aria-label="Where the board's darts come from"
    aria-busy={phase.kind === 'switching'}
    class="grid sm:grid-cols-2 gap-[10px]"
  >
    {#each SOURCES as s (s.value)}
      <RadioGroup.Item
        value={s.value}
        class="flex flex-col gap-1 text-left p-[14px] rounded-lg border-[1.5px] border-line-2 bg-surface-panel cursor-pointer
               transition-colors hover:border-line-popover disabled:cursor-default
               data-[state=checked]:border-accent data-[state=checked]:bg-card-active"
      >
        <span class="flex items-center justify-between gap-2">
          <span class="text-body font-semibold text-text">{SOURCE_LABEL[s.value]}</span>
          <span class="text-label text-text-muted">{optionStatus(s.value, inUse, phase)}</span>
        </span>
        <span class="text-small leading-[1.45] text-text-muted">{s.sub}</span>
      </RadioGroup.Item>
    {/each}
  </RadioGroup.Root>
  {#if phase.kind === 'switching'}
    <span class="flex items-center gap-2 text-label text-text-muted" role="status">
      <Spinner />
      {switchingWords(board.boardManagerControl, phase.to)}
    </span>
  {:else if phase.kind === 'failed'}
    {@const to = phase.to}
    <div class="flex flex-wrap items-center gap-3">
      <span class="text-small text-live-text" role="alert">{phase.error}</span>
      <button type="button" class="text-label text-accent font-semibold" onclick={() => void run(to)}>Retry</button>
    </div>
  {:else if uncalibrated}
    <div class="flex flex-wrap items-center gap-3 text-label text-text-muted" role="status">
      <span>The cameras aren't calibrated yet, so the board scores nothing.</span>
      {#if oncalibrate}
        <button type="button" class="text-accent font-semibold" onclick={oncalibrate}>Calibrate</button>
      {/if}
    </div>
  {/if}
  {#if note}<span class="text-small text-text-muted">{note}</span>{/if}
</SectionCard>

{#if phase.kind === 'confirm'}
  {@const to = phase.to}
  {@const words = confirmWords(board.boardManagerControl, to)}
  <ConfirmModal
    title={words.title}
    body={words.body}
    confirmLabel={words.confirm}
    onconfirm={() => void run(to)}
    oncancel={() => (phase = { kind: 'idle' })}
  />
{/if}
