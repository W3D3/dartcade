<script lang="ts">
  // Share a game or one of its legs: your groups and friends (a DM is opened the first time), one tap
  // sends the card into that chat, whose people may then open the game.
  import Avatar from '$lib/components/Avatar.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Modal } from '$lib/components/ui/modal/index.js'
  import type { Friend } from '$lib/api/lobby-ws'
  import { chat } from '$lib/chat/store.svelte'
  import { filterChats, membersLine } from '$lib/chat/view'
  import { filterFriends } from '$lib/friends/view'
  import { me } from '$lib/lobby/sockets'
  import { hrefs } from '$lib/routes'
  import GroupMark from './GroupMark.svelte'

  let { gameId, leg, onclose }: { gameId: string; leg?: number; onclose: () => void } = $props()

  let q = $state('')
  let busy = $state(false)
  let error = $state('')
  let sent = $state<{ chatId: string; title: string } | null>(null)
  const myId = $derived(chat.myId ?? '')
  const chats = $derived(chat.chats.filter(c => (c.kind === 'dm' || c.kind === 'group') && c.canSend))
  const withDm = $derived(new Set(chats.flatMap(c => (c.peer ? [c.peer.id] : []))))
  const friends = $derived(($me?.friends?.friends ?? []).filter(f => !withDm.has(f.id)))
  const shownChats = $derived(filterChats(chats, q))
  const shownFriends = $derived(filterFriends(friends, q))

  async function shareTo(chatId: string, title: string) {
    busy = true
    error = (await chat.shareGame(chatId, gameId, leg)) ?? ''
    busy = false
    if (!error) sent = { chatId, title }
  }

  async function shareToFriend(f: Friend) {
    busy = true
    const r = await chat.openDm(f.id)
    busy = false
    if ('chat' in r) await shareTo(r.chat.id, f.name)
    else error = r.error
  }

  const row =
    'w-full flex items-center gap-3 min-h-[52px] px-[10px] rounded-[10px] border-0 bg-transparent text-left text-text cursor-pointer hover:bg-surface-row disabled:opacity-40'
</script>

<Modal
  title={leg === undefined ? 'Share match' : `Share leg ${leg + 1}`}
  subtitle="The people in the chat you pick can open this game."
  {onclose}
  widthClass="md:max-w-[440px]"
>
  {#if sent}
    <p role="status" class="text-body">Shared with {sent.title}.</p>
    <a href={hrefs.chat(sent.chatId)} onclick={onclose} class="text-label font-semibold">Open the chat</a>
  {:else}
    <input
      bind:value={q}
      type="search"
      placeholder="Search groups and friends"
      aria-label="Search groups and friends"
      class="h-10 box-border px-3 rounded-md border border-line-chip bg-surface-1 text-text text-label placeholder:text-text-faint"
    />
    <div class="flex flex-col gap-[2px] max-h-[360px] overflow-y-auto scrollbar-themed">
      {#each shownChats as c (c.id)}
        <button type="button" class={row} aria-label="Share with {c.title}" disabled={busy} onclick={() => void shareTo(c.id, c.title)}>
          {#if c.kind === 'group'}
            <GroupMark members={c.members ?? []} {myId} size={32} />
          {:else}
            <Avatar name={c.title} face={c.peer ? { avatar: c.peer.avatar, userId: c.peer.id } : null} size={32} />
          {/if}
          <span class="flex flex-col min-w-0 grow">
            <span class="text-body font-semibold truncate">{c.title}</span>
            {#if c.kind === 'group'}<span class="text-caption text-text-muted truncate">{membersLine(c.members ?? [], myId)}</span>{/if}
          </span>
        </button>
      {/each}
      {#each shownFriends as f (f.id)}
        <button type="button" class={row} aria-label="Share with {f.name}" disabled={busy} onclick={() => void shareToFriend(f)}>
          <Avatar name={f.name} face={{ avatar: f.avatar, userId: f.id }} size={32} />
          <span class="text-body font-semibold truncate grow">{f.name}</span>
        </button>
      {/each}
      {#if shownChats.length === 0 && shownFriends.length === 0}
        <p class="px-[10px] py-3 text-label text-text-muted">
          {q.trim() ? 'No group or friend with that name.' : 'Add friends to share your games with them.'}
        </p>
      {/if}
    </div>
  {/if}
  {#if error}<ErrorText>{error}</ErrorText>{/if}
</Modal>
