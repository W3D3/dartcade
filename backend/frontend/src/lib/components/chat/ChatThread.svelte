<script lang="ts">
  // An open DM (Chat page's right column, Chat-Phone, Chat-Drawer-Open): the friend and what they
  // do, Invite to your lobby, More (profile, mute, block, report), the lines, typing, and the box.
  // While it is shown its new lines are read at once and never toast.
  import { ChevronLeft, UserPlus, X } from '@lucide/svelte'
  import Avatar from '$lib/components/Avatar.svelte'
  import StatusRing from '$lib/components/friends/StatusRing.svelte'
  import { chat } from '$lib/chat/store.svelte'
  import { DM_REPLIES, dayLabel, seenId, threadItems, timeOf } from '$lib/chat/view'
  import { createFriendActions } from '$lib/friends/controller.svelte'
  import { rowAction, statusLine } from '$lib/friends/view'
  import { me } from '$lib/lobby/sockets'
  import { untrack } from 'svelte'
  import ChatComposer from './ChatComposer.svelte'
  import ChatMenu from './ChatMenu.svelte'
  import ChatMessageItem from './ChatMessageItem.svelte'
  import TypingBubble from './TypingBubble.svelte'

  let {
    chatId,
    variant = 'page',
    now,
    onback,
    onclose,
  }: {
    chatId: string
    /** page: the Chats page's column; phone: full screen with Back; drawer: inside the friends drawer. */
    variant?: 'page' | 'phone' | 'drawer'
    now: Date
    onback?: () => void
    onclose?: () => void
  } = $props()

  const summary = $derived(chat.chat(chatId))
  const thread = $derived(chat.threads[chatId])
  const myId = $derived(chat.myId ?? '')
  const peer = $derived(summary?.peer ?? null)
  const friend = $derived(peer ? ($me?.friends?.friends.find(f => f.id === peer.id) ?? null) : null)
  const status = $derived(friend ? statusLine(friend) : null)
  const myLobbyId = $derived($me?.lobby?.id ?? null)
  const actions = createFriendActions(() => myLobbyId)
  const canInvite = $derived(friend !== null && rowAction(friend, myLobbyId !== null) === 'invite')
  const items = $derived(thread ? threadItems(thread.messages, myId, now) : [])
  const seen = $derived(thread && summary ? seenId(thread.messages, myId, summary.peerReadId) : null)
  const typing = $derived(chat.typingIn(chatId))
  const disabled = $derived(
    summary && !summary.canSend ? `You can't message ${summary.title} right now. Only friends can message each other.` : null,
  )

  let log = $state<HTMLDivElement | null>(null)
  let pinned = true

  // On screen: its lines are read at once and never toast. Follows chatId, as the page keeps this
  // component when you pick another chat
  $effect(() => {
    const id = chatId
    pinned = true
    // untrack: reading the list here would make this effect re-run on its own write
    chat.visible = [...untrack(() => chat.visible), id]
    return () => {
      chat.visible = chat.visible.filter(v => v !== id)
    }
  })

  $effect(() => {
    void chat.ensureThread(chatId).then(() => chat.read(chatId))
  })

  // Stays at the newest line as lines arrive, unless you scrolled up to read
  // Stays at the newest line whenever the lines grow (a new one, a card that loaded late), unless
  // you scrolled up to read
  let content = $state<HTMLDivElement | null>(null)
  $effect(() => {
    if (!content || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (pinned) log?.scrollTo({ top: log.scrollHeight })
    })
    observer.observe(content)
    return () => observer.disconnect()
  })

  function onscroll() {
    if (!log) return
    pinned = log.scrollHeight - log.scrollTop - log.clientHeight < 48
    if (log.scrollTop < 40) void chat.older(chatId)
  }

  const STATUS_TONE = { ink: 'text-text-muted', playing: 'text-live-text', muted: 'text-text-dim' } as const
  const iconBtn =
    'size-10 shrink-0 flex items-center justify-center rounded-[10px] border border-line-chip bg-transparent text-ink-2 cursor-pointer hover:text-text'
</script>

