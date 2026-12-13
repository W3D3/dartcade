<script lang="ts">
  // New group (Chat-Group-New board): a name and some friends, up to 20 people with you.
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Modal } from '$lib/components/ui/modal/index.js'
  import type { ChatSummary } from '$lib/api'
  import { chat } from '$lib/chat/store.svelte'
  import { CHAT_RULES, cleanGroupName } from '$shared/chat'
  import FriendChecklist from './FriendChecklist.svelte'

  let { onclose, oncreated }: { onclose: () => void; oncreated: (chat: ChatSummary) => void } = $props()

  let name = $state('')
  let picked = $state<string[]>([])
  let busy = $state(false)
  let error = $state('')
  const ready = $derived(cleanGroupName(name) !== null && picked.length > 0 && !busy)

  async function create() {
    busy = true
    const r = await chat.createGroup(name, picked)
    busy = false
    if ('chat' in r) oncreated(r.chat)
    else error = r.error
  }
</script>

<Modal title="New group" {onclose} widthClass="md:max-w-[480px]">
  <label class="flex flex-col gap-[6px]">
    <span class="text-small font-semibold">Group name</span>
    <input
      bind:value={name}
      maxlength={CHAT_RULES.groupNameMax}
      placeholder="Tuesday crew"
      class="h-[46px] box-border px-[14px] rounded-[11px] border border-line-strong bg-surface-1 text-text text-body placeholder:text-text-faint"
    />
  </label>
  <div class="flex flex-col gap-[6px]">
    <div class="flex items-baseline">
      <span class="grow text-small font-semibold">Add friends</span>
      {#if picked.length > 0}<span class="text-small text-accent">{picked.length} selected</span>{/if}
    </div>
    <FriendChecklist bind:selected={picked} max={CHAT_RULES.groupMax - 1} />
  </div>
  <p class="text-caption leading-[1.45] text-text-dim">
    Up to {CHAT_RULES.groupMax} people. Only your friends can be added; anyone in the group can add their own friends later.
  </p>
  {#if error}<ErrorText>{error}</ErrorText>{/if}
  {#snippet footer()}
    <div class="w-full flex gap-[10px]">
      <button
        type="button"
        onclick={onclose}
        class="flex-1 h-[50px] rounded-xl border border-line-strong bg-transparent text-text text-body font-semibold cursor-pointer"
        >Cancel</button
      >
      <button
        type="button"
        disabled={!ready}
        onclick={() => void create()}
        class="flex-[1.4] h-[50px] rounded-xl border-0 bg-accent text-accent-fg text-body font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >Create group</button
      >
    </div>
  {/snippet}
</Modal>
