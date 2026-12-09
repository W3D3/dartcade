<script lang="ts">
  // Chat for the whole app (mounted once in App.svelte): starts the chat store for the signed-in
  // user while chat.friends.enabled or chat.ingame.enabled is on, feeds it the /ws/me pushes, and toasts a new line from someone
  // else unless that chat is on screen or muted. No toast over a match: the match chat has its own.
  import { onDestroy, onMount } from 'svelte'
  import { get } from 'svelte/store'
  import { location } from 'svelte-spa-router'
  import Toast from '$lib/components/ui/toast/toast.svelte'
  import type { ChatMessage } from '$lib/api'
  import { currentUser } from '$lib/auth'
  import { chat } from '$lib/chat/store.svelte'
  import { lineOf } from '$lib/chat/view'
  import { flag } from '$lib/flags'
  import { me } from '$lib/lobby/sockets'
  import { hrefs } from '$lib/routes'
  import { createToast } from '$lib/toast'

  // The store runs while either kind of chat is on; the server serves and pushes only the kinds that are
  const friends = flag('chat.friends.enabled')
  const inGame = flag('chat.ingame.enabled')
  const toast = createToast<ChatMessage>(6000)

  $effect(() => {
    const id = $currentUser?.id ?? null
    if (id && ($friends || $inGame)) {
      if (chat.myId !== id) void chat.start(id)
    } else if (chat.myId !== null) chat.reset()
  })

  // Back to this browser tab: the chat on screen is read now
  $effect(() => {
    const back = () => {
      if (document.visibilityState === 'visible') void chat.readOnScreen()
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  })

  // A friend's first line, once the list caught up with it: a call, so it toasts once
  onMount(() => {
    chat.onArrived = m => {
      if (!chat.chat(m.chatId)?.muted && !chat.onScreen(m.chatId) && !get(location).startsWith('/session/')) toast.show(m)
    }
    return () => {
      chat.onArrived = null
    }
  })

  const seen = get(me.chat)
  onDestroy(
    me.chat.subscribe(push => {
      if (!push || push === seen || chat.myId === null) return
      const fresh = chat.receive(push)
      if (!fresh || !chat.listed(fresh.chatId) || chat.chat(fresh.chatId)?.muted || chat.onScreen(fresh.chatId)) return
      if (get(location).startsWith('/session/')) return
      toast.show(fresh)
    }),
  )
</script>

{#if $toast}
  {@const m = $toast.value}
  <Toast
    actionLabel="Reply"
    onaction={() => {
      // Before the dismiss: m reads the toast, which the dismiss empties. A lobby's chat lives in
      // the lobby (the Chats page is friends chat only)
      const to = chat.chat(m.chatId)?.kind === 'lobby' ? hrefs.lobby('panel=chat') : hrefs.chat(m.chatId)
      toast.dismiss()
      window.location.hash = to
    }}
    onclose={toast.dismiss}
  >
    <b class="text-text">{m.sender?.name}</b>
    <span class="line-clamp-2 wrap-break-word">{lineOf(m)}</span>
  </Toast>
{/if}
