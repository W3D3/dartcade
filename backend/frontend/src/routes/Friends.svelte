<script lang="ts">
  import { Skeleton } from '$lib/components/ui/skeleton'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  // Friends (Friends, Tablet-Friends and Friends-Phone boards): your friends and what they do,
  // live from /ws/me, requests, and adding a friend by name. Tablets and desktops have tabs and a
  // right-hand column (below the list on narrow tablets); phones stack everything (add, requests,
  // online, offline) without tabs.
  import { onMount } from 'svelte'
  import { UsersRound } from '@lucide/svelte'
  import Layout from '$lib/components/Layout.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import EmptyState from '$lib/components/lobby/EmptyState.svelte'
  import SwitchLobbyConfirm from '$lib/components/lobby/SwitchLobbyConfirm.svelte'
  import FriendSearch from '$lib/components/friends/FriendSearch.svelte'
  import FriendsSection from '$lib/components/friends/FriendsSection.svelte'
  import { querystring } from 'svelte-spa-router'
  import { readParam, setParam } from '$lib/urlState'
  import FriendsTabs from '$lib/components/friends/FriendsTabs.svelte'
  import InvisibleBanner from '$lib/components/friends/InvisibleBanner.svelte'
  import RequestsPanel from '$lib/components/friends/RequestsPanel.svelte'
  import StatusCard from '$lib/components/friends/StatusCard.svelte'
  import type { Friend } from '$lib/api/lobby-ws'
  import { currentUser } from '$lib/auth'
  import { me } from '$lib/lobby/sockets'
  import { createFriendActions } from '$lib/friends/controller.svelte'
  import { setInvisible } from '$lib/presence'
  import { FRIENDS_TABS, filterFriends, splitOnline, tabCounts, type FriendsTab } from '$lib/friends/view'
  import * as Tabs from '$lib/components/ui/tabs/index.js'

  const invisible = $derived($currentUser?.invisible ?? false)
  const list = $derived($me?.friends ?? { friends: [], incoming: [], outgoing: [] })
  const loaded = $derived($me?.friends != null)
  // The name filter is in the URL too (#/friends?q=len)
  const query = $derived(new URLSearchParams($querystring ?? '').get('q') ?? '')
  const setQuery = (v: string) => setParam('/friends', $querystring, 'q', v === '' ? null : v)
  const shown = $derived(filterFriends(list.friends, query))
  const groups = $derived(splitOnline(shown))
  const counts = $derived(tabCounts(list))
  const myLobbyId = $derived($me?.lobby?.id ?? null)
  const noRequests = $derived(list.incoming.length === 0 && list.outgoing.length === 0)
  // The tab is in the URL (#/friends?tab=online), so a reload or a shared link keeps it; All is no param.
  const tab = $derived<FriendsTab>(readParam($querystring, 'tab', FRIENDS_TABS, 'all'))
  const pickTab = (v: string) => setParam('/friends', $querystring, 'tab', v === 'all' ? null : v)
  const actions = createFriendActions(() => myLobbyId)
  // Ticks so "10 min ago" ages while the page is open
  let now = $state(new Date())
  onMount(() => {
    const tick = setInterval(() => {
      now = new Date()
    }, 30_000)
    return () => {
      clearInterval(tick)
    }
  })

  const busy = $derived(actions.busy)
  const rowHandlers = {
    oninvite: (f: Friend) => void actions.invite(f),
    onjoin: (f: Friend) => void actions.join(f),
    onremove: (f: Friend) => void actions.remove(f),
  }
</script>

