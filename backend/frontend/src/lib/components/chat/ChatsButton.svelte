<script lang="ts">
  // The Chats button beside Friends in the side nav (Chat board): lime while the Chats page is
  // open, with the unread count in red. Only while chat is on.
  import { MessageSquare } from '@lucide/svelte'
  import { location } from 'svelte-spa-router'
  import NavBadge from '../NavBadge.svelte'
  import { chat } from '$lib/chat/store.svelte'
  import { flag } from '$lib/flags'
  import { hrefs } from '$lib/routes'

  const on = flag('chat.friends.enabled')
  const active = $derived($location.startsWith('/chat'))
  const unread = $derived(chat.unread)
</script>

{#if $on}
  <a
    href={hrefs.chat()}
    aria-label={unread > 0 ? `Chats: ${unread} unread` : 'Chats'}
    title="Chats"
    aria-current={active ? 'page' : undefined}
    class="relative shrink-0 size-10 box-border flex items-center justify-center rounded-md border
     {active
      ? 'border-accent-line-strong bg-accent-tint text-accent'
      : 'border-line bg-transparent text-ink-2 hover:text-text hover:bg-surface-active'}"
  >
    <MessageSquare size={18} strokeWidth={1.8} />
    {#if unread > 0}<NavBadge count={unread} hidden label="" class="absolute -top-1 -right-1 border-2 border-surface-1" />{/if}
  </a>
{/if}
