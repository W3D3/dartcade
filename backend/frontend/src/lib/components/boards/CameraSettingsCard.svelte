<script lang="ts">
  // The Camera settings card of a board scoring from its bridge's own cameras: which cameras score and
  // in which order, frame rate and size, and the exposure lock. The bridge keeps them; this card shows
  // its last report (reloaded with the board) and sends a change, which the bridge applies in seconds.
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import { Skeleton } from '$lib/components/ui/skeleton'
  import { api, type Board } from '$lib/api'
  import { ChevronDown, ChevronUp, SlidersHorizontal } from '@lucide/svelte'
  import SectionCard from './SectionCard.svelte'
  import SettingSwitch from '$lib/components/SettingSwitch.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Checkbox } from '$lib/components/ui/checkbox/index.js'
  import { Select } from '$lib/components/ui/select/index.js'
  import { SIZES, changed, draftOf, fpsChoices, isSize, move, rows, toggle, type CameraReport } from '$lib/cameraSettings'
  import type { CameraSettings } from '$lib/api'

  let { board, class: className = '' }: { board: Board; class?: string } = $props()

  let report = $state<CameraReport | null>(null)
  let draft = $state<CameraSettings | null>(null)
  let saving = $state(false)
  let failed = $state<string | null>(null)
  // The board whose cameras have answered at least once: until then a camera board shows the card's skeleton
  let answeredFor = $state<string | null>(null)

  // Reloaded whenever the board list refreshes (its poll and the owner's status push), so a report the
  // bridge sends after a change shows up here; an unsaved draft is kept
  $effect(() => {
    void load(board.id, board.online)
  })

  async function load(id: string, online: boolean) {
    if (!online) {
      report = null
      return
    }
    const { data } = await api.GET('/api/boards/{id}/cameras', { params: { path: { id } } }).catch(() => ({ data: undefined }))
    const next = data?.cameras ?? null
    if (!dirty || !next) draft = next && draftOf(next)
    report = next
    answeredFor = id
  }

  async function save() {
    if (!draft) return
    saving = true
    failed = null
    const { data, error } = await api
      .PUT('/api/boards/{id}/cameras', { params: { path: { id: board.id } }, body: draft })
      .catch(() => ({ data: undefined, error: { error: 'The server could not be reached.' } }))
    saving = false
    if (error) failed = error.error
    else if (data.cameras) report = data.cameras
  }

  // The owner changed something not saved yet: kept over the bridge's newer reports until Save or Discard
  const dirty = $derived(!!report && !!draft && changed(report, draft))
</script>

{#if board.online && board.detectionSource === 'cameras' && answeredFor !== board.id}
  <LoadingBlock label="Loading the camera settings" class={className}>
    {#snippet skeleton()}<Skeleton class="h-96 rounded-card" />{/snippet}
  </LoadingBlock>
{:else if report && draft}
  {@const d = draft}
  <SectionCard title="Camera settings" icon={SlidersHorizontal} class={className}>
    {#snippet aside()}
      {#if report?.pending}<span class="text-sm text-text-muted" role="status">Applying…</span>{/if}
    {/snippet}
    <ul class="flex flex-col gap-2" aria-label="Cameras">
      {#each rows(report, d) as cam (cam.input)}
        <li class="flex items-center gap-3 min-h-11 px-3 py-2 rounded-lg border border-line bg-surface-inset">
          <label class="flex items-center gap-3 flex-1 min-w-0 cursor-pointer">
            <Checkbox checked={cam.position >= 0} onCheckedChange={() => (draft = toggle(d, cam.input))} />
            <span class="flex flex-col min-w-0">
              <span class="text-base truncate">
                {#if cam.position >= 0}<span class="font-mono text-text-muted">CAM {cam.position + 1}</span> ·{/if}
                {cam.name}
              </span>
              <span class="text-small text-text-muted truncate">
                {#if !cam.calibrated}Not calibrated{:else if cam.lock}{cam.lock}{:else}Calibrated{/if}
              </span>
            </span>
          </label>
          {#if cam.position >= 0}
            <Button
              variant="quiet"
              size="icon-sm"
              aria-label="Move {cam.name} up"
              disabled={cam.position === 0}
              onclick={() => (draft = move(d, cam.input, -1))}><ChevronUp size={16} /></Button
            >
            <Button
              variant="quiet"
              size="icon-sm"
              aria-label="Move {cam.name} down"
              disabled={cam.position === d.cameras.length - 1}
              onclick={() => (draft = move(d, cam.input, 1))}><ChevronDown size={16} /></Button
            >
          {/if}
        </li>
      {/each}
    </ul>
    <div class="flex flex-wrap gap-4">
      <label class="flex flex-col gap-1 text-small text-text-muted">
        Frame rate
        <Select
          label="Frame rate"
          options={fpsChoices(report.fps).map(f => ({ value: String(f), label: `${f} fps` }))}
          value={String(d.fps)}
          onchange={v => (draft = { ...d, fps: Number(v) })}
        />
      </label>
      <label class="flex flex-col gap-1 text-small text-text-muted">
        Frame size
        <Select
          label="Frame size"
          options={SIZES.map(s => ({ value: s, label: s.replace('x', ' × ') }))}
          value={d.size}
          onchange={(v: string) => isSize(v) && (draft = { ...d, size: v })}
        />
      </label>
    </div>
    {#if d.size !== report.size}
      <p class="text-small text-warn">
        The calibration is made at {report.size.replace('x', ' × ')}: at another size the cameras need calibrating again.
      </p>
    {/if}
    <SettingSwitch
      id="board-camera-lock"
      label="Lock exposure and white balance"
      sub="Keeps each picture as steady as the light: the cameras settle for a few seconds, then stay as they are. Linux only."
      checked={d.lock}
      onchange={(on: boolean) => (draft = { ...d, lock: on })}
    />
    {#if report.error}<ErrorText>{report.error}</ErrorText>{/if}
    {#if failed}<ErrorText>{failed}</ErrorText>{/if}
    <div class="flex flex-wrap items-center gap-3">
      <Button disabled={!dirty || d.cameras.length === 0 || saving || report.pending} onclick={save}>Save</Button>
      {#if dirty}
        <Button variant="ghost" onclick={() => report && (draft = draftOf(report))}>Discard</Button>
      {/if}
      {#if d.cameras.length === 0}<span class="text-small text-text-muted">Choose at least one camera.</span>{/if}
    </div>
  </SectionCard>
{/if}
