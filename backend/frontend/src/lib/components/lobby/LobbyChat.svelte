<script lang="ts">
  // The lobby's chat (Lobby-Chat board): everyone in the lobby, the lines and what happened (joined,
  // ready, the game changed) in time order, Mute, Chat options (report, chat settings), the lobby's
  // quick replies and the box. While it is shown its new lines are read at once and never toast.
  import { Bell, BellOff, Ellipsis, MessagesSquare, Minus } from '@lucide/svelte'
  import type { Lobby } from '$lib/api/lobby-ws'
  import ReasonModal from '$lib/components/admin/ReasonModal.svelte'
  import ChatComposer from '$lib/components/chat/ChatComposer.svelte'
  import ChatMessageItem from '$lib/components/chat/ChatMessageItem.svelte'
  import PendingLine from '$lib/components/chat/PendingLine.svelte'
  import TypingBubble from '$lib/components/chat/TypingBubble.svelte'
  import MenuItem from './MenuItem.svelte'
  import PopoverMenu from './PopoverMenu.svelte'
  import { pinToBottom } from '$lib/chat/pin'
  import { Arrivals } from '$lib/chat/arrivals.svelte'
  import { chat } from '$lib/chat/store.svelte'
  import { LOBBY_REPLIES, lobbyTimeline } from '$lib/chat/view'
  import { activityLine, feedTime } from '$lib/lobby/format'
  import { hrefs } from '$lib/routes'

  let {
    lobby,
    viewerId,
    onminimize,
  }: {
    lobby: Lobby
    viewerId: string | null
    /** In the dock (LobbyChatDock): what folds it back to its button. */
    onminimize?: () => void
  } = $props()

  const arrivals = new Arrivals()
  let chatId = $state<string | null>(null)
  $effect(() => {
    const id = lobby.id
    chatId = null
    void chat.openLobby(id).then(s => {
      if (s && lobby.id === id) chatId = s.id
    })
  })
  $effect(() => {
    const id = chatId
    if (id === null) return
    chat.show(id)
    void arrivals.follow(id, () => chatId === id)
    return () => {
      chat.hide(id)
    }
  })

  const summary = $derived(chatId === null ? undefined : chat.chat(chatId))
  const thread = $derived(chatId === null ? undefined : chat.threads[chatId])
  const members = $derived(lobby.people.filter(p => p.userId !== null).length)
  const items = $derived(lobbyTimeline(thread?.messages ?? [], lobby.activity, viewerId ?? '', new Date()))
  const typing = $derived(chatId === null ? null : chat.typingIn(chatId))
  const reportable = $derived(thread?.messages.findLast(m => m.sender && m.sender.id !== viewerId && !m.removed) ?? null)
  function loadOlder() {
    if (chatId !== null) void chat.older(chatId)
  }
  let reporting = $state(false)
  let note = $state('')

  const iconBtn =
    'size-[38px] shrink-0 flex items-center justify-center rounded-md border border-line-chip bg-transparent text-ink-2 cursor-pointer hover:text-text'
</script>

<section aria-label="Lobby chat" class="flex flex-col min-h-0 h-full bg-surface-1">
  <header class="shrink-0 flex items-center gap-[10px] pt-[22px] pb-[14px] px-5 border-b border-surface-paused">
    <span class="flex text-accent"><MessagesSquare size={20} strokeWidth={1.8} /></span>
    <div class="flex flex-col gap-px grow min-w-0">
      <span class="text-body-lg font-semibold">Lobby chat</span>
      <span class="text-caption text-text-muted">{members} {members === 1 ? 'person' : 'people'} · everyone in the lobby</span>
    </div>
    {#if summary}
      <button
        type="button"
        aria-label={summary.muted ? 'Unmute lobby chat' : 'Mute lobby chat'}
        aria-pressed={summary.muted}
        title={summary.muted ? 'Unmute' : 'Mute'}
        class={iconBtn}
        onclick={() => void chat.mute(summary.id, !summary.muted)}
      >
        {#if summary.muted}<BellOff size={18} strokeWidth={1.8} />{:else}<Bell size={18} strokeWidth={1.8} />{/if}
      </button>
    {/if}
    <PopoverMenu label="Chat options" triggerLabel="Chat options" align="right" width={220} triggerClass={iconBtn}>
      {#snippet trigger()}<Ellipsis size={18} />{/snippet}
      {#snippet children(close: () => void)}
        <MenuItem
          label="Report the last message"
          danger
          disabled={reportable === null}
          onclick={() => {
            close()
            reporting = true
          }}
        />
        <MenuItem
          label="Chat settings"
          onclick={() => {
            close()
            window.location.hash = hrefs.settings('profile')
          }}
        />
      {/snippet}
    </PopoverMenu>
    {#if onminimize}
      <button type="button" aria-label="Hide lobby chat" title="Hide" class={iconBtn} onclick={onminimize}>
        <Minus size={18} strokeWidth={1.8} />
      </button>
    {/if}
  </header>

  <div
    use:pinToBottom={{ key: chatId ?? '', ontop: loadOlder }}
    role="log"
    aria-live="polite"
    aria-label="Messages"
    class="grow min-h-0 overflow-y-auto scrollbar-themed p-4"
  >
    <div class="min-h-full flex flex-col justify-end gap-[10px]">
      {#each items as item (item.key)}
        {#if item.kind === 'event'}
          {@const a = item.activity}
          <p class="self-center px-[10px] py-[2px] text-center text-caption {a.kind === 'ready' ? 'text-accent' : 'text-text-dim'}">
            {#each activityLine(a, viewerId) as part, i (i)}{#if part.bold}<b class="font-semibold text-ink-2">{part.text}</b
                >{:else}{part.text}{/if}{/each}{a.kind === 'opened' ? ` · ${feedTime(a.at)}` : ''}
          </p>
        {:else if item.kind === 'message'}
          <ChatMessageItem
            message={item.message}
            mine={item.mine}
            first={item.first}
            last={item.last}
            fresh={arrivals.fresh(item.message)}
            myId={viewerId ?? ''}
          />
        {/if}
      {/each}
      {#if chatId !== null}
        {@const id = chatId}
        {#each thread?.pending ?? [] as p (p.clientId)}
          <PendingLine pending={p} onretry={() => void chat.retry(id, p.clientId)} ondiscard={() => chat.discard(id, p.clientId)} />
        {/each}
      {/if}
      {#if typing}<TypingBubble name={typing} face={null} />{/if}
    </div>
  </div>

  {#if chatId !== null}
    {@const id = chatId}
    <ChatComposer
      label="Message the lobby"
      replies={LOBBY_REPLIES}
      onsend={(text: string) => void chat.send(id, text)}
      ontyping={() => chat.typed(id)}
    />
  {/if}
</section>

{#if note}<span role="status" class="sr-only">{note}</span>{/if}
{#if reporting && reportable}
  <ReasonModal
    title="Report {reportable.sender?.name ?? 'this message'}"
    subtitle="The moderators see the message and the lines around it. They aren't told who reported it."
    confirmLabel="Report"
    placeholder="What's wrong with it?"
    onconfirm={(reason: string) => {
      reporting = false
      void chat.report(reportable.id, reason).then(ok => (note = ok ? 'Reported. Thanks for telling us.' : 'Could not report it'))
    }}
    oncancel={() => (reporting = false)}
  />
{/if}
