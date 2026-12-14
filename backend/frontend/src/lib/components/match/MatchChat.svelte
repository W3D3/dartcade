<script lang="ts">
  // Chat during a match (Match-Chat, Match-Chat-Phone boards): the Chat button with what is new,
  // closed by default. Open, a small panel with the last lines, one-tap reactions and the box; it
  // closes by itself after 10 s without typing, and darts keep counting meanwhile. It opens over
  // the player cards, never over the board or the correction picker. While it is closed a new line
  // shows for a moment: a pill under the header, on a phone a strip there with two reactions and
  // Reply… (at the top, not the bottom of the artboard, where it would cover the dart slots).
  // No sound in a match.
  import { MessageSquare, X, Bell, BellOff } from '@lucide/svelte'
  import { onDestroy } from 'svelte'
  import Avatar from '$lib/components/Avatar.svelte'
  import ChatComposer from '$lib/components/chat/ChatComposer.svelte'
  import PendingLine from '$lib/components/chat/PendingLine.svelte'
  import type { ChatMessage } from '$lib/api'
  import { Arrivals } from '$lib/chat/arrivals.svelte'
  import { enter } from '$lib/chat/motion'
  import { chat } from '$lib/chat/store.svelte'
  import { MATCH_REACTIONS, lineOf, timeOf } from '$lib/chat/view'
  import { me } from '$lib/lobby/sockets'

  let { sessionId, players, compact = false }: { sessionId: string; players: number; compact?: boolean } = $props()

  // How long the panel stays open without typing, and how long a new line shows while it is closed
  const IDLE_MS = 10_000
  const PEEK_MS = 6_000

  let chatId = $state<string | null>(null)
  // One game's chat at a time: a rematch (new session) or leaving the screen drops the old one
  $effect(() => {
    const id = sessionId
    let opened: string | null = null
    void chat.openGame(id).then(s => {
      if (s && sessionId === id) chatId = opened = s.id
      else if (s) chat.closeGame(s.id)
    })
    return () => {
      if (opened !== null) chat.closeGame(opened)
      chatId = null
    }
  })

  const arrivals = new Arrivals()
  let open = $state(false)
  let idle: ReturnType<typeof setTimeout> | undefined
  function keepOpen() {
    clearTimeout(idle)
    idle = setTimeout(() => (open = false), IDLE_MS)
  }
  function toggle() {
    open = !open
    peek = null
    if (open) keepOpen()
    else clearTimeout(idle)
  }

  // Open: on screen, so its lines are read and never toast
  $effect(() => {
    const id = chatId
    if (!open || id === null) return
    chat.show(id)
    void arrivals.follow(id, () => chatId === id)
    return () => {
      chat.hide(id)
    }
  })

  const summary = $derived(chatId === null ? undefined : chat.chat(chatId))
  const thread = $derived(chatId === null ? undefined : chat.threads[chatId])
  const lines = $derived((thread?.messages ?? []).filter(m => m.kind === 'text').slice(-4))
  const unread = $derived(summary && !summary.muted ? summary.unread : 0)

  // A new line from someone else while the panel is closed shows for a moment
  let peek = $state<ChatMessage | null>(null)
  let peekTimer: ReturnType<typeof setTimeout> | undefined
  // The store holds the last push: the one there when this mounted is old news
  let first = true
  onDestroy(
    me.chat.subscribe(push => {
      if (first) {
        first = false
        return
      }
      if (push?.type !== 'chat.message' || push.message.chatId !== chatId || open) return
      if (push.message.sender?.id === chat.myId || summary?.muted) return
      peek = push.message
      clearTimeout(peekTimer)
      peekTimer = setTimeout(() => (peek = null), PEEK_MS)
    }),
  )
  onDestroy(() => {
    clearTimeout(idle)
    clearTimeout(peekTimer)
  })

  function typed(id: string) {
    chat.typed(id)
    keepOpen()
  }

  function send(text: string) {
    if (chatId === null) return
    void chat.send(chatId, text)
    peek = null
    if (open) keepOpen()
  }
</script>

