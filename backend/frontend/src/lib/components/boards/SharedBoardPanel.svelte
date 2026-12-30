<script lang="ts">
  // A friend's board shared with you (boards.sharing.enabled), selected on the Boards page: the same
  // panel as your own board's, with what the server lets you do. You pick it for a game and leave the
  // share; Start, Stop, Reset and Calibrate work only while you play at it (findControllableBoard,
  // read from the status poll's 403), a camera board's calibration stays the owner's, and every other
  // card (cameras, live events, lights, game, big screen, detection, bridge, pairing) is the owner's
  // and is not shown.
  import { Pencil, Play, RotateCcw, Share2, Square, Sun } from '@lucide/svelte'
  import { onDestroy } from 'svelte'
  import { push } from 'svelte-spa-router'
  import { api, runBoardAction, type BoardAction, type BoardStatus, type SharedBoard } from '$lib/api'
  import { currentUser } from '$lib/auth'
  import { DOT_TEXT, bmDotColor, boardStatusOf, polledStatus } from '$lib/boardStatus'
  import { Badge } from '$lib/components/ui/badge/index.js'
  import { Spinner } from '$lib/components/ui/spinner'
  import { Toast } from '$lib/components/ui/toast/index.js'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { createToast } from '$lib/toast'
  import BoardStatusDot from '../BoardStatusDot.svelte'
  import NotAllowed from './NotAllowed.svelte'
  import SectionCard from './SectionCard.svelte'
  import BoardTitle from './BoardTitle.svelte'
  import VisionMark from './VisionMark.svelte'

  let { board, onleft }: { board: SharedBoard; onleft: () => void } = $props()

  const owner = $derived(board.ownerName)
  let polled = $state<BoardStatus | null>(null)
  // The status poll answers 403 unless you play at the board right now
  let playing = $state(false)
  let busy = $state<BoardAction | null>(null)

  async function poll(id: string) {
    const res = await api.GET('/api/boards/{id}/status', { params: { path: { id } } }).catch(() => null)
    if (!res || id !== board.id) return
    playing = res.response.status !== 403
    polled = polledStatus(res.data, res.response.status)
  }

  $effect(() => {
    const id = board.id
    polled = null
    playing = false
    if (!board.online) return
    void poll(id)
    const timer = setInterval(() => void poll(id), 3000)
    return () => clearInterval(timer)
  })

  const status = $derived(boardStatusOf(board, polled))
  const running = $derived(status?.running === true)
  const dotText = $derived(DOT_TEXT[bmDotColor(status?.status ?? null, board.online)])

  const failure = createToast<string>(6000)
  onDestroy(failure.dismiss)

  async function run(action: BoardAction) {
    busy = action
    const failed = await runBoardAction(board, action)
    if (failed) failure.show(failed)
    busy = null
    void poll(board.id)
  }

  // Why a command is off, or null when it may run
  function blockedBy(action: BoardAction): string | null {
    if (action === 'calibrate' && board.detectionSource === 'cameras') return `Only ${owner} can calibrate this board's cameras.`
    if (!playing) return `You can run ${owner}'s board while you play at it.`
    return null
  }

  let leaveError = $state('')
  async function leave() {
    const userId = $currentUser?.id
    if (!userId) return
    leaveError = ''
    const { response } = await api
      .DELETE('/api/boards/{id}/shares/{userId}', { params: { path: { id: board.id, userId } } })
      .catch(() => ({ response: undefined }))
    if (response?.ok) onleft()
    else leaveError = `Couldn't leave ${board.name}. Try again.`
  }

  const controls: { action: BoardAction; label: string; icon: typeof Play }[] = [
    { action: 'start', label: 'Start', icon: Play },
    { action: 'stop', label: 'Stop', icon: Square },
    { action: 'reset', label: 'Reset', icon: RotateCcw },
    { action: 'calibrate', label: 'Calibrate', icon: Sun },
  ]
  const idle = (action: BoardAction) => (action === 'start' && running) || (action === 'stop' && !running)
</script>

