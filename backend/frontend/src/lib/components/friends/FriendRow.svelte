<script lang="ts">
  // One friend on the Friends list: the player row plus the action (In your lobby / Join / Invite to
  // lobby / Invited), Watch and the ⋯ menu. Phones say "Invite" and "In lobby".
  import { Check, Eye } from '@lucide/svelte'
  import type { Friend } from '$lib/api/lobby-ws'
  import { Button } from '$lib/components/ui/button/index.js'
  import FriendMenu from './FriendMenu.svelte'
  import PlayerRow from './PlayerRow.svelte'
  import { push } from 'svelte-spa-router'
  import { flag } from '$lib/flags'
  import { watchPath, type RowAction } from '$lib/friends/view'

  let {
    friend,
    action,
    busy,
    oninvite,
    onjoin,
    onremove,
  }: {
    friend: Friend
    action: RowAction
    busy: boolean
    oninvite: () => void
    onjoin: () => void
    onremove: () => void
  } = $props()
  const watchOn = flag('watch.enabled')
  const watch = $derived(watchPath(friend.status, $watchOn))
</script>

<PlayerRow {friend}>
  {#snippet actions()}
    {#if action === 'in-lobby'}
      <span
        class="shrink-0 h-[26px] md:h-[30px] px-2 md:px-[10px] box-border flex items-center rounded-full md:bg-surface-active border border-accent-line text-accent text-[11px] md:text-[12px] font-semibold"
      >
        <span class="md:hidden">In lobby</span><span class="hidden md:inline">In your lobby</span>
      </span>
    {:else if action === 'join'}
      <Button variant="accent" disabled={busy} onclick={onjoin} class="relative shrink-0 h-9 px-[14px] rounded-key text-[14px]">Join</Button
      >
    {:else if action === 'invite'}
      <Button
        variant="outline"
        disabled={busy}
        onclick={oninvite}
        class="relative shrink-0 h-9 px-3 md:px-[14px] rounded-key border-line-strong text-[13px] md:text-[14px] font-semibold"
      >
        <span class="md:hidden">Invite</span><span class="hidden md:inline">Invite to lobby</span>
      </Button>
    {:else if action === 'invited'}
      <span
        class="shrink-0 h-9 px-2 md:px-3 flex items-center gap-1 md:gap-[6px] rounded-key md:bg-surface-paused text-ink-2 text-[13px] md:text-[14px]"
      >
        <Check size={16} strokeWidth={3} class="text-accent" />Invited
      </span>
    {/if}
    {#if watch}
      <Button
        variant="outline"
        onclick={() => void push(watch)}
        aria-label="Watch {friend.name}"
        class="relative shrink-0 h-9 px-3 md:px-[14px] rounded-key border-line-strong text-[13px] md:text-[14px] font-semibold"
        ><Eye size={15} />Watch</Button
      >
    {/if}
    <FriendMenu name={friend.name} id={friend.id} {onremove} />
  {/snippet}
</PlayerRow>
