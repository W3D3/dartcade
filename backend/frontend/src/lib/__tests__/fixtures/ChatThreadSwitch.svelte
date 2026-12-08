<script lang="ts">
  // ChatThread with a button that switches its chat, as the Chats page does when you pick another.
  import ChatThread from '$lib/components/chat/ChatThread.svelte'

  let chatId = $state('c1')
</script>

<button type="button" onclick={() => (chatId = 'c2')}>switch</button>
<ChatThread {chatId} now={new Date()} />
