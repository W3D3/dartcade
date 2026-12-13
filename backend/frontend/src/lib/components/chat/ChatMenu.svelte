<script lang="ts">
  // The thread's More (Chat, Chat-Group boards): View profile, Mute this chat, Block, Report; a
  // group's Rename and Leave group. Report sends the newest line of someone else to the moderators,
  // who see the lines around it too.
  import { Ellipsis } from '@lucide/svelte'
  import ReasonModal from '$lib/components/admin/ReasonModal.svelte'
  import ConfirmModal from '$lib/components/ConfirmModal.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Modal } from '$lib/components/ui/modal/index.js'
  import { push } from 'svelte-spa-router'
  import { CHAT_RULES } from '$shared/chat'
  import MenuItem from '$lib/components/lobby/MenuItem.svelte'
  import PopoverMenu from '$lib/components/lobby/PopoverMenu.svelte'
  import type { ChatSummary } from '$lib/api'
  import { chat, type Thread } from '$lib/chat/store.svelte'
  import { drawerChatId } from '$lib/friends/drawer'
  import { hrefs } from '$lib/routes'

  let { summary, thread, myId }: { summary: ChatSummary; thread: Thread | undefined; myId: string } = $props()

  const peer = $derived(summary.peer)
  const blocked = $derived(peer !== null && chat.blocked.some(u => u.id === peer.id))
  const reportable = $derived(thread?.messages.findLast(m => m.sender && m.sender.id !== myId && !m.removed) ?? null)
  let asking = $state<'block' | 'report' | 'rename' | 'leave' | null>(null)
  let note = $state('')
  const group = $derived(summary.kind === 'group')
  let newName = $state('')
  let renameError = $state('')

  async function rename() {
    renameError = (await chat.renameGroup(summary.id, newName)) ?? ''
    if (!renameError) asking = null
  }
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
    {#if group}
      <MenuItem
        label="Rename group"
        onclick={() => {
          close()
          newName = summary.title
          renameError = ''
          asking = 'rename'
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
    {#if group}
      <MenuItem
        label="Leave group"
        danger
        onclick={() => {
          close()
          asking = 'leave'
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
{:else if asking === 'rename'}
  <Modal title="Rename group" onclose={() => (asking = null)} widthClass="md:max-w-[420px]">
    <input
      bind:value={newName}
      maxlength={CHAT_RULES.groupNameMax}
      aria-label="Group name"
      class="h-[46px] box-border px-[14px] rounded-[11px] border border-line-strong bg-surface-1 text-text text-body"
    />
    {#if renameError}<ErrorText>{renameError}</ErrorText>{/if}
    {#snippet footer()}
      <button
        type="button"
        onclick={() => void rename()}
        class="w-full h-[50px] rounded-xl border-0 bg-accent text-accent-fg text-body font-bold cursor-pointer">Save</button
      >
    {/snippet}
  </Modal>
{:else if asking === 'leave'}
  <ConfirmModal
    title="Leave {summary.title}?"
    body="You stop getting its messages and it goes from your chats. Someone in it can add you again."
    confirmLabel="Leave group"
    cancelLabel="Cancel"
    danger
    onconfirm={() => {
      asking = null
      void chat.leaveGroup(summary.id).then(ok => {
        if (!ok) return
        // Back to the list, on the Chats page or in the drawer
        drawerChatId.update(id => (id === summary.id ? null : id))
        if (location.hash.startsWith('#/chat/')) void push('/chat')
      })
    }}
    oncancel={() => (asking = null)}
  />
{:else if asking === 'report' && reportable}
  <ReasonModal
    title="Report {group ? (reportable.sender?.name ?? summary.title) : summary.title}"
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
