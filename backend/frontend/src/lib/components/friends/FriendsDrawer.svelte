<script lang="ts">
  // The Friends drawer (Friends-Drawer, Tablet-Friends-Drawer, Chat-Drawer, Chat-Drawer-Open boards):
  // slides out beside the side nav (desktop) or the rail (tablet) over a dimmed page, a full-height
  // sheet on phones. Requests to answer, who's online and what they play, Invite or Join, the way to
  // the Friends page, and while chat is on chat's one home: each friend's chat button, the Chats tab
  // and Open all chats (the Chats page). An open chat covers the list, which stays mounted so Back
  // finds it scrolled where it was. Closes on Escape (back to the list first while a chat is open),
  // a click on the page, the close button, or any navigation.
  import { hrefs } from '$lib/routes'
  import { ArrowRight, ChevronUp, UserPlus, X } from '@lucide/svelte'
  import { onMount, tick } from 'svelte'
  import { Dialog } from 'bits-ui'
  import SwitchLobbyConfirm from '$lib/components/lobby/SwitchLobbyConfirm.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import DrawerFriendRow from './DrawerFriendRow.svelte'
  import DrawerInvites from './DrawerInvites.svelte'
  import IncomingRequest from './IncomingRequest.svelte'
  import OutgoingRequest from './OutgoingRequest.svelte'
  import { me } from '$lib/lobby/sockets'
  import { createFriendActions } from '$lib/friends/controller.svelte'
  import { dmWith, drawerChatId, friendsDrawerOpen, friendsDrawerTab, openDrawerChat } from '$lib/friends/drawer'
  import ChatList from '$lib/components/chat/ChatList.svelte'
  import type { ChatSummary } from '$lib/api'
  import ChatThread from '$lib/components/chat/ChatThread.svelte'
  import NavBadge from '$lib/components/NavBadge.svelte'
  import { chat } from '$lib/chat/store.svelte'
  import { flag } from '$lib/flags'
  import { rowAction, splitOnline, tabCounts } from '$lib/friends/view'

  const list = $derived($me?.friends ?? { friends: [], incoming: [], outgoing: [] })
  const loaded = $derived($me?.friends != null)
  const groups = $derived(splitOnline(list.friends))
  const counts = $derived(tabCounts(list))
  const myLobbyId = $derived($me?.lobby?.id ?? null)
  const actions = createFriendActions(() => myLobbyId)
  const hasRequests = $derived(list.incoming.length > 0 || list.outgoing.length > 0)
  const requestsLabel = $derived(`Friend requests: ${list.incoming.length} new, ${list.outgoing.length} sent`)

  let now = $state(new Date())
  onMount(() => {
    const timer = setInterval(() => {
      now = new Date()
    }, 30_000)
    return () => clearInterval(timer)
  })

  const chatOn = flag('chat.friends.enabled')
  const tab = $derived($chatOn ? $friendsDrawerTab : 'friends')
  const close = () => {
    friendsDrawerOpen.set(false)
    drawerChatId.set(null)
  }

  const openId = $derived($chatOn ? $drawerChatId : null)
  let drawerEl = $state<HTMLElement | null>(null)
  let chatError = $state('')
  // Back to the list, focus on what opened the chat: the friend's chat button or the chat's row
  async function back() {
    const id = $drawerChatId
    const peer = id ? chat.chat(id)?.peer?.id : undefined
    drawerChatId.set(null)
    await tick()
    const from = tab === 'friends' && peer ? `[data-chat-with="${peer}"]` : `a[href="${hrefs.chat(id ?? '')}"]`
    drawerEl?.querySelector<HTMLElement>(from)?.focus()
  }
  const TAB = 'h-[38px] rounded-[9px] flex items-center justify-center gap-[6px] text-label font-semibold border-0 cursor-pointer'
  const H = 'm-0 px-[6px] pb-1 text-[12px] font-semibold label-caps text-text-muted'
</script>

<!-- A bits-ui Dialog (focus kept inside, Escape, focus back to the Friends button), closed by
     unmounting it. The backdrop takes clicks outside, so the side nav stays clickable: no scroll lock. -->
