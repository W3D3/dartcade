<script lang="ts">
  // A line you sent that the server hasn't confirmed: "Sending…", or refused with why, Retry and Discard.
  import { enter } from '$lib/chat/motion'
  import type { PendingMessage } from '$lib/chat/view'
  import { timeOf } from '$lib/chat/view'

  let { pending, onretry, ondiscard }: { pending: PendingMessage; onretry: () => void; ondiscard: () => void } = $props()
</script>

<div class="flex flex-col items-end gap-[3px] {enter('mine')}">
  <div
    class="motion-safe:transition-opacity max-w-[78%] py-[9px] px-[14px] text-body leading-[1.45] whitespace-pre-wrap wrap-break-word rounded-[18px_18px_6px_18px] border
     {pending.failed ? `bg-transparent border-danger-line ${enter('shake')}` : 'bg-accent-tint border-accent-line-strong opacity-70'}"
  >
    {pending.text}
  </div>
  {#if pending.failed}
    <span class="px-1 text-micro text-danger-text flex gap-2"
      >{pending.error ?? 'Not sent'} ·
      <button type="button" class="border-0 bg-transparent p-0 text-accent cursor-pointer" onclick={onretry}>Retry</button>
      <button type="button" class="border-0 bg-transparent p-0 text-text-muted cursor-pointer" onclick={ondiscard}>Discard</button></span
    >
  {:else}
    <span class="px-1 text-micro text-text-dim">{timeOf(pending.at)} · Sending…</span>
  {/if}
</div>
