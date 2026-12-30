<script lang="ts">
  import { Skeleton } from '$lib/components/ui/skeleton'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import { Spinner } from '$lib/components/ui/spinner'
  // Settings' Boards section (Boards, Mobile-Boards, Tablet-Boards boards): the board chips, the
  // selected board's panel and its cards (cameras, live events, lights, game, big screen, pairing). A friend's
  // board shared with you is a chip too, its panel SharedBoardPanel. With none yet, the Settings-Boards-Empty onboarding.
  import { hrefs } from '$lib/routes'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import {
    Activity,
    Camera,
    Download,
    ExternalLink,
    Lightbulb,
    Link2,
    Pencil,
    Play,
    RotateCcw,
    Square,
    Sun,
    TriangleAlert,
  } from '@lucide/svelte'
  import { onMount, onDestroy } from 'svelte'
  import { push, querystring } from 'svelte-spa-router'
  import { hasBoards } from '$lib/hasBoards'
  import { flag } from '$lib/flags'
  import { Toast } from '$lib/components/ui/toast/index.js'
  import PairBoardModal from '$lib/components/PairBoardModal.svelte'
  import GameCard from './GameCard.svelte'
  import CameraHealthLine from './CameraHealthLine.svelte'
  import DetectionCard from './DetectionCard.svelte'
  import BridgeChannelCard from './BridgeChannelCard.svelte'
  import SourceCard from './SourceCard.svelte'
  import VisionHint from './VisionHint.svelte'
  import CameraSettingsCard from './CameraSettingsCard.svelte'
  import DiagnosticsCard from './DiagnosticsCard.svelte'
  import BigScreenSetup from './BigScreenSetup.svelte'
  import BoardsEmpty from '$lib/components/boards/BoardsEmpty.svelte'
  import BridgeInstall from './BridgeInstall.svelte'
  import BoardChips from './BoardChips.svelte'
  import SectionCard from './SectionCard.svelte'
  import BoardTitle from './BoardTitle.svelte'
  import SharingCard from './SharingCard.svelte'
  import SharedBoardPanel from './SharedBoardPanel.svelte'
  import DefaultBoardButton from './DefaultBoardButton.svelte'
  import { defaultBoard, setDefaultBoard } from '$lib/defaultBoard'
  import { applyBoardStatus, bmHost, bridgeLine, bridgeUpdateView, fmtDate, fmtVersion } from '$lib/boards'
  import { me } from '$lib/lobby/sockets'
  import { DOT_TEXT, bmDotColor, boardStatusOf } from '$lib/boardStatus'
  import { createToast } from '$lib/toast'
  import BoardStatusDot from '../BoardStatusDot.svelte'
  import VisionMark from './VisionMark.svelte'
  import VisionPanel from './vision/VisionPanel.svelte'
  import * as Tabs from '$lib/components/ui/tabs/index.js'
  import { movedCameras } from '$lib/vision/calibration'
  import { Badge } from '$lib/components/ui/badge/index.js'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import {
    api,
    fetchBoardStatus,
    runBoardAction,
    type Board,
    type BoardStatus,
    type BoardEvent,
    type BoardAction,
    type SharedBoard,
  } from '$lib/api'

  let boards = $state<Board[]>([])
  let selectedId = $state<string | null>(null)
  let selected = $derived(boards.find(b => b.id === selectedId) ?? null)
  // Friends' boards shared with you (boards.sharing.enabled)
  let shared = $state<SharedBoard[]>([])
  let selectedShared = $derived(shared.find(b => b.id === selectedId) ?? null)
  let cameraTs = $state(Date.now())
  let cameraInterval: ReturnType<typeof setInterval> | null = null
  let polled = $state<BoardStatus | null>(null)
  let bmStatusInterval: ReturnType<typeof setInterval> | null = null
  let busy = $state<string | null>(null)
  // The list has come back: until then neither the boards nor the empty state show
  let loaded = $state(false)

  // WLED device count per board, for the card chip and the selected board's detail row
  const lightsOn = flag('lights.enabled')
  const bigScreenOn = flag('bigscreen.enabled')
  const detectionOn = flag('detection.collect.enabled')
  const bmCollectOn = flag('detection.collect.boardmanager.enabled')
  const visionOn = flag('boards.vision.enabled')
  const channelsOn = flag('bridge.channels.enabled')
  const sharingOn = flag('boards.sharing.enabled')

  async function loadShared() {
    const { data } = await api.GET('/api/boards/shared').catch(() => ({ data: undefined }))
    if (data) shared = data.boards
  }
  $effect(() => {
    if ($sharingOn) void loadShared()
  })
  // Its owner's bridge connects and drops without telling you: the list follows it while one is shown
  $effect(() => {
    if (!selectedShared) return
    const timer = setInterval(() => void loadShared(), 10_000)
    return () => clearInterval(timer)
  })
  // Nothing valid selected (none of your own yet, or a shared board just left): the first board there is
  $effect(() => {
    if (loaded && !selected && !selectedShared) selectedId = boards.at(0)?.id ?? shared.at(0)?.id ?? null
  })
  // A camera board's Overview · Calibration tabs (Boards-Calibration board); SourceCard's Calibrate opens
  // the Calibrate page for every camera
  let tab = $state<'overview' | 'calibration'>('overview')
  let calibrateAll = $state(false)
  const visionTabs = $derived($visionOn && selected?.detectionSource === 'cameras')
  const moved = $derived(movedCameras(selected?.cameraHealth ?? null))
  function openCalibration(all: boolean) {
    calibrateAll = all
    tab = 'calibration'
  }
  // The Install the bridge page (Bridge-Install board): `?install`, or `?install=autodarts` to pick Autodarts
  const installFor = $derived.by(() => {
    const q = new URLSearchParams($querystring)
    if (!$visionOn || !q.has('install')) return null
    return q.get('install') === 'autodarts' ? 'autodarts' : 'vision'
  })
  let lightsCounts = $state<Partial<Record<string, number>>>({})
  // Guards against a slower, superseded fetch overwriting a fresher one (same idea as
  // LightsSection's lightsReq)
  let lightsCountsReq = 0

  async function loadLightsCounts(ids: string[]) {
    const req = ++lightsCountsReq
    const entries = await Promise.all(
      ids.map(async id => {
        try {
          const { data } = await api.GET('/api/boards/{id}/lights', { params: { path: { id } } })
          return [id, data?.devices.length ?? null] as const
        } catch {
          return [id, null] as const
        }
      }),
    )
    if (req !== lightsCountsReq) return // a newer fetch has started since; drop this stale one
    const next: Partial<Record<string, number>> = {}
    for (const [id, count] of entries) if (count !== null) next[id] = count
    lightsCounts = next
  }

  $effect(() => {
    if ($lightsOn && boards.length) void loadLightsCounts(boards.map(b => b.id))
  })

  async function loadBmStatus(boardId: string) {
    polled = await fetchBoardStatus(boardId)
  }

  function startStatusPoll(boardId: string) {
    stopStatusPoll()
    void loadBmStatus(boardId)
    bmStatusInterval = setInterval(() => void loadBmStatus(boardId), 3000)
  }

  function stopStatusPoll() {
    if (bmStatusInterval) {
      clearInterval(bmStatusInterval)
      bmStatusInterval = null
    }
    polled = null
  }

  $effect(() => {
    if (selected?.online) startStatusPoll(selected.id)
    else stopStatusPoll()
  })

  const currentBoard = (): Board | null => selected ?? null

  const commandFailure = createToast<string>(6000)
  onDestroy(commandFailure.dismiss)

  async function runAction(action: BoardAction) {
    if (!selected) return
    if (action === 'calibrate' && selected.detectionSource === 'cameras') return openCalibration(true)
    busy = action
    const failed = await runBoardAction(selected, action)
    if (failed) commandFailure.show(failed)
    busy = null
    // The selection may have changed while the action ran
    const now = currentBoard()
    if (now?.online) void loadBmStatus(now.id)
  }

  // Update bridge: the bridge reports its progress, which /ws/me pushes (board.status); the poll
  // only covers a missed push
  const updateView = $derived(selected ? bridgeUpdateView(selected) : ({ kind: 'none' } as const))
  let updateRequestError = $state<string | null>(null)

  async function refetchBoards() {
    try {
      const { data } = await api.GET('/api/boards')
      if (data) boards = data.boards
    } catch {
      /* keep the list */
    }
  }

  async function updateBridge() {
    if (!selected) return
    const id = selected.id
    busy = 'bridge-update'
    updateRequestError = null
    const res = await api.POST('/api/boards/{id}/bridge-update', { params: { path: { id } } }).catch(() => null)
    busy = null
    if (!res) {
      updateRequestError = 'Could not reach the server'
      return
    }
    if (res.error) {
      updateRequestError = res.error.error
      return
    }
    const status = res.data
    boards = boards.map(b => (b.id === id ? { ...b, bridgeUpdate: { ...b.bridgeUpdate, status } } : b))
  }

  $effect(() => {
    if (updateView.kind !== 'busy') return
    const poll = setInterval(() => void refetchBoards(), 5000)
    return () => clearInterval(poll)
  })

  // Live event feed (recent bridge events, polled)
  let events = $state<BoardEvent[]>([])
  let eventsInterval: ReturnType<typeof setInterval> | null = null
  let eventsEl = $state<HTMLDivElement | null>(null)

  async function loadEvents(boardId: string) {
    try {
      const { data } = await api.GET('/api/boards/{id}/events', { params: { path: { id: boardId } } })
      if (data && boardId === selectedId) events = data.events
    } catch {
      /* keep last known feed */
    }
  }

  $effect(() => {
    const id = selectedId
    events = []
    if (!id) return
    void loadEvents(id)
    eventsInterval = setInterval(() => void loadEvents(id), 1500)
    return () => {
      if (eventsInterval) clearInterval(eventsInterval)
      eventsInterval = null
    }
  })

  // Keep the feed pinned to the newest event
  $effect(() => {
    if (events.length && eventsEl) eventsEl.scrollTop = eventsEl.scrollHeight
  })

  const EVENT_VERB: Record<string, string> = {
    'dart.detected': 'throw',
    'dart.corrected': 'fix',
    'takeout.started': 'takeout',
    'visit.cleared': 'reset',
  }
  function fmtTime(iso: string) {
    const d = new Date(iso)
    return isNaN(d.getTime()) ? '--:--:--' : d.toLocaleTimeString('en-GB', { hour12: false })
  }

  // Camera tiles: dot turns accent once a frame has loaded
  let camOk = $state<Partial<Record<number, boolean>>>({})
  const camsSending = $derived(Object.values(camOk).filter(Boolean).length)

  // Rename
  let editing = $state(false)
  let draftName = $state('')
  function startEdit() {
    if (!selected) return
    draftName = selected.name
    editing = true
  }
  async function saveName() {
    if (!editing || !selected) return
    editing = false
    const name = draftName.trim()
    if (!name || name === selected.name) return
    const id = selected.id
    const { error } = await api.PATCH('/api/boards/{id}', { params: { path: { id } }, body: { name } }).catch(() => ({ error: true }))
    if (!error) boards = boards.map(b => (b.id === id ? { ...b, name } : b))
  }

  // Unpair
  let confirmUnpair = $state(false)
  let unpairError = $state<string | null>(null)

  // A different board: reset its camera tiles, rename field and unpair error
  let lastSelected: string | null | undefined = undefined
  let calibrateOnOpen: string | null = null
  $effect(() => {
    if (selectedId === lastSelected) return
    lastSelected = selectedId
    tab = 'overview'
    if (calibrateOnOpen === selectedId) openCalibration(true)
    calibrateOnOpen = null
    camOk = {}
    editing = false
    unpairError = null
    updateRequestError = null
  })
  async function unpair() {
    confirmUnpair = false
    if (!selected) return
    const id = selected.id
    const res = await api.DELETE('/api/boards/{id}', { params: { path: { id } } }).catch(() => null)
    if (!res || res.error) {
      unpairError = res?.response.status === 409 ? 'Board has an active session' : 'Could not unpair board'
      return
    }
    boards = boards.filter(b => b.id !== id)
    if ($defaultBoard === id) setDefaultBoard(null)
    hasBoards.set(boards.length > 0)
  }

  // The nav's Connect your board card links here with ?pair
  let pairOpen = $state($querystring === 'pair')
  // A code typed into the empty state's field, carried into the pairing dialog
  let pairCode = $state('')
  let justPairedId = $state<string | null>(null)
  let toast = $state<{ name: string; boardId: string } | null>(null)
  let toastTimer: ReturnType<typeof setTimeout> | null = null
  let pairedTimer: ReturnType<typeof setTimeout> | null = null

  async function onPaired(info: { boardId: string; name: string }) {
    pairOpen = false
    pairCode = ''
    hasBoards.set(true)
    // The board is already paired server-side; refresh the list, but still
    // surface success even if the refetch fails (e.g. session expired).
    try {
      const { data } = await api.GET('/api/boards')
      boards = data?.boards ?? []
      selectedId = info.boardId
    } catch {
      /* keep the current list; the toast still confirms the pair */
    }
    justPairedId = info.boardId
    toast = info
    if (toastTimer) clearTimeout(toastTimer)
    if (pairedTimer) clearTimeout(pairedTimer)
    toastTimer = setTimeout(() => {
      toast = null
    }, 8000)
    pairedTimer = setTimeout(() => {
      justPairedId = null
    }, 12000)
  }

  onMount(async () => {
    // Before the await: leaving while the list loads runs onDestroy first
    cameraInterval = setInterval(() => {
      cameraTs = Date.now()
    }, 1000)
    const { data } = await api.GET('/api/boards')
    if (!data) return // 401 is redirected to login by the client
    boards = data.boards
    loaded = true
    hasBoards.set(boards.length > 0)
    // ?board=<id> picks a board, &calibrate opens its calibration (the match screen's board menu)
    const q = new URLSearchParams($querystring)
    if (boards.length) selectedId = boards.find(b => b.id === q.get('board'))?.id ?? boards[0].id
    if (q.has('calibrate')) calibrateOnOpen = selectedId
  })
  onDestroy(() => {
    if (cameraInterval) clearInterval(cameraInterval)
    if (toastTimer) clearTimeout(toastTimer)
    if (pairedTimer) clearTimeout(pairedTimer)
    stopStatusPoll()
  })

  // A bridge connected or dropped (/ws/me): the list follows it without a reload. Before the
  // list has loaded, onMount's fetch is newer than any push.
  onDestroy(
    me.boardStatus.subscribe(msg => {
      if (!msg || !loaded) return
      const next = applyBoardStatus(boards, msg)
      if (next !== 'refetch') boards = next
      else void refetchBoards()
    }),
  )

  const bmStatus = $derived(selected ? boardStatusOf(selected, polled) : null)
  const isRunning = $derived(bmStatus?.running === true)

  const dotColor = $derived(bmDotColor(bmStatus?.status ?? null, selected?.online ?? false))
  const dotText = $derived(DOT_TEXT[dotColor])
  const bmLabel = $derived(bmStatus?.status ?? (selected?.online ? '—' : 'Offline'))
  const listening = $derived(selected?.online && isRunning)