<Dialog.Root bind:open={() => true, open => !open && close()}>
  <div role="presentation" class="fixed inset-0 md:left-[88px] xl:left-[248px] z-40 bg-[rgba(8,9,7,0.55)]" onclick={close}></div>

  <!-- No focus trap: the account menu opens over the drawer and must stay reachable. -->
  <Dialog.Content
    aria-label="Friends"
    interactOutsideBehavior="ignore"
    preventScroll={false}
    trapFocus={false}
    onEscapeKeydown={e => {
      if (!openId) return
      e.preventDefault()
      void back()
    }}
  >
    {#snippet child({ props })}
      <div
        {...props}
        bind:this={drawerEl}
        class="drawer fixed inset-y-0 left-0 w-full md:left-[88px] xl:left-[248px] z-50 md:w-[384px] md:max-w-[calc(100vw-88px)] box-border flex flex-col
         bg-surface-panel md:border-r border-line [box-shadow:24px_0_60px_rgba(0,0,0,0.5)] outline-none"
      >
        {#if openId}
          <div data-chat-thread class="absolute inset-0 z-10 flex flex-col bg-surface-panel">
            <ChatThread
              chatId={openId}
              variant="drawer"
              {now}
              backLabel={tab === 'friends' ? 'Back to friends' : 'Back to chats'}
              onback={() => void back()}
              onclose={close}
            />
          </div>
        {/if}
        <div class="contents" inert={openId !== null}>
          <header class="shrink-0 flex items-center gap-[10px] pt-[22px] pb-[14px] pl-5 pr-4">
            <div class="flex flex-col gap-[2px] grow min-w-0">
              <h2 class="font-display font-bold text-[30px] leading-none uppercase tracking-title">Friends</h2>
              <span class="text-[13px] text-text-muted"
                ><strong class="text-accent font-semibold">{counts.online} online</strong> ·
                {#if tab === 'chats'}{chat.unread} unread {chat.unread === 1 ? 'chat' : 'chats'}{:else}{counts.all}
                  {counts.all === 1 ? 'friend' : 'friends'}{/if}</span
              >
            </div>
            {#if tab === 'friends'}<a
                href={hrefs.friends()}
                aria-label="Add a friend"
                title="Add a friend"
                class="size-10 shrink-0 flex items-center justify-center rounded-md border border-line-chip text-ink-2 hover:text-text"
                ><UserPlus size={18} strokeWidth={1.8} /></a
              >{/if}
            <button
              type="button"
              aria-label="Close"
              onclick={close}
              class="size-10 shrink-0 flex items-center justify-center rounded-md border-0 text-text-muted hover:text-text cursor-pointer"
              ><X size={20} /></button
            >
          </header>

          {#if $chatOn}
            <div
              role="tablist"
              aria-label="Friends or chats"
              class="shrink-0 grid grid-cols-2 gap-1 p-1 mx-3 mb-[10px] rounded-xl bg-surface-1 border border-line"
            >
              {#each [{ id: 'friends', label: 'Friends', count: counts.requests }, { id: 'chats', label: 'Chats', count: chat.unread }] as t (t.id)}
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onclick={() => friendsDrawerTab.set(t.id === 'chats' ? 'chats' : 'friends')}
                  class="{TAB} {tab === t.id ? 'bg-surface-paused text-text' : 'bg-transparent text-text-muted hover:text-text'}"
                  >{t.label}{#if t.count > 0}<NavBadge count={t.count} label="{t.count} new" />{/if}</button
                >
              {/each}
            </div>
          {/if}

          {#if tab === 'chats'}
            <div class="grow min-h-0 overflow-y-auto scrollbar-themed px-2 pb-3 flex flex-col gap-[2px]">
              <ChatList {now} search={false} onpick={(c: ChatSummary) => drawerChatId.set(c.id)} />
            </div>
            <footer class="shrink-0 pt-3 px-4 pb-4 border-t border-surface-paused">
              <a
                href={hrefs.chat()}
                class="h-[46px] flex items-center justify-center gap-2 rounded-[11px] border border-line-strong text-text text-label font-semibold no-underline hover:text-text hover:bg-surface-active"
                >Open all chats<ArrowRight size={16} /></a
              >
            </footer>
          {:else}
            <div class="grow min-h-0 overflow-y-auto scrollbar-themed px-3 pb-3 flex flex-col gap-4">
              {#if actions.error || chatError}<div class="px-[6px]"><ErrorText>{actions.error || chatError}</ErrorText></div>{/if}
              {#if $me?.invites.length}<DrawerInvites invites={$me.invites} {now} />{/if}
              {#if hasRequests}
                <details open class="requests rounded-lg border border-line bg-surface-1">
                  <summary
                    aria-label={requestsLabel}
                    class="flex items-center gap-[10px] h-12 px-3 rounded-lg cursor-pointer list-none hover:bg-surface-inset"
                  >
                    <span class="text-[15px] font-semibold">Requests</span>
                    {#if list.incoming.length > 0}
                      <span class="h-5 px-[7px] flex items-center rounded-md bg-accent text-accent-fg text-[12px] font-bold"
                        >{list.incoming.length} new</span
                      >
                    {/if}
                    {#if list.outgoing.length > 0}<span class="text-[12px] text-text-dim">· {list.outgoing.length} sent</span>{/if}
                    <span class="chev ml-auto flex text-text-muted"><ChevronUp size={18} /></span>
                  </summary>
                  <div class="flex flex-col gap-[6px] px-[10px] pb-[10px]">
                    {#each list.incoming as r (r.id)}
                      <IncomingRequest
                        request={r}
                        {now}
                        busy={actions.busy}
                        onaccept={() => void actions.answer(r.id, 'accept')}
                        ondecline={() => void actions.answer(r.id, 'decline')}
                      />
                    {/each}
                    {#each list.outgoing as r (r.id)}
                      <OutgoingRequest request={r} {now} busy={actions.busy} oncancel={() => void actions.cancel(r.id)} />
                    {/each}
                  </div>
                </details>
              {/if}

              {#if loaded && list.friends.length === 0}
                <p class="px-[6px] text-[14px] leading-[1.45] text-text-muted">
                  No friends yet. Add one by their name: once they accept, you see what they play and can join each other's lobbies.
                </p>
              {/if}
              {#each [{ title: 'Online', friends: groups.online }, { title: 'Offline', friends: groups.offline }] as g (g.title)}
                {#if g.friends.length > 0}
                  <section aria-label="{g.title} · {g.friends.length}" class="flex flex-col gap-[2px]">
                    <h3 class={H}>{g.title} · {g.friends.length}</h3>
                    <ul class="flex flex-col">
                      {#each g.friends as f (f.id)}
                        <DrawerFriendRow
                          friend={f}
                          action={rowAction(f, myLobbyId !== null)}
                          busy={actions.busy}
                          oninvite={() => void actions.invite(f)}
                          onjoin={() => void actions.join(f)}
                          chat={$chatOn
                            ? { unread: dmWith(f.id)?.unread ?? 0, onopen: async () => (chatError = (await openDrawerChat(f.id)) ?? '') }
                            : null}
                        />
                      {/each}
                    </ul>
                  </section>
                {/if}
              {/each}
            </div>

            <footer class="shrink-0 pt-3 px-4 pb-4 border-t border-surface-paused">
              <a
                href={hrefs.friends()}
                class="h-[46px] flex items-center justify-center gap-2 rounded-[11px] border border-line-strong text-text text-[14px] font-semibold no-underline hover:text-text hover:bg-surface-active"
                >Open friends page<ArrowRight size={16} /></a
              >
            </footer>
          {/if}
        </div>
      </div>
    {/snippet}
  </Dialog.Content>
</Dialog.Root>

{#if actions.switching}
  {@const s = actions.switching}
  <SwitchLobbyConfirm
    from={$me?.lobby?.name ?? 'your lobby'}
    to={s.lobbyName}
    onconfirm={() => void actions.leaveAndJoin()}
    oncancel={actions.stopSwitch}
  />
{/if}

<style>
  .requests summary::-webkit-details-marker {
    display: none;
  }
  .chev {
    transition: transform 0.15s;
  }
  .requests:not([open]) .chev {
    transform: rotate(180deg);
  }
  @keyframes drawer-in {
    from {
      transform: translateX(-24px);
      opacity: 0;
    }
    to {
      transform: none;
      opacity: 1;
    }
  }
  .drawer {
    animation: drawer-in 0.22s cubic-bezier(0.2, 0.8, 0.3, 1) both;
  }
  @media (prefers-reduced-motion: reduce) {
    .drawer {
      animation: none;
    }
    .chev {
      transition: none;
    }
  }
</style>