{#snippet onlineCount()}{#if loaded}<span class="pr-1 text-[13px] text-text-muted whitespace-nowrap">{counts.online} online</span
    >{/if}{/snippet}

<Layout title="Friends" headerAction={onlineCount}>
  <main
    class="flex grow min-h-0 flex-col gap-[14px] md:gap-[22px] box-border min-w-0 overflow-y-auto px-4 pt-[14px] pb-5 md:px-[30px] md:py-7 xl:px-11 xl:py-10"
  >
    <!-- contents: the header's tabs and the panel they control stay the page's own flex children -->
    <Tabs.Root value={tab} onValueChange={pickTab} class="contents">
      <!-- Phones list every tab stacked, under the phone header's title -->
      <div class="hidden md:block">
        <PageHeader title="Friends">
          {#snippet sub()}
            {#if loaded}
              <strong class="text-text font-semibold">{counts.online} online</strong> · {counts.all}
              {counts.all === 1 ? 'friend' : 'friends'} <span class="hidden xl:inline">· invite them to your lobby from here.</span>
            {:else}
              <Skeleton class="inline-block w-56">0 online · 0 friends</Skeleton>
            {/if}
          {/snippet}
          {#snippet actions()}<FriendsTabs {counts} />{/snippet}
        </PageHeader>
      </div>
      {#if invisible}<InvisibleBanner ongoonline={() => void actions.once(() => setInvisible(false))} />{/if}
      {#if actions.error}<ErrorText>{actions.error}</ErrorText>{/if}

      <div
        class="flex flex-col gap-[14px] md:gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px] lg:items-start"
      >
        <!-- One field for your friends and everyone else; on phones it sticks to the top of the page -->
        <div
          class="order-first lg:order-0 lg:col-start-1 max-md:sticky max-md:top-0 max-md:z-30 max-md:-mx-4 max-md:bg-bg max-md:px-4 max-md:py-2"
        >
          <FriendSearch {query} friends={list.friends} outgoing={list.outgoing} onquery={setQuery} />
        </div>
        <!-- One panel whatever the tab (phones show every list stacked); it follows the selected tab -->
        <Tabs.Content value={tab} id="friends-panel" class="order-2 lg:order-0 lg:col-start-1 flex flex-col gap-[14px] md:gap-5 min-w-0">
          {#if !loaded}
            <LoadingBlock label="Loading your friends">
              {#snippet skeleton()}
                <div class="flex flex-col gap-[6px] md:gap-2">
                  <Skeleton class="w-24 text-caption md:text-small">Online</Skeleton>
                  {#each [0, 1, 2, 3, 4] as i (i)}<Skeleton class="h-[58px] rounded-lg md:h-[68px]" />{/each}
                </div>
              {/snippet}
            </LoadingBlock>
          {:else if list.friends.length === 0}
            <div class={tab === 'requests' ? 'md:hidden' : ''}>
              <EmptyState
                title="No friends yet"
                text="Add a friend by their name. Once they accept, you see each other's status and can join each other's lobbies."
              >
                {#snippet icon()}<UsersRound size={24} />{/snippet}
              </EmptyState>
            </div>
          {:else}
            {#if query !== '' && shown.length === 0}
              <p class="text-[15px] text-text-muted {tab === 'requests' ? 'md:hidden' : ''}">No friend matches “{query.trim()}”.</p>
            {:else if tab === 'online' && groups.online.length === 0}
              <p class="hidden md:block text-[15px] text-text-muted">Nobody's online right now.</p>
            {/if}
            <FriendsSection
              title="Online"
              friends={groups.online}
              inALobby={myLobbyId !== null}
              {busy}
              {...rowHandlers}
              class={tab === 'requests' ? 'md:hidden' : ''}
            />
            <FriendsSection
              title="Offline"
              friends={groups.offline}
              inALobby={myLobbyId !== null}
              {busy}
              {...rowHandlers}
              class={tab === 'all' ? '' : 'md:hidden'}
            />
          {/if}
          {#if tab === 'requests'}
            <div class="hidden md:block">
              <RequestsPanel
                incoming={list.incoming}
                outgoing={list.outgoing}
                {now}
                emptyText="No open requests."
                {busy}
                onanswer={actions.answer}
                oncancel={actions.cancel}
              />
            </div>
          {/if}
        </Tabs.Content>

        <aside class="order-1 lg:order-0 lg:col-start-2 lg:row-start-1 lg:row-span-2 flex flex-col gap-[14px] md:gap-4 min-w-0">
          <!-- Phones (Friends-Phone.dc.html): Your status first. Tablets/desktops (Friends.dc.html,
             Tablet-Friends.dc.html): Add a friend, then Friend requests, then Your status last. -->
          <div class="order-first md:order-last">
            <StatusCard {invisible} onchange={(v: boolean) => actions.once(() => setInvisible(v))} />
          </div>
          <section
            aria-label="Friend requests"
            class="flex flex-col gap-[6px] md:gap-[10px] md:box-border md:p-[18px] md:card {noRequests ? 'max-md:hidden' : ''}"
          >
            <div class="flex items-baseline justify-between gap-3">
              <h2
                class="text-[12px] font-semibold label-caps text-text-muted md:text-[15px] md:normal-case md:tracking-normal md:text-text"
              >
                Requests<span class="md:hidden">{` · ${list.incoming.length} for you · ${list.outgoing.length} sent`}</span>
              </h2>
              {#if loaded}<span class="hidden md:inline text-[12px] text-text-dim"
                  >{list.incoming.length} for you · {list.outgoing.length} sent</span
                >{/if}
            </div>
            {#if !loaded}
              <Skeleton class="w-3/4 text-small md:text-label">No requests for you right now.</Skeleton>
            {:else}<RequestsPanel
                incoming={list.incoming}
                outgoing={list.outgoing}
                {now}
                headings={false}
                emptyText="No requests for you right now."
                {busy}
                onanswer={actions.answer}
                oncancel={actions.cancel}
              />{/if}
          </section>
        </aside>
      </div>
    </Tabs.Root>
  </main>
</Layout>

{#if actions.switching}
  {@const s = actions.switching}
  <SwitchLobbyConfirm
    from={$me?.lobby?.name ?? 'your lobby'}
    to={s.lobbyName}
    onconfirm={() => void actions.leaveAndJoin()}
    oncancel={actions.stopSwitch}
  />
{/if}
