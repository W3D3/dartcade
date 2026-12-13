<script lang="ts">
  // Share (a game's details, a leg, a history row, the win screen): opens ShareDialog. Shown only
  // with friends' chat on; the caller shows it only for a finished, valid game the viewer played.
  import { Share2 } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { flag } from '$lib/flags'
  import ShareDialog from './ShareDialog.svelte'

  let {
    gameId,
    leg,
    label = 'Share',
    icon = false,
    class: cls = '',
  }: {
    gameId: string
    leg?: number
    label?: string
    /** Only the icon (a history row), named by `label`. */
    icon?: boolean
    class?: string
  } = $props()

  const on = flag('chat.friends.enabled')
  let open = $state(false)
</script>

{#if $on}
  {#if icon}
    <button
      type="button"
      aria-label={label}
      title={label}
      onclick={() => (open = true)}
      class="size-9 flex items-center justify-center rounded-md border-0 bg-transparent text-text-muted cursor-pointer hover:text-text hover:bg-surface-row {cls}"
      ><Share2 size={16} /></button
    >
  {:else}
    <Button variant="outline" size="md" class={cls} onclick={() => (open = true)}><Share2 size={16} />{label}</Button>
  {/if}
  <!-- A History row's cell lets only its buttons and links take clicks (DataTable's overLink); the dialog renders in place -->
  {#if open}<div class="pointer-events-auto"><ShareDialog {gameId} {leg} onclose={() => (open = false)} /></div>{/if}
{/if}
