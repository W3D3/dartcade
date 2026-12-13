<script lang="ts">
  // One line of a thread (Chat, Chat-Phone, Lobby-Chat boards): your bubble on the right in lime,
  // theirs on the left with the avatar at the end of the run, a system line, or a card. Plain text
  // only: Svelte escapes it, new lines are kept by `whitespace-pre-wrap`, nothing is linked.
  import Avatar from '$lib/components/Avatar.svelte'
  import type { ChatMessage } from '$lib/api'
  import { enter } from '$lib/chat/motion'
  import { systemLine, timeOf } from '$lib/chat/view'
  import InviteCard from './InviteCard.svelte'
  import MatchCard from './MatchCard.svelte'

  let {
    message,
    mine,
    first,
    last,
    seen = false,
    group = false,
    myId,
    peerName = '',
    when = '',
    fresh = false,
  }: {
    message: ChatMessage
    mine: boolean
    first: boolean
    last: boolean
    /** Your newest line the friend read: "· Seen" after the time. */
    seen?: boolean
    /** A group chat: the sender's name above the first line of their run, and its own system lines. */
    group?: boolean
    myId: string
    /** A DM's friend: who joined, on an invite card. */
    peerName?: string
    /** The card's day ("Yesterday"). */
    when?: string
    /** Arrived while the thread was open: it slides in from its side (your own line already did, as the pending one). */
    fresh?: boolean
  } = $props()

  const sender = $derived(message.sender)
  const face = $derived(sender ? { avatar: sender.avatar, userId: sender.id } : null)
  const entrance = $derived(fresh ? (message.kind === 'system' ? enter('fade') : mine ? '' : enter('theirs')) : '')
  const tail = $derived(mine ? 'rounded-[18px_18px_6px_18px]' : 'rounded-[18px_18px_18px_6px]')
</script>

{#if message.kind === 'system'}
  <p class="text-center text-caption text-text-dim {entrance}">{systemLine(message, group ? 'group' : 'lobby')}</p>
{:else if message.kind === 'match' || message.kind === 'invite'}
  <div class="flex flex-col gap-1 {mine ? 'items-end' : 'items-start'} {entrance}">
    {#if message.removed}
      <p class="text-small italic text-text-dim">Message removed</p>
    {:else if message.kind === 'match' && message.data?.gameId}
      <MatchCard gameId={message.data.gameId} senderId={sender?.id ?? ''} {myId} {when} />
    {:else}
      <InviteCard {message} {myId} inviteeName={peerName} />
    {/if}
  </div>
{:else}
  <div class="flex items-end gap-[10px] {mine ? 'justify-end' : ''} {entrance}">
    {#if !mine}
      <span class="w-8 shrink-0 flex">
        {#if last && sender}<Avatar name={sender.name} {face} size={32} />{/if}
      </span>
    {/if}
    <div class="flex flex-col gap-[3px] max-w-[78%] min-w-0 {mine ? 'items-end' : 'items-start'}">
      {#if group && first && !mine && sender}<span class="px-1 text-caption font-semibold text-text-muted">{sender.name}</span>{/if}
      <div
        class="py-[9px] px-[14px] text-label md:text-body leading-[1.45] whitespace-pre-wrap wrap-break-word border
         {last ? tail : 'rounded-panel'}
         {message.removed
          ? 'italic text-text-dim bg-transparent border-line'
          : mine
            ? 'bg-accent-tint border-accent-line-strong'
            : 'bg-surface-row border-line'}"
      >
        {message.removed ? 'Message removed' : message.body}
      </div>
      {#if last}
        <span class="px-1 text-micro text-text-dim whitespace-nowrap">{timeOf(message.createdAt)}{seen ? ' · Seen' : ''}</span>
      {/if}
    </div>
  </div>
{/if}