{#if summary}
  <section aria-label="Chat with {summary.title}" class="flex flex-col min-h-0 h-full">
    <header
      class="shrink-0 flex items-center gap-3 border-b border-surface-paused
       {variant === 'page' ? 'py-[18px] px-6' : variant === 'phone' ? 'h-16 pl-1 pr-2 bg-surface-1' : 'py-[14px] pl-2 pr-4'}"
    >
      {#if onback}
        <button
          type="button"
          aria-label={variant === 'drawer' ? 'Back to chats' : 'Back'}
          onclick={onback}
          class="size-11 shrink-0 flex items-center justify-center border-0 bg-transparent text-ink-2 cursor-pointer"
          ><ChevronLeft size={20} /></button
        >
      {/if}
      <span class="relative shrink-0 flex m-1">
        <Avatar name={summary.title} face={peer ? { avatar: peer.avatar, userId: peer.id } : null} size={variant === 'page' ? 40 : 34} />
        {#if friend}<StatusRing kind={friend.status.kind} />{/if}
      </span>
      <div class="flex flex-col gap-[2px] min-w-0 grow">
        <span class="font-semibold truncate {variant === 'page' ? 'text-body-lg' : 'text-body-lg'}">{summary.title}</span>
        {#if status}
          <span
            class="text-caption md:text-small truncate flex items-center gap-[6px] {status.tone === 'ink' &&
            friend?.status.kind !== 'offline'
              ? 'text-accent'
              : STATUS_TONE[status.tone]}"
            >{#if variant === 'page' && friend?.status.kind !== 'offline'}<span class="size-[7px] rounded-full bg-current shrink-0"
              ></span>{/if}{status.text}</span
          >
        {/if}
      </div>
      {#if canInvite && friend}
        <button
          type="button"
          aria-label="Invite {summary.title} to your lobby"
          title="Invite to lobby"
          class={iconBtn}
          disabled={actions.busy}
          onclick={() => void actions.invite(friend)}><UserPlus size={18} strokeWidth={1.8} /></button
        >
      {/if}
      <ChatMenu {summary} {thread} {myId} />
      {#if onclose}
        <button
          type="button"
          aria-label="Close"
          onclick={onclose}
          class="size-10 shrink-0 flex items-center justify-center border-0 bg-transparent text-text-muted cursor-pointer hover:text-text"
          ><X size={20} /></button
        >
      {/if}
    </header>

    <div
      bind:this={log}
      {onscroll}
      role="log"
      aria-live="polite"
      aria-label="Messages"
      class="grow min-h-0 overflow-y-auto scrollbar-themed {variant === 'page' ? 'py-5 px-7' : 'py-3 px-[14px]'}"
    >
      <div bind:this={content} class="min-h-full flex flex-col justify-end gap-[10px]">
        {#if thread?.more}<p class="text-center text-caption text-text-dim">
            {thread.loading ? 'Loading…' : 'Scroll up for earlier messages'}
          </p>{/if}
        {#if thread && !thread.loading && thread.messages.length === 0 && thread.pending.length === 0}
          <p class="m-auto text-center text-label text-text-muted max-w-[280px]">No messages yet. Say hi to {summary.title}.</p>
        {/if}
        {#each items as item (item.key)}
          {#if item.kind === 'day'}
            <div class="flex items-center gap-3 text-caption text-text-dim tracking-wordmark uppercase">
              <span class="grow h-px bg-surface-paused"></span>{item.label}<span class="grow h-px bg-surface-paused"></span>
            </div>
          {:else if item.kind === 'message'}
            <ChatMessageItem
              message={item.message}
              mine={item.mine}
              first={item.first}
              last={item.last}
              seen={item.message.id === seen}
              {myId}
              peerName={summary.title}
              when={dayLabel(item.message.createdAt, now)}
            />
          {/if}
        {/each}
        {#each thread?.pending ?? [] as p (p.clientId)}
          <div class="flex flex-col items-end gap-[3px]">
            <div
              class="max-w-[78%] py-[9px] px-[14px] text-body leading-[1.45] whitespace-pre-wrap wrap-break-word rounded-[18px_18px_6px_18px] border
           {p.failed ? 'bg-transparent border-danger-line' : 'bg-accent-tint border-accent-line-strong opacity-70'}"
            >
              {p.text}
            </div>
            {#if p.failed}
              <span class="px-1 text-micro text-danger-text flex gap-2"
                >{p.error ?? 'Not sent'} ·
                <button
                  type="button"
                  class="border-0 bg-transparent p-0 text-accent cursor-pointer"
                  onclick={() => void chat.retry(chatId, p.clientId)}>Retry</button
                >
                <button
                  type="button"
                  class="border-0 bg-transparent p-0 text-text-muted cursor-pointer"
                  onclick={() => chat.discard(chatId, p.clientId)}>Discard</button
                ></span
              >
            {:else}
              <span class="px-1 text-micro text-text-dim">{timeOf(p.at)} · Sending…</span>
            {/if}
          </div>
        {/each}
        {#if typing && peer}<TypingBubble name={typing} face={{ avatar: peer.avatar, userId: peer.id }} />{/if}
      </div>
    </div>

    <ChatComposer
      label="Message {summary.title}"
      replies={DM_REPLIES}
      {disabled}
      onsend={(text: string) => void chat.send(chatId, text)}
      ontyping={() => chat.typed(chatId)}
    />
  </section>
{/if}
