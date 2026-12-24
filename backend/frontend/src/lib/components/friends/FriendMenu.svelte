<script lang="ts">
  // The ⋯ on a friend's row: Message (while chat is on: the DM in the Friends drawer), Remove friend (asks first). View profile comes later.
  import { Ellipsis } from '@lucide/svelte'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import MenuItem from '$lib/components/lobby/MenuItem.svelte'
  import PopoverMenu from '$lib/components/lobby/PopoverMenu.svelte'

  import { flag } from '$lib/flags'
  import { hrefs } from '$lib/routes'
  import { openDrawerChat } from '$lib/friends/drawer'

  let { name, id, onremove }: { name: string; id: string; onremove: () => void } = $props()
  const chatOn = flag('chat.friends.enabled')
  let confirming = $state(false)
</script>

<PopoverMenu
  label="More for {name}"
  triggerLabel="More for {name}"
  align="right"
  width={200}
  triggerClass="relative w-9 h-11 md:w-10 md:h-10 flex items-center justify-center bg-transparent border-0 rounded-sm text-text-muted cursor-pointer hover:bg-surface-hover"
>
  {#snippet trigger()}<Ellipsis size={20} />{/snippet}
  {#snippet children(close: () => void)}
    {#if $chatOn}
      <MenuItem
        label="Message"
        onclick={async () => {
          close()
          // Refused (no longer friends, blocked): the Chats page says why
          if (await openDrawerChat(id)) window.location.hash = `${hrefs.chat()}?with=${encodeURIComponent(id)}`
        }}
      />
    {/if}
    <MenuItem
      label="Remove friend"
      danger
      onclick={() => {
        close()
        confirming = true
      }}
    />
  {/snippet}
</PopoverMenu>

{#if confirming}
  <ConfirmModal
    title="Remove {name}?"
    body="You stop seeing each other's status. Either of you can send a new request later."
    confirmLabel="Remove friend"
    cancelLabel="Keep"
    danger
    onconfirm={() => {
      confirming = false
      onremove()
    }}
    oncancel={() => (confirming = false)}
  />
{/if}
