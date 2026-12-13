<script lang="ts">
  // Chats (Chat, Chat-Phone, Chat-Group boards): from tablets up the list and the open thread side by
  // side; on a phone the list, and an opened thread full screen with Back. `#/chat/<id>` opens one,
  // `#/chat?with=<userId>` opens (makes) the DM with a friend. Behind chat.friends.enabled.
  import { onMount } from 'svelte'
  import { MessagesSquare, UsersRound } from '@lucide/svelte'
  import { MediaQuery } from 'svelte/reactivity'
  import { push, querystring, replace } from 'svelte-spa-router'
  import Layout from '$lib/components/Layout.svelte'
  import EmptyState from '$lib/components/lobby/EmptyState.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import ChatList from '$lib/components/chat/ChatList.svelte'
  import ChatThread from '$lib/components/chat/ChatThread.svelte'
  import NewGroupDialog from '$lib/components/chat/NewGroupDialog.svelte'
  import type { ChatSummary } from '$lib/api'
  import { chat } from '$lib/chat/store.svelte'
  import { flag } from '$lib/flags'
  import { hrefs } from '$lib/routes'

  let { params = {} }: { params?: { id?: string } } = $props()

  const on = flag('chat.friends.enabled')
  const phone = new MediaQuery('max-width: 767px')
  const id = $derived(params.id ?? null)
  const withUser = $derived(new URLSearchParams($querystring ?? '').get('with'))
  let error = $state('')
  let newGroup = $state(false)

  $effect(() => {
    if (!withUser) return
    void chat.openDm(withUser).then(r => {
      if ('chat' in r) void replace(hrefs.chat(r.chat.id).slice(1))
      else error = r.error
    })
  })

  let now = $state(new Date())
  onMount(() => {
    const t = setInterval(() => (now = new Date()), 30_000)
    return () => clearInterval(t)
  })

  const unread = $derived(chat.unread)
  const known = $derived(id === null || chat.chat(id) !== undefined)
</script>

{#snippet list()}
  <div class="px-5 pt-7 pb-[14px] flex flex-col gap-[14px] max-md:px-4 max-md:pt-[14px]">
    <div class="flex items-end gap-[10px]">
      <h1 class="max-md:hidden type-page-title font-bold leading-[.9]">Chats</h1>
      <span class="max-md:hidden pb-[3px] text-small text-text-muted">{unread} unread</span>
      <button
        type="button"
        onclick={() => (newGroup = true)}
        class="ml-auto shrink-0 h-[38px] px-3 flex items-center gap-[6px] rounded-md border border-line-strong bg-transparent text-text text-label font-semibold cursor-pointer whitespace-nowrap"
        ><UsersRound size={16} strokeWidth={1.8} />New group</button
      >
    </div>
    {#if error}<ErrorText>{error}</ErrorText>{/if}
  </div>
  <div class="grow min-h-0 overflow-y-auto scrollbar-themed px-[10px] flex flex-col gap-[14px]">
    <div class="px-[10px] flex flex-col gap-[14px]"><ChatList selected={id} {now} /></div>
  </div>
  <p class="shrink-0 px-5 pt-[14px] pb-5 border-t border-surface-paused text-caption leading-[1.45] text-text-dim">
    Only friends can message you or add you to groups. Lobby chats close when the lobby does. <a href={hrefs.settings('profile')}
      >Chat settings</a
    >
  </p>
{/snippet}

{#if !$on}
  <Layout title="Chats">
    <main class="grow p-6"><p class="text-text-muted">Chat isn't available yet.</p></main>
  </Layout>
{:else if phone.current && id}
  <div class="h-dvh flex flex-col bg-bg text-text">
    <ChatThread chatId={id} variant="phone" {now} onback={() => void push('/chat')} />
  </div>
{:else}
  {#snippet unreadCount()}<span class="pr-1 text-small text-text-muted whitespace-nowrap">{unread} unread</span>{/snippet}
  <Layout title="Chats" headerAction={unreadCount}>
    <main class="grow min-h-0 flex min-w-0">
      <section
        aria-label="Chats"
        class="flex flex-col min-h-0 w-full md:w-[320px] xl:w-[360px] md:shrink-0 md:border-r border-surface-paused"
      >
        {@render list()}
      </section>
      <div class="hidden md:flex grow min-w-0 flex-col">
        {#if id && known}
          <ChatThread chatId={id} {now} />
        {:else}
          <div class="m-auto max-w-[360px]">
            <EmptyState
              title="Pick a chat"
              text="Your chats with friends, your groups and your lobby's chat are here. Open a friend to start one."
            >
              {#snippet icon()}<MessagesSquare size={24} />{/snippet}
            </EmptyState>
          </div>
        {/if}
      </div>
    </main>
  </Layout>
{/if}

{#if newGroup}
  <NewGroupDialog
    onclose={() => (newGroup = false)}
    oncreated={(c: ChatSummary) => {
      newGroup = false
      void push(hrefs.chat(c.id).slice(1))
    }}
  />
{/if}
