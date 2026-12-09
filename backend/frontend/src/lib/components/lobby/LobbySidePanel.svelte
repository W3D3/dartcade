<script lang="ts">
  // Under the next game (Lobby, Lobby-New, Tablet-Lobby boards): two tabs, "Friends · N online"
  // with every friend and Invite, and the lobby history. The host also sets who can join here. With
  // chat on, a third tab holds the lobby chat below 2xl (from 2xl up it is the page's right column).
  import { hrefs } from '$lib/routes'
  import { querystring } from 'svelte-spa-router'
  import { readParam, setParam } from '$lib/urlState'
  import { Check } from '@lucide/svelte'
  import type { Lobby, LobbyAccess } from '$lib/api/lobby-ws'
  import Avatar from '$lib/components/Avatar.svelte'
  import PersonBadges from '$lib/components/PersonBadges.svelte'
  import * as Tabs from '$lib/components/ui/tabs/index.js'
  import StatusRing from '$lib/components/friends/StatusRing.svelte'
  import ActivityList from './ActivityList.svelte'
  import LobbyChat from './LobbyChat.svelte'
  import LobbyAccessPanel from './LobbyAccessPanel.svelte'
  import { me } from '$lib/lobby/sockets'
  import { lobbyFriendRows } from '$lib/lobby/friendsTab'
  import { isOnline } from '$lib/friends/view'

  let {
    lobby,
    viewerId,
    host,
    chatTab = false,
    oninvite,
    onaccess,
  }: {
    lobby: Lobby
    viewerId: string | null
    host: boolean
    /** The lobby chat as a third tab: chat is on and the page has no chat column (below 2xl). */
    chatTab?: boolean
    oninvite: (userId: string) => Promise<boolean>
    onaccess: (access: LobbyAccess) => void
  } = $props()

  // The tab is in the URL (#/lobby?panel=history); Friends is no param
  const picked = $derived(readParam($querystring, 'panel', ['history', 'chat'] as const, 'friends'))
  // From 2xl up the chat is the page's own column, not a tab here
  const tab = $derived(picked === 'chat' && !chatTab ? 'friends' : picked)
  const friends = $derived($me?.friends?.friends ?? [])
  const loaded = $derived($me?.friends != null)
  const rows = $derived(lobbyFriendRows(friends))
  const online = $derived(friends.filter(isOnline).length)
  // One invite at a time; the row turns to "Invite sent" from the next push
  let inviting = $state<string | null>(null)
  async function invite(userId: string) {
    if (inviting) return
    inviting = userId
    try {
      await oninvite(userId)
    } finally {
      inviting = null
    }
  }

  const tabs = $derived([
    { key: 'friends' as const, label: `Friends · ${online} online` },
    { key: 'history' as const, label: 'Lobby history' },
    ...(chatTab ? [{ key: 'chat' as const, label: 'Chat' }] : []),
  ])
  const pickTab = (v: string) => setParam('/lobby', $querystring, 'panel', v === 'history' || v === 'chat' ? v : null)
  const TONE = { ink: 'text-text-muted', playing: 'text-live-text', muted: 'text-text-dim' }
</script>

<section aria-label="Friends and lobby history" class="flex flex-col gap-[10px] grow min-h-0 box-border p-4 md:px-5 md:py-[18px] card">
  <!-- contents: the tabs and the panel stay the section's own flex children -->
  <Tabs.Root value={tab} onValueChange={pickTab} class="contents">
    <Tabs.List aria-label="Friends or lobby history" class="shrink-0 grid grid-flow-col auto-cols-fr gap-1 p-1 bg-bg rounded-md">
      {#each tabs as t (t.key)}
        <Tabs.Trigger variant="pill" value={t.key} class="h-[34px] px-3 text-[14px] truncate ">{t.label}</Tabs.Trigger>
      {/each}
    </Tabs.List>

    <Tabs.Content value="friends" class="flex flex-col gap-2 grow min-h-0">
      {#if tab === 'friends'}
        <div class="flex flex-col gap-2 grow min-h-0 overflow-y-auto scrollbar-themed pr-1">
          {#if loaded && rows.length === 0}
            <p class="py-2 text-[14px] text-text-muted">
              No friends yet. <a href={hrefs.friends()} class="font-semibold no-underline">Add a friend</a> and they show up here to invite.
            </p>
          {:else}
            <ul aria-label="Your friends" class="flex flex-col">
              {#each rows as r (r.friend.id)}
                <li class="flex items-center gap-3 min-h-[52px] border-b border-surface-paused last:border-b-0">
                  <span class="relative shrink-0 flex m-1">
                    <Avatar name={r.friend.name} face={{ avatar: r.friend.avatar, userId: r.friend.id }} size={32} />
                    <StatusRing kind={r.friend.status.kind} />
                  </span>
                  <span class="flex flex-col gap-px min-w-0 grow">
                    <span class="flex items-center gap-2 min-w-0">
                      <span class="text-[15px] font-semibold truncate">{r.friend.name}</span>
                      <PersonBadges country={r.friend.country} average={r.friend.average} />
                    </span>
                    <span class="text-[12px] truncate {TONE[r.tone]}">{r.line}</span>
                  </span>
                  {#if r.state === 'in-lobby'}
                    <span
                      class="shrink-0 h-7 px-[10px] box-border flex items-center rounded-full border border-accent-line text-accent text-[12px] font-semibold"
                      >In lobby</span
                    >
                  {:else if r.state === 'invited'}
                    <span
                      class="shrink-0 h-7 px-[10px] box-border flex items-center gap-1 rounded-full border border-warn-line text-warn text-[12px] font-semibold"
                      ><Check size={12} strokeWidth={3} />Invite sent</span
                    >
                  {:else}
                    <button
                      type="button"
                      disabled={inviting !== null}
                      aria-label="Invite {r.friend.name} to {lobby.name}"
                      onclick={() => void invite(r.friend.id)}
                      class="shrink-0 h-9 px-[14px] rounded-key border border-line-strong text-text text-[14px] font-semibold cursor-pointer hover:bg-surface-active disabled:opacity-60"
                      >Invite</button
                    >
                  {/if}
                </li>
              {/each}
            </ul>
            <p class="text-[12px] leading-[1.45] text-text-dim">
              Invited friends join once they accept. Someone not on your list? Add them by @username in People.
              <a href={hrefs.friends()} class="font-semibold no-underline">All friends</a>
            </p>
          {/if}
        </div>
        {#if host}
          <div class="shrink-0 pt-[10px] border-t border-surface-paused">
            <LobbyAccessPanel access={lobby.access} onchange={onaccess} />
          </div>
        {/if}
      {/if}
    </Tabs.Content>
    <Tabs.Content value="history" class="flex flex-col gap-2 grow min-h-0">
      {#if tab === 'history'}
        <ActivityList activity={lobby.activity} {viewerId} since={lobby.createdAt} />
      {/if}
    </Tabs.Content>
    {#if chatTab}
      <Tabs.Content
        value="chat"
        class="flex flex-col h-[480px] shrink-0 -mx-4 -mb-4 md:mx-[-20px] md:mb-[-18px] overflow-hidden rounded-b-card"
      >
        {#if tab === 'chat'}<LobbyChat {lobby} {viewerId} />{/if}
      </Tabs.Content>
    {/if}
  </Tabs.Root>
</section>
