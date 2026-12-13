<script lang="ts">
  // One chat in the list (Chat, Chat-Drawer boards): the lobby chat's tile, a group's faces or the
  // friend's avatar with their presence ring, the name, the time, the last line (or typing…) and the unread count.
  import { fade, scale } from 'svelte/transition'
  import { ms } from '$lib/chat/motion'
  import { MessagesSquare } from '@lucide/svelte'
  import Avatar from '$lib/components/Avatar.svelte'
  import StatusRing from '$lib/components/friends/StatusRing.svelte'
  import type { ChatSummary } from '$lib/api'
  import type { DotKind } from '$lib/friends/view'
  import { listTime, preview } from '$lib/chat/view'
  import GroupMark from './GroupMark.svelte'

  let {
    chat,
    myId,
    href,
    selected = false,
    presence,
    typing,
    now,
    onclick,
  }: {
    chat: ChatSummary
    myId: string
    href: string
    selected?: boolean
    /** The friend's presence ring; none for a lobby, or someone no longer a friend. */
    presence: DotKind | null
    typing: string | null
    now: Date
    onclick?: (e: MouseEvent) => void
  } = $props()

  const unread = $derived(chat.muted ? 0 : chat.unread)
  const label = $derived(`${chat.title}${unread > 0 ? `, ${unread} unread` : ''}${chat.muted ? ', muted' : ''}`)
</script>

<a
  {href}
  {onclick}
  aria-label={label}
  aria-current={selected ? 'page' : undefined}
  class="flex items-center gap-[10px] min-h-16 pr-[10px] pl-[6px] rounded-xl text-text no-underline hover:bg-surface-active hover:text-text motion-safe:transition-colors
   {selected ? 'bg-surface-paused' : ''}"
>
  {#if chat.kind === 'lobby'}
    <span
      class="ml-1 size-11 shrink-0 rounded-xl bg-accent-tint border-[1.5px] border-accent-line flex items-center justify-center text-accent"
      ><MessagesSquare size={20} strokeWidth={1.8} /></span
    >
  {:else if chat.kind === 'group'}
    <span class="m-1 flex"><GroupMark members={chat.members ?? []} {myId} size={36} /></span>
  {:else}
    <span class="relative shrink-0 flex m-1">
      <Avatar name={chat.title} face={chat.peer ? { avatar: chat.peer.avatar, userId: chat.peer.id } : null} size={36} />
      {#if presence}<StatusRing kind={presence} />{/if}
    </span>
  {/if}
  <span class="flex flex-col gap-[2px] min-w-0 grow">
    <span class="flex items-center gap-[6px]">
      <span class="text-body truncate {unread > 0 || chat.kind === 'lobby' ? 'font-bold' : 'font-semibold'}">{chat.title}</span>
      {#if chat.kind === 'lobby'}<span class="text-micro font-bold tracking-cta text-accent shrink-0">LOBBY CHAT</span>{/if}
      {#if chat.last}
        <span class="ml-auto shrink-0 text-caption {unread > 0 ? 'text-text' : 'text-text-dim'}">{listTime(chat.last.createdAt, now)}</span>
      {/if}
    </span>
    <span class="flex items-center gap-2">
      {#if typing}
        <span class="grow min-w-0 truncate text-small italic text-accent">typing…</span>
      {:else}
        <span class="grow min-w-0 truncate text-small {unread > 0 ? 'text-text' : 'text-text-muted'}">{preview(chat, myId)}</span>
      {/if}
      {#if unread > 0}
        <span
          aria-hidden="true"
          in:scale={{ duration: ms(150), start: 0.6 }}
          out:fade={{ duration: ms(150) }}
          class="min-w-5 h-5 box-border px-[6px] rounded-full bg-live text-white text-caption font-bold flex items-center justify-center"
          >{unread}</span
        >
      {/if}
    </span>
  </span>
</a>
