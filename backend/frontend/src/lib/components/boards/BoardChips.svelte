<script lang="ts">
  // The boards you can pick: one chip per board (its dot and state), your own first, then friends' boards
  // shared with you (marked Shared with the owner), the selected one outlined, and the dashed Pair board chip.
  import { Plus, Share2 } from '@lucide/svelte'
  import type { Board, SharedBoard } from '$lib/api'
  import { Badge } from '$lib/components/ui/badge/index.js'

  let {
    boards,
    shared = [],
    selectedId,
    defaultId = null,
    justPairedId,
    onselect,
    onpair,
    installHref = null,
  }: {
    boards: Board[]
    shared?: SharedBoard[]
    selectedId: string | null
    /** Your default board (lib/defaultBoard.ts), marked on its chip */
    defaultId?: string | null
    justPairedId: string | null
    onselect: (id: string) => void
    onpair: () => void
    /** With Dartcade Vision on, adding a board goes through the Install the bridge page, where the detection is chosen. */
    installHref?: string | null
  } = $props()

  const chip =
    'h-12 px-4 inline-flex items-center gap-[10px] rounded-lg text-text text-[15px] font-semibold cursor-pointer transition-colors'
</script>

<div class="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
  <span class="shrink-0 text-[12px] label-caps text-text-dim">{shared.length ? 'Boards' : 'Your boards'}</span>
  <div role="group" aria-label="Your boards" class="flex flex-wrap items-center gap-[10px]">
    {#each [...boards, ...shared] as board (board.id)}
      {@const active = board.id === selectedId}
      {@const owner = 'ownerName' in board ? board.ownerName : null}
      <button
        type="button"
        onclick={() => onselect(board.id)}
        aria-pressed={active}
        class="{chip} {active
          ? 'border-[1.5px] border-accent bg-card-active'
          : 'border border-line bg-surface-panel hover:bg-surface-active'}"
      >
        {#if board.online}
          <span class="size-2 shrink-0 rounded-full bg-accent"></span>
        {:else}
          <span class="size-2 shrink-0 rounded-full border-[1.5px] border-line-strong box-border"></span>
        {/if}
        <span class="truncate max-w-[40vw] sm:max-w-[240px]">{board.name}</span>
        {#if board.id === defaultId}<Badge variant="shared" class="text-accent border-accent/60">Default</Badge>{/if}
        {#if owner !== null}
          <span class="inline-flex items-center gap-1 text-small font-medium text-text-dim">
            <Share2 size={13} /><span class="sr-only">Shared by</span>{owner}<span class="sr-only"
              >, {board.online ? 'online' : 'offline'}</span
            >
          </span>
        {:else}
          <span class="text-[13px] font-medium {board.id === justPairedId ? 'text-accent' : 'text-text-dim'}">
            {board.id === justPairedId && !board.online ? 'Just paired' : board.online ? 'Online' : 'Offline'}
          </span>
        {/if}
      </button>
    {/each}
    {#if installHref}
      <a href={installHref} class="{chip} gap-2 border-[1.5px] border-dashed border-line-dashed no-underline hover:bg-surface-active">
        <Plus size={16} strokeWidth={2.4} />Add a board
      </a>
    {:else}
      <button type="button" onclick={onpair} class="{chip} gap-2 border-[1.5px] border-dashed border-line-dashed hover:bg-surface-active">
        <Plus size={16} strokeWidth={2.4} />Pair board
      </button>
    {/if}
  </div>
</div>
