<script lang="ts">
  // The thread's More (Chat board): View profile, Mute this chat, Block, Report. Report sends the
  // friend's newest line to the moderators, who see the lines around it too.
  import { Ellipsis } from '@lucide/svelte'
  import ReasonModal from '$lib/components/admin/ReasonModal.svelte'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import MenuItem from '$lib/components/lobby/MenuItem.svelte'
  import PopoverMenu from '$lib/components/lobby/PopoverMenu.svelte'
  import type { ChatSummary } from '$lib/api'
  import { chat, type Thread } from '$lib/chat/store.svelte'
  import { hrefs } from '$lib/routes'

  let { summary, thread, myId }: { summary: ChatSummary; thread: Thread | undefined; myId: string } = $props()

  const peer = $derived(summary.peer)
  const blocked = $derived(peer !== null && chat.blocked.some(u => u.id === peer.id))
  const reportable = $derived(thread?.messages.findLast(m => m.sender && m.sender.id !== myId && !m.removed) ?? null)
  let asking = $state<'block' | 'report' | null>(null)
  let note = $state('')
</script>

<PopoverMenu
  label="More"
  triggerLabel="More"
  align="right"
  width={220}
  triggerClass="size-10 shrink-0 flex items-center justify-center rounded-[10px] border border-line-chip bg-transparent text-ink-2 cursor-pointer hover:text-text"
>
  {#snippet trigger()}<Ellipsis size={18} />{/snippet}
  {#snippet children(close: () => void)}
    {#if peer}
      <MenuItem
        label="View profile"
        onclick={() => {
          close()
          window.location.hash = hrefs.profile(peer.id)
        }}
      />
    {/if}
    <MenuItem
      label={summary.muted ? 'Unmute this chat' : 'Mute this chat'}
      onclick={() => {
        close()
        void chat.mute(summary.id, !summary.muted)
      }}
    />
    {#if peer}
      <MenuItem
        label={blocked ? `Unblock ${summary.title}` : `Block ${summary.title}`}
        danger={!blocked}
        onclick={() => {
          close()
          if (blocked) void chat.unblock(peer.id)
          else asking = 'block'
        }}
      />
    {/if}
    <MenuItem
      label="Report"
      danger
      disabled={reportable === null}
      onclick={() => {
        close()
        asking = 'report'
      }}
    />
  {/snippet}
</PopoverMenu>

{#if note}<span role="status" class="sr-only">{note}</span>{/if}

{#if asking === 'block' && peer}
  <ConfirmModal
    title="Block {summary.title}?"
    body="Neither of you can message the other, and you no longer see their lines in lobby and match chats. They aren't told. You can unblock them here or in Settings."
    confirmLabel="Block"
    cancelLabel="Cancel"
    danger
    onconfirm={() => {
      asking = null
      void chat.block(peer.id)
    }}
    oncancel={() => (asking = null)}
  />
{:else if asking === 'report' && reportable}
  <ReasonModal
    title="Report {summary.title}"
    subtitle="The moderators see their last message and the lines around it. They aren't told who reported it."
    confirmLabel="Report"
    placeholder="What's wrong with it?"
    onconfirm={(reason: string) => {
      asking = null
      void chat.report(reportable.id, reason).then(ok => (note = ok ? 'Reported. Thanks for telling us.' : 'Could not report it'))
    }}
    oncancel={() => (asking = null)}
  />
{/if}
