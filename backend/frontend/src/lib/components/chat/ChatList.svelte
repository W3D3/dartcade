<script lang="ts">
  // The chats list (Chat page's left column, the drawer's Chats tab): search, then the lobby chat
  // and friends, newest first. `onpick` opens a chat in place (the drawer); without it the rows
  // are links to the Chats page.
  import { flip } from 'svelte/animate'
  import { ms } from '$lib/chat/motion'
  import type { ChatSummary } from '$lib/api'
  import { chat as chats } from '$lib/chat/store.svelte'
  import { filterChats } from '$lib/chat/view'
  import { me } from '$lib/lobby/sockets'
  import { hrefs } from '$lib/routes'
  import ChatRow from './ChatRow.svelte'

  let {
    selected = null,
    now,
    search = true,
    onpick,
  }: { selected?: string | null; now: Date; search?: boolean; onpick?: (chat: ChatSummary) => void } = $props()

  let q = $state('')
  const shown = $derived(filterChats(chats.chats, q))
  const friends = $derived(new Map(($me?.friends?.friends ?? []).map(f => [f.id, f])))
</script>

{#if search}
  <input
    bind:value={q}
    type="search"
    placeholder="Search friends"
    aria-label="Search chats"
    class="h-11 box-border px-[14px] rounded-[11px] border border-line-chip bg-surface-1 text-text text-label placeholder:text-text-faint"
  />
{/if}
<div class="flex flex-col gap-[2px]">
  {#each shown as c (c.id)}
    <div animate:flip={{ duration: ms(200) }}>
      <ChatRow
        chat={c}
        myId={chats.myId ?? ''}
        href={c.kind === 'lobby' ? hrefs.lobby() : hrefs.chat(c.id)}
        selected={c.id === selected}
        presence={c.peer ? (friends.get(c.peer.id)?.status.kind ?? null) : null}
        typing={chats.typingIn(c.id)}
        {now}
        onclick={onpick && (c.kind === 'dm' || c.kind === 'group')
          ? (e: MouseEvent) => {
              e.preventDefault()
              onpick(c)
            }
          : undefined}
      />
    </div>
  {:else}
    {#if chats.loaded}
      <p class="px-[6px] py-3 text-label leading-[1.45] text-text-muted">
        {q.trim() ? 'No chat with that name.' : 'No chats yet. Open a friend and say hi: your chats show up here.'}
      </p>
    {/if}
  {/each}
</div>
