<script lang="ts">
  // The lobby chat from lg up: a button at the bottom right with the unread count, opening the chat
  // as a panel above it that floats over the lobby instead of taking a column. It opens only on a
  // click or #/lobby?panel=chat (a chat toast), never by itself, since open it covers the right
  // column's foot (the host's Start). Closed, the chat is off screen, so its lines count as unread
  // and toast like any other chat.
  import { tick } from 'svelte'
  import { querystring } from 'svelte-spa-router'
  import { MessagesSquare } from '@lucide/svelte'
  import type { Lobby } from '$lib/api/lobby-ws'
  import NavBadge from '$lib/components/NavBadge.svelte'
  import { chat } from '$lib/chat/store.svelte'
  import { readParam, setParam } from '$lib/urlState'
  import LobbyChat from './LobbyChat.svelte'

  let { lobby, viewerId }: { lobby: Lobby; viewerId: string | null } = $props()

  let open = $state(false)
  let bubble = $state<HTMLButtonElement | null>(null)
  let panel = $state<HTMLDivElement | null>(null)

  $effect(() => {
    void chat.openLobby(lobby.id)
  })
  $effect(() => {
    if (readParam($querystring, 'panel', ['chat'] as const, null) !== 'chat') return
    void setOpen(true)
    setParam('/lobby', $querystring, 'panel', null) // consumed, so the next toast opens it again
  })

  const unread = $derived(chat.chats.find(c => c.kind === 'lobby' && c.lobbyId === lobby.id)?.unread ?? 0)

  async function setOpen(on: boolean) {
    open = on
    await tick()
    if (on) panel?.querySelector('textarea')?.focus()
    else bubble?.focus()
  }
</script>

<div class="fixed bottom-6 right-6 z-40 flex flex-col items-end gap-3">
  {#if open}
    <div
      bind:this={panel}
      role="presentation"
      class="flex flex-col w-[400px] h-[min(560px,calc(100dvh-10rem))] overflow-hidden rounded-xl border border-line-chip shadow-2xl"
      onkeydown={e => {
        if (e.key === 'Escape' && !e.defaultPrevented) void setOpen(false)
      }}
    >
      <LobbyChat {lobby} {viewerId} onminimize={() => void setOpen(false)} />
    </div>
  {/if}
  <button
    bind:this={bubble}
    type="button"
    aria-expanded={open}
    aria-label="{open ? 'Hide' : 'Show'} lobby chat{unread > 0 ? `, ${unread} unread` : ''}"
    class="relative flex items-center gap-2 h-12 pl-4 pr-5 rounded-full border border-line-chip bg-surface-1 text-body font-semibold shadow-xl cursor-pointer hover:text-accent"
    onclick={() => void setOpen(!open)}
  >
    <MessagesSquare size={20} strokeWidth={1.8} class="text-accent" />
    Lobby chat
    {#if unread > 0 && !open}<NavBadge count={unread} label="" hidden class="absolute -top-1.5 -right-1.5" />{/if}
  </button>
</div>