{#if summary}
  <button
    type="button"
    aria-label={unread > 0 ? `Match chat: ${unread} new` : 'Match chat'}
    aria-expanded={open}
    title="Chat"
    onclick={toggle}
    class="relative shrink-0 flex items-center justify-center gap-2 rounded-md border font-semibold cursor-pointer
     {compact ? 'size-10' : 'h-11 px-[14px] text-label'}
     {open ? 'border-accent-line-strong bg-accent-tint text-accent' : 'border-line-strong bg-transparent text-ink-2 hover:text-text'}"
  >
    <MessageSquare size={18} strokeWidth={1.8} />{#if !compact}Chat{/if}
    {#if unread > 0}
      <span
        aria-hidden="true"
        class="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] box-border px-[5px] rounded-full bg-live text-white border-2 border-surface-1 text-micro font-bold leading-[14px] text-center"
        >{unread}</span
      >
    {/if}
  </button>

  {#if open && chatId !== null}
    {@const id = chatId}
    <div
      role="dialog"
      aria-label="Match chat"
      tabindex="-1"
      onkeydown={e => {
        if (e.key === 'Escape') toggle()
      }}
      onpointerdown={keepOpen}
      class="chat-in fixed z-40 flex flex-col rounded-popover bg-surface-panel border border-line-chip shadow-[0_24px_60px_rgba(0,0,0,.6)]
       {compact ? 'inset-x-2 top-16' : 'top-[76px] left-7 w-[380px]'}"
    >
      <header class="flex items-center gap-2 pt-[14px] pb-[10px] pl-4 pr-[14px]">
        <span class="grow text-body font-semibold">Match chat <span class="font-normal text-text-muted">· {players} players</span></span>
        <button
          type="button"
          aria-label={summary.muted ? 'Unmute match chat' : 'Mute match chat'}
          aria-pressed={summary.muted}
          onclick={() => void chat.mute(id, !summary.muted)}
          class="size-[34px] flex items-center justify-center rounded-key border border-line-chip bg-transparent text-ink-2 cursor-pointer"
        >
          {#if summary.muted}<BellOff size={16} />{:else}<Bell size={16} />{/if}
        </button>
        <button
          type="button"
          aria-label="Close chat"
          onclick={toggle}
          class="size-[34px] flex items-center justify-center rounded-key border-0 bg-transparent text-text-muted cursor-pointer hover:text-text"
          ><X size={18} /></button
        >
      </header>
      <div
        role="log"
        aria-live="polite"
        aria-label="Messages"
        class="flex flex-col gap-2 px-[14px] pt-1 pb-3 border-b border-surface-paused"
      >
        {#each lines as m (m.id)}
          {@const mine = m.sender?.id === chat.myId}
          <div class="flex items-end gap-[10px] {mine ? 'justify-end' : ''} {arrivals.fresh(m) && !mine ? enter('theirs') : ''}">
            {#if !mine && m.sender}<Avatar name={m.sender.name} face={{ avatar: m.sender.avatar, userId: m.sender.id }} size={26} />{/if}
            <div class="flex flex-col gap-[3px] max-w-[78%] {mine ? 'items-end' : 'items-start'}">
              <div
                class="py-2 px-[14px] text-label leading-[1.45] whitespace-pre-wrap wrap-break-word border
                 {mine
                  ? 'rounded-[18px_18px_6px_18px] bg-accent-tint border-accent-line-strong'
                  : 'rounded-[18px_18px_18px_6px] bg-surface-row border-line'}"
              >
                {lineOf(m)}
              </div>
              <span class="px-1 text-micro text-text-dim">{mine ? '' : `${m.sender?.name ?? ''} · `}{timeOf(m.createdAt)}</span>
            </div>
          </div>
        {:else}
          <p class="text-small text-text-muted">No messages yet.</p>
        {/each}
        {#each thread?.pending ?? [] as p (p.clientId)}
          <PendingLine pending={p} onretry={() => void chat.retry(id, p.clientId)} ondiscard={() => chat.discard(id, p.clientId)} />
        {/each}
      </div>
      <p class="px-4 pt-3 text-caption font-semibold tracking-wordmark uppercase text-text-dim">Quick reactions · one tap</p>
      <ChatComposer label="Message" replies={MATCH_REACTIONS} onsend={send} ontyping={() => typed(id)} />
      <p class="px-4 pb-3 text-caption text-text-dim">
        Darts keep counting while chat is open. It closes by itself after 10 s without typing.
      </p>
    </div>
  {:else if peek}
    {@const m = peek}
    {#if compact}
      <div
        role="status"
        class="chat-in fixed z-40 inset-x-2 top-16 flex flex-col gap-2 p-3 rounded-popover bg-surface-panel border border-line-chip shadow-[0_24px_60px_rgba(0,0,0,.6)]"
      >
        <div class="flex items-start gap-2">
          {#if m.sender}<Avatar name={m.sender.name} face={{ avatar: m.sender.avatar, userId: m.sender.id }} size={28} />{/if}
          <div class="grow min-w-0">
            <span class="text-small font-semibold">{m.sender?.name}</span> <span class="text-caption text-text-dim">· now</span>
            <p class="text-label wrap-break-word">{lineOf(m)}</p>
          </div>
          <button
            type="button"
            aria-label="Dismiss"
            onclick={() => (peek = null)}
            class="size-8 flex items-center justify-center border-0 bg-transparent text-text-muted cursor-pointer"><X size={16} /></button
          >
        </div>
        <div class="flex gap-[6px]">
          {#each MATCH_REACTIONS.slice(0, 2) as r (r)}
            <button
              type="button"
              onclick={() => send(r)}
              class="h-[30px] px-3 rounded-full border border-line-chip bg-surface-1 text-ink-2 text-caption font-semibold cursor-pointer"
              >{r}</button
            >
          {/each}
          <button
            type="button"
            onclick={toggle}
            class="h-[30px] px-3 rounded-full border border-line-chip bg-surface-1 text-accent text-caption font-semibold cursor-pointer"
            >Reply…</button
          >
        </div>
      </div>
    {:else}
      <div
        role="status"
        class="chat-in fixed z-40 top-[76px] left-7 max-w-[380px] flex items-center gap-[6px] h-[30px] px-3 rounded-[15px_15px_15px_4px] bg-accent-tint border border-accent-line-strong text-accent text-small font-bold shadow-[0_8px_20px_rgba(0,0,0,.4)]"
      >
        <span class="text-ink-2 font-semibold">{m.sender?.name}</span>
        <span class="truncate">{lineOf(m)}</span>
      </div>
    {/if}
  {/if}
{/if}

<style>
  @keyframes chat-in {
    from {
      opacity: 0;
      transform: translateY(-8px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  .chat-in {
    animation: chat-in 0.25s ease-out both;
  }
  @media (prefers-reduced-motion: reduce) {
    .chat-in {
      animation: none;
    }
  }
</style>