</script>

{#snippet control(action: BoardAction, label: string, blocked: boolean, icon: import('svelte').Snippet)}
  <button
    type="button"
    onclick={() => runAction(action)}
    disabled={busy !== null || blocked}
    class="flex items-center justify-center gap-[6px] h-11 rounded-md text-[14px] font-semibold
 border border-line-3 cursor-pointer transition-colors
 text-text hover:bg-surface-active disabled:opacity-35 disabled:cursor-not-allowed"
  >
    {#if busy === action}
      <Spinner />
    {:else}
      {@render icon()}
    {/if}
    {label}
  </button>
{/snippet}

{#snippet startIcon()}
  <Play size={14} fill="currentColor" />
{/snippet}
{#snippet stopIcon()}
  <Square size={14} fill="currentColor" />
{/snippet}
{#snippet resetIcon()}
  <RotateCcw size={14} />
{/snippet}
{#snippet calibrateIcon()}
  <Sun size={14} />
{/snippet}

{#snippet statusDot()}
  <BoardStatusDot status={bmStatus?.status ?? null} online={selected?.online ?? false} />
{/snippet}

{#snippet cell(label: string, value: import('svelte').Snippet)}
  <div class="bg-surface-1 px-4 py-[14px] flex flex-col gap-[6px] min-w-0">
    <dt class="text-[12px] label-caps text-text-dim">{label}</dt>
    <dd class="text-[16px] font-semibold wrap-break-word">{@render value()}</dd>
  </div>
{/snippet}

{#snippet detectionCell()}
  {#if selected?.detectionSource === 'cameras'}
    <span class="inline-flex items-center gap-2"><VisionMark size={18} />Dartcade Vision</span>
  {:else if selected?.detectionSource === 'board-manager'}
    Autodarts
    {#if selected.ip}
      <a
        href={selected.bmUrl ?? `http://${selected.ip}`}
        target="_blank"
        rel="noopener noreferrer"
        class="flex w-fit items-center gap-[6px] font-mono text-[13px] font-normal text-text-muted! underline decoration-line-3
               underline-offset-4 transition-colors hover:text-accent! hover:decoration-accent"
      >
        {bmHost(selected)}{selected.bmVersion ? ` · ${fmtVersion(selected.bmVersion)}` : ''}<ExternalLink size={12} />
      </a>
    {/if}
  {:else}—{/if}
{/snippet}
{#snippet bridgeCell()}
  {#if selected}{bridgeLine(selected)}{/if}
{/snippet}
{#snippet latencyCell()}<Badge variant="soon">Soon</Badge>{/snippet}
{#snippet gamesCell()}{selected?.games ?? '—'}{/snippet}

<div class="flex grow flex-col gap-5 min-w-0">
  {#if installFor}
    <BridgeInstall
      detection={installFor}
      onpaired={(info: { boardId: string; name: string }) => {
        void onPaired(info)
        void push('/settings/boards')
      }}
      onpaircode={() => (pairOpen = true)}
    />
  {:else if !loaded}
    <LoadingBlock label="Loading your boards">
      {#snippet skeleton()}
        <div class="flex flex-col gap-5">
          <div class="flex flex-wrap items-center gap-[10px]">
            {#each ['w-36', 'w-44'] as w (w)}<Skeleton class="h-12 rounded-lg {w}" />{/each}
          </div>
          <Skeleton class="h-64 rounded-popover md:h-[293px]" />
          <div class="grid gap-5 lg:grid-cols-2">
            <Skeleton class="h-60 rounded-card" />
            <Skeleton class="h-60 rounded-card" />
          </div>
        </div>
      {/snippet}
    </LoadingBlock>
  {:else if boards.length === 0 && shared.length === 0}
    <BoardsEmpty
      onpair={(code: string) => {
        pairCode = code
        pairOpen = true
      }}
    />
  {:else}
    <BoardChips
      {boards}
      {shared}
      {selectedId}
      defaultId={$defaultBoard}
      {justPairedId}
      installHref={$visionOn ? hrefs.settings('boards', 'install') : null}
      onselect={(id: string) => (selectedId = id)}
      onpair={() => {
        pairOpen = true
      }}
    />

    {#if selected}
      <!-- The selected board: its state and name, Play, and the facts about it -->
      <section
        aria-label="Selected board"
        class="box-border p-[18px] md:p-6 rounded-popover bg-surface-panel border border-line flex flex-col gap-5"
      >
        <div class="flex flex-wrap items-end gap-x-5 gap-y-4">
          <div class="flex flex-col gap-2 min-w-0 flex-1">
            <span class="inline-flex items-center gap-2 text-[14px] font-semibold {dotText}">
              {@render statusDot()}
              {#if justPairedId === selected.id && !selected.online}
                Just paired · connecting cameras…
              {:else if !selected.online}
                Offline
              {:else if listening}
                Online · listening for throws
              {:else}
                Online · {bmLabel}
              {/if}
            </span>
            {#if editing}
              <!-- svelte-ignore a11y_autofocus -->
              <input
                bind:value={draftName}
                autofocus
                aria-label="Board name"
                onblur={saveName}
                onkeydown={e => {
                  if (e.key === 'Enter') void saveName()
                  else if (e.key === 'Escape') editing = false
                }}
                class="w-full box-border border-0 border-b border-line-3 outline-none
 font-display font-bold text-[36px] md:text-[52px] leading-[0.95] uppercase text-text"
              />
            {:else}
              <BoardTitle name={selected.name} />
            {/if}
          </div>
          <div class="flex gap-[10px] w-full sm:w-auto">
            <DefaultBoardButton boardId={selected.id} boardName={selected.name} />
            <button
              type="button"
              onclick={startEdit}
              aria-label="Rename board"
              class="size-[52px] shrink-0 flex items-center justify-center rounded-lg border border-line-3 bg-surface-panel
                     text-text cursor-pointer transition-colors hover:bg-surface-active"
            >
              <Pencil size={16} />
            </button>
          </div>
        </div>

        {#if !selected.online}
          <p class="px-[14px] py-3 rounded-lg bg-surface-inset text-[14px] leading-[1.45] text-ink-2">
            Bridge not reachable. Check that it is running on the computer next to the Board Manager. Settings below are saved and apply as
            soon as it is back.
          </p>
        {/if}

        <dl class="grid grid-cols-2 lg:grid-cols-4 gap-px bg-line border border-line rounded-lg overflow-hidden">
          {@render cell('Detection', detectionCell)}
          {@render cell('Bridge', bridgeCell)}
          {@render cell('Latency', latencyCell)}
          {@render cell('Games here', gamesCell)}
        </dl>

        {#if updateView.kind !== 'none'}
          <div class="flex flex-col gap-2 text-[14px]">
            {#if updateView.kind === 'busy'}
              <span class="flex items-center gap-2 text-text-muted" role="status">
                <Spinner />
                {updateView.text}
              </span>
            {:else if updateView.kind === 'done'}
              <span class="text-accent" role="status">{updateView.text}</span>
            {:else if updateView.kind === 'failed'}
              <span class="text-[13px] text-live-text" role="alert">{updateView.text}</span>
            {:else}
              <div class="flex flex-wrap justify-between items-center gap-3">
                <span class="text-text-muted">Bridge {updateView.version} is available</span>
                {#if updateView.canUpdate}
                  <button
                    type="button"
                    onclick={updateBridge}
                    disabled={busy !== null}
                    class="shrink-0 flex items-center gap-[6px] h-11 px-4 rounded-md text-[14px] font-semibold border border-line-3
 text-text cursor-pointer transition-colors hover:bg-surface-active
 disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    {#if busy === 'bridge-update'}<Spinner />{:else}<Download size={14} />{/if}
                    Update bridge
                  </button>
                {/if}
              </div>
              {#if !selected.bridgeUpdate.updatable}
                <span class="text-[13px] text-text-dim">Run the bridge's install command again on the board's computer to update it.</span>
              {/if}
              {#if updateView.error ?? updateRequestError}
                <span class="text-[13px] text-live-text" role="alert">{updateView.error ?? updateRequestError}</span>
              {/if}
            {/if}
          </div>
        {/if}

        {#if $visionOn && selected.online && selected.detectionSource === 'board-manager' && !selected.canSwitchSource}
          <VisionHint updateAvailable={updateView.kind === 'available' && updateView.canUpdate} />
        {/if}

        <!-- The board's own controls (not on the canvas; kept on the owner's call); a camera board's Calibrate opens its Calibration tab, behind boards.vision.enabled -->
        {#if selected.online && selected.detectionSource}
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-[10px]">
            {@render control('start', 'Start', isRunning, startIcon)}
            {@render control('stop', 'Stop', !isRunning, stopIcon)}
            {@render control('reset', 'Reset', false, resetIcon)}
            {#if selected.detectionSource === 'board-manager' || visionTabs}
              {@render control('calibrate', 'Calibrate', false, calibrateIcon)}
            {/if}
          </div>
        {/if}
      </section>

      {#if visionTabs}
        <Tabs.Root bind:value={tab} onValueChange={() => (calibrateAll = false)}>
          <Tabs.List aria-label="Board sections" class="flex items-center gap-6 border-b border-line-2">
            <Tabs.Trigger value="overview" variant="line" class="px-1">Overview</Tabs.Trigger>
            <Tabs.Trigger value="calibration" variant="line" class="px-1 inline-flex items-center gap-2">
              Calibration
              {#if moved.length}
                <span
                  class="h-[22px] px-2 inline-flex items-center gap-[5px] rounded-full bg-warn-soft border border-warn-line text-warn text-micro font-bold"
                >
                  <TriangleAlert size={12} />{moved.length} camera{moved.length === 1 ? '' : 's'}
                </span>
              {/if}
            </Tabs.Trigger>
            <span class="ml-auto hidden sm:flex items-center gap-2 text-small text-text-muted"
              ><VisionMark size={16} />Dartcade Vision board</span
            >
          </Tabs.List>
        </Tabs.Root>
      {/if}

      {#if visionTabs && tab === 'calibration'}
        <VisionPanel
          boardId={selected.id}
          boardName={selected.name}
          health={selected.cameraHealth}
          {calibrateAll}
          onclosecalibrate={() => (calibrateAll = false)}
        />
      {:else}
        <!-- Phones (Mobile-Boards) put Big screen and Game first: the columns dissolve and each card takes its order -->
        <div class="grid grid-cols-1 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-5 items-start">
          <div class="flex flex-col gap-5 min-w-0 max-md:contents">
            <SectionCard title="Cameras" icon={Camera} class="max-md:order-3">
              {#snippet aside()}
                <span class="text-label text-text-muted">{selected.online ? `${camsSending} / 3 sending` : 'No images'}</span>
                {#if visionTabs}
                  <button
                    type="button"
                    onclick={() => openCalibration(false)}
                    class="border-0 bg-transparent p-0 text-label font-semibold text-accent cursor-pointer">Calibration ›</button
                  >
                {/if}
              {/snippet}
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {#each [0, 1, 2] as camIndex (camIndex)}
                  <figure
                    class="relative aspect-4/3 sm:aspect-auto sm:h-[150px] rounded-lg overflow-hidden border border-line bg-surface-inset"
                  >
                    {#if selected.online}
                      {#if camOk[camIndex] === undefined}
                        <!-- Skeleton until the first frame loads (or fails) -->
                        <div
                          class="absolute inset-0 animate-skeleton motion-reduce:animate-skeleton-soft bg-line-2"
                          aria-hidden="true"
                        ></div>
                      {/if}
                      <img
                        src="/api/boards/{selected.id}/camera/{camIndex}/live?t={cameraTs}"
                        alt="Camera {camIndex + 1}"
                        class="absolute inset-0 size-full object-cover {camOk[camIndex] ? '' : 'invisible'}"
                        onload={() => {
                          camOk[camIndex] = true
                        }}
                        onerror={() => {
                          camOk[camIndex] = false
                        }}
                      />
                    {:else}
                      <span class="absolute inset-0 flex items-center justify-center font-mono text-[11px] tracking-widest text-text-dim"
                        >NO SIGNAL</span
                      >
                    {/if}
                    <figcaption
                      class="absolute left-[10px] bottom-[10px] flex items-center gap-[7px] px-[9px] py-1 rounded-chip
                           font-mono text-[11px] text-ink-2 {camOk[camIndex] ? 'bg-bg/75' : ''}"
                    >
                      CAM {camIndex + 1}
                      <span class="size-[7px] rounded-full {camOk[camIndex] ? 'bg-accent' : 'bg-line-strong'}"></span>
                    </figcaption>
                  </figure>
                {/each}
              </div>
              {#if $visionOn && selected.cameraHealth}<CameraHealthLine health={selected.cameraHealth} />{/if}
            </SectionCard>
            {#if $visionOn}
              <CameraSettingsCard board={selected} class="max-md:order-3" />
            {/if}

            <SectionCard title="Live events" icon={Activity} class="max-md:order-4">
              {#snippet aside()}
                {#if listening}
                  <span class="flex items-center gap-2 text-[14px] text-accent"
                    ><span class="size-2 rounded-full bg-accent"></span>Listening</span
                  >
                {:else}
                  <span class="flex items-center gap-2 text-[14px] {dotText}">
                    {@render statusDot()}
                    {bmLabel}
                  </span>
                {/if}
              {/snippet}
              <div
                bind:this={eventsEl}
                role="log"
                aria-live="polite"
                class="h-[236px] overflow-y-auto scrollbar-themed box-border px-4 py-[14px] rounded-lg
                     border border-line bg-bg-deep font-mono text-[13px] leading-[1.8]"
              >
                {#each events as ev, i (i)}
                  {@const seg = ev.data.dart?.segment}
                  <div class="flex gap-4 whitespace-nowrap">
                    <span class="text-line-strong">{fmtTime(ev.at)}</span>
                    <span class="flex-1">
                      {EVENT_VERB[ev.kind] ?? ev.kind}
                      {#if seg}<span class={seg.multiplier > 1 ? 'text-accent' : ''}>{seg.name}</span>{/if}
                    </span>
                    <span class="text-text-muted">{seg ? (ev.data.dart?.score ?? '') : ''}</span>
                  </div>
                {:else}
                  <span class="text-text-dim">
                    {selected.online ? 'Waiting for throws…' : 'Board offline. Throws show up here as soon as the bridge connects.'}
                  </span>
                {/each}
              </div>
            </SectionCard>

            {#if $lightsOn}
              {@const n = lightsCounts[selected.id]}
              <SectionCard title="Lights" icon={Lightbulb} class="max-md:order-5">
                {#snippet aside()}
                  {#if n}
                    <a
                      href={hrefs.settings('lights', `board=${selected.id}`)}
                      class="inline-flex items-center gap-1 text-[14px] font-semibold no-underline">Manage</a
                    >
                  {/if}
                {/snippet}
                {#if n === undefined}
                  <p class="text-[14px] text-text-muted">—</p>
                {:else if n === 0}
                  <p class="text-[14px] leading-[1.45] text-text-muted">
                    Light up the board with WLED: colours per player, a flash on 180s, a glow on checkouts.
                  </p>
                  <a
                    href={hrefs.settings('lights', `board=${selected.id}`)}
                    class="self-start h-11 px-4 inline-flex items-center rounded-md border border-line-3 text-text text-[14px]
                         font-semibold no-underline transition-colors hover:bg-surface-active">Add WLED lights</a
                  >
                {:else}
                  <p class="text-[15px]">{n} WLED device{n === 1 ? '' : 's'}</p>
                {/if}
              </SectionCard>
            {/if}
          </div>

          <div class="flex flex-col gap-5 min-w-0 max-md:contents">
            {#if $visionOn && selected.online && selected.canSwitchSource}
              <SourceCard board={selected} onchanged={refetchBoards} oncalibrate={() => openCalibration(true)} />
            {/if}
            <GameCard board={selected} onchanged={refetchBoards} class="max-md:order-2" />
            {#if $sharingOn}
              <SharingCard board={selected} class="max-md:order-6" />
            {/if}
            {#if $bigScreenOn}
              <BigScreenSetup board={selected} blocked={busy !== null} onchanged={refetchBoards} class="max-md:order-1" />
            {/if}
            {#if $detectionOn && (selected.detectionSource === 'cameras' || $bmCollectOn)}
              <DetectionCard board={selected} onchanged={refetchBoards} class="max-md:order-6" />
            {/if}
            {#if $channelsOn}
              <BridgeChannelCard board={selected} onchanged={refetchBoards} class="max-md:order-7" />
            {/if}
            <DiagnosticsCard board={selected} class="max-md:order-7" />
            <SectionCard title="Pairing" icon={Link2} class="max-md:order-8">
              <div class="flex flex-wrap items-center gap-4">
                <div class="flex flex-col gap-1 flex-1 min-w-[200px]">
                  <span class="text-[15px]">Paired {fmtDate(selected.createdAt)}</span>
                  <span class="text-[13.5px] leading-[1.45] text-text-muted">
                    Unpairing stops this bridge from sending throws to your account. Pair again any time with a new code.
                  </span>
                </div>
                <button
                  type="button"
                  onclick={() => {
                    confirmUnpair = true
                  }}
                  class="h-11 px-5 rounded-md border border-danger-line text-danger-text text-[15px]
 font-semibold cursor-pointer transition-colors hover:bg-surface-active"
                >
                  Unpair
                </button>
              </div>
              {#if unpairError}<ErrorText class="text-[13px]">{unpairError}</ErrorText>{/if}
            </SectionCard>
          </div>
        </div>
      {/if}
    {:else if selectedShared}
      <SharedBoardPanel
        board={selectedShared}
        onleft={() => {
          if ($defaultBoard === selectedShared.id) setDefaultBoard(null)
          void loadShared()
        }}
      />
    {/if}
  {/if}

  {#if confirmUnpair && selected}
    <ConfirmModal
      title="Unpair {selected.name}?"
      body="The bridge will be disconnected. You can pair it again later with a new code."
      confirmLabel="Unpair"
      cancelLabel="Cancel"
      danger
      onconfirm={unpair}
      oncancel={() => {
        confirmUnpair = false
      }}
    />
  {/if}

  {#if pairOpen}
    <PairBoardModal
      initialCode={pairCode}
      onclose={() => {
        pairOpen = false
        pairCode = ''
      }}
      onpaired={onPaired}
    />
  {/if}

  <!-- Success toast -->
  {#if toast}
    <Toast
      actionLabel="Play on it"
      onaction={() => {
        if (toast) selectedId = toast.boardId
        toast = null
      }}
      onclose={() => {
        toast = null
      }}
    >
      <span class="text-text font-semibold">{toast.name}</span> is paired. It shows as online once all cameras report in.
    </Toast>
  {/if}
  {#if $commandFailure}
    <Toast tone="error" onclose={commandFailure.dismiss}>{$commandFailure.value}</Toast>
  {/if}
</div>
