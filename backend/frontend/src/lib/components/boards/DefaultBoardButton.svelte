<script lang="ts">
  // The selected board's Make default board button (your own or a shared one): a new lobby seats you
  // at your default board while it is online. On the default board it reads Default board and
  // clicking it clears the default; either way a toast says what changed, with Undo.
  import { Check, Star } from '@lucide/svelte'
  import { onDestroy } from 'svelte'
  import { Toast } from '$lib/components/ui/toast/index.js'
  import { defaultBoard, setDefaultBoard } from '$lib/defaultBoard'
  import { createToast } from '$lib/toast'

  let { boardId, boardName }: { boardId: string; boardName: string } = $props()

  const isDefault = $derived($defaultBoard === boardId)
  const changed = createToast<{ text: string; previous: string | null }>(6000)
  onDestroy(changed.dismiss)

  function toggle() {
    const previous = $defaultBoard
    const next = isDefault ? null : boardId
    setDefaultBoard(next)
    changed.show({
      previous,
      text: next
        ? `${boardName} is your default board. New lobbies seat you at it while it's online.`
        : `${boardName} is no longer your default board.`,
    })
  }
</script>

<button
  type="button"
  onclick={toggle}
  aria-pressed={isDefault}
  title={isDefault ? 'Click to stop using it as your default board' : undefined}
  class="grow sm:grow-0 h-[52px] px-5 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-body-lg
         font-semibold cursor-pointer transition-colors {isDefault
    ? 'border-[1.5px] border-accent bg-card-active text-accent hover:bg-surface-active'
    : 'border-0 bg-text text-accent-fg hover:opacity-90'}"
>
  {#if isDefault}<Check size={18} strokeWidth={2.6} />Default board{:else}<Star size={16} />Make default board{/if}
</button>

{#if $changed}
  {@const { previous } = $changed.value}
  <Toast
    actionLabel="Undo"
    onaction={() => {
      setDefaultBoard(previous)
      changed.dismiss()
    }}
    onclose={changed.dismiss}>{$changed.value.text}</Toast
  >
{/if}
