<script lang="ts">
  // A group's Members (Chat-Group board): who is in it, and Add friends (your own, up to 20 people).
  import Avatar from '$lib/components/Avatar.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Modal } from '$lib/components/ui/modal/index.js'
  import type { ChatSummary } from '$lib/api'
  import { chat } from '$lib/chat/store.svelte'
  import { membersLine } from '$lib/chat/view'
  import { CHAT_RULES } from '$shared/chat'
  import FriendChecklist from './FriendChecklist.svelte'

  let { summary, myId, onclose }: { summary: ChatSummary; myId: string; onclose: () => void } = $props()

  const members = $derived(summary.members ?? [])
  let adding = $state(false)
  let picked = $state<string[]>([])
  let busy = $state(false)
  let error = $state('')

  async function add() {
    busy = true
    error = (await chat.addMembers(summary.id, picked)) ?? ''
    busy = false
    if (!error) {
      picked = []
      adding = false
    }
  }
</script>

<Modal title="Members" subtitle={membersLine(members, myId)} {onclose} widthClass="md:max-w-[480px]">
  <ul class="flex flex-col gap-[2px]">
    {#each members as m (m.id)}
      <li class="flex items-center gap-3 min-h-12 px-[10px]">
        <Avatar name={m.name} face={{ avatar: m.avatar, userId: m.id }} size={32} />
        <span class="grow text-body font-semibold truncate">{m.id === myId ? `${m.name} (you)` : m.name}</span>
      </li>
    {/each}
  </ul>
  {#if adding}
    <div class="flex flex-col gap-[6px]">
      <div class="flex items-baseline">
        <span class="grow text-small font-semibold">Add friends</span>
        {#if picked.length > 0}<span class="text-small text-accent">{picked.length} selected</span>{/if}
      </div>
      <FriendChecklist bind:selected={picked} exclude={members.map(m => m.id)} max={CHAT_RULES.groupMax - members.length} />
    </div>
  {/if}
  {#if error}<ErrorText>{error}</ErrorText>{/if}
  {#snippet footer()}
    {#if !adding}
      <button
        type="button"
        disabled={members.length >= CHAT_RULES.groupMax}
        onclick={() => (adding = true)}
        class="w-full h-[50px] rounded-xl border border-line-strong bg-transparent text-text text-body font-semibold cursor-pointer disabled:opacity-40"
        >{members.length >= CHAT_RULES.groupMax ? `The group is full (${CHAT_RULES.groupMax})` : 'Add friends'}</button
      >
    {:else}
      <button
        type="button"
        disabled={picked.length === 0 || busy}
        onclick={() => void add()}
        class="w-full h-[50px] rounded-xl border-0 bg-accent text-accent-fg text-body font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >Add {picked.length > 0 ? picked.length : ''} to the group</button
      >
    {/if}
  {/snippet}
</Modal>