<!-- `locked`: NotAllowed's trigger props, for a command the server refuses you -->
{#snippet button(action: BoardAction, label: string, Icon: typeof Play, disabled: boolean, locked?: Record<string, unknown>)}
  <button
    type="button"
    onclick={() => run(action)}
    {disabled}
    {...locked}
    class="w-full flex items-center justify-center gap-[6px] h-11 rounded-md text-label font-semibold
 border border-line-3 cursor-pointer transition-colors text-text hover:bg-surface-active
 disabled:opacity-35 disabled:cursor-not-allowed aria-disabled:opacity-35 aria-disabled:cursor-not-allowed aria-disabled:hover:bg-transparent"
  >
    {#if busy === action}<Spinner />{:else}<Icon size={14} fill={action === 'start' || action === 'stop' ? 'currentColor' : 'none'} />{/if}
    {label}
  </button>
{/snippet}

<section
  aria-label="Selected board"
  class="box-border p-[18px] md:p-6 rounded-popover bg-surface-panel border border-line flex flex-col gap-5"
>
  <div class="flex flex-wrap items-end gap-x-5 gap-y-4">
    <div class="flex flex-col gap-2 min-w-0 flex-1">
      <span class="inline-flex flex-wrap items-center gap-2 text-label font-semibold {dotText}">
        <BoardStatusDot status={status?.status ?? null} online={board.online} />
        {#if !board.online}Offline{:else if running}Online · listening for throws{:else if status}Online · {status.status}{:else}Online{/if}
        <Badge variant="shared"><Share2 size={12} />Shared by {owner}</Badge>
      </span>
      <BoardTitle name={board.name} />
    </div>
    <div class="flex gap-[10px] w-full sm:w-auto">
      <button
        type="button"
        onclick={() => push(`/?board=${board.id}`)}
        class="grow sm:grow-0 h-[52px] px-5 whitespace-nowrap rounded-lg border-0 bg-text text-accent-fg text-[16px]
 font-semibold cursor-pointer transition-opacity hover:opacity-90"
      >
        Play on this board
      </button>
      <NotAllowed reason="Only {owner} can rename this board.">
        {#snippet children(props: Record<string, unknown>)}
          <button
            type="button"
            {...props}
            aria-label="Rename board"
            class="size-[52px] shrink-0 flex items-center justify-center rounded-lg border border-line-3 bg-surface-panel
                   text-text opacity-35 cursor-not-allowed"
          >
            <Pencil size={16} />
          </button>
        {/snippet}
      </NotAllowed>
    </div>
  </div>

  {#if !board.online}
    <p class="px-[14px] py-3 rounded-lg bg-surface-inset text-label leading-[1.45] text-ink-2">
      {owner}'s bridge is not connected. The board is back here as soon as it is.
    </p>
  {/if}

  <dl class="grid grid-cols-2 gap-px bg-line border border-line rounded-lg overflow-hidden">
    <div class="bg-surface-1 px-4 py-[14px] flex flex-col gap-[6px] min-w-0">
      <dt class="text-caption label-caps text-text-dim">Detection</dt>
      <dd class="text-body-lg font-semibold wrap-break-word">
        {#if board.detectionSource === 'cameras'}
          <span class="inline-flex items-center gap-2"><VisionMark size={18} />Dartcade Vision</span>
        {:else if board.detectionSource === 'board-manager'}Autodarts{:else}—{/if}
      </dd>
    </div>
    <div class="bg-surface-1 px-4 py-[14px] flex flex-col gap-[6px] min-w-0">
      <dt class="text-caption label-caps text-text-dim">Owner</dt>
      <dd class="text-body-lg font-semibold truncate">{owner}</dd>
    </div>
  </dl>

  {#if board.online && board.detectionSource}
    <div class="flex flex-col gap-2">
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-[10px]">
        {#each controls as c (c.action)}
          {@const reason = blockedBy(c.action)}
          {#if reason}
            <NotAllowed {reason}>
              {#snippet children(props: Record<string, unknown>)}{@render button(c.action, c.label, c.icon, false, props)}{/snippet}
            </NotAllowed>
          {:else}
            {@render button(c.action, c.label, c.icon, busy !== null || idle(c.action))}
          {/if}
        {/each}
      </div>
      {#if !playing}
        <p class="text-small text-text-dim">Start, Stop, Reset and Calibrate work while you play at {owner}'s board.</p>
      {/if}
    </div>
  {/if}
</section>

<SectionCard title="Shared with you" icon={Share2}>
  <div class="flex flex-wrap items-center gap-4">
    <p class="flex-1 min-w-[200px] text-label leading-[1.45] text-text-muted">
      {owner} shared this board with you. Pick it for your seat in a lobby. Its name, cameras, lights, game settings, big screen and pairing stay
      {owner}'s.
    </p>
    <button
      type="button"
      onclick={leave}
      class="h-11 px-5 rounded-md border border-danger-line text-danger-text text-body font-semibold cursor-pointer transition-colors
             hover:bg-surface-active"
    >
      Leave
    </button>
  </div>
  {#if leaveError}<ErrorText class="text-small">{leaveError}</ErrorText>{/if}
</SectionCard>

{#if $failure}
  <Toast tone="error" onclose={failure.dismiss}>{$failure.value}</Toast>
{/if}
