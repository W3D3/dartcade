<script lang="ts">
  // The board's bridge release channel (behind bridge.channels.enabled), picked from the one list in
  // $shared/bridgeChannels.ts (docs/superpowers/specs/2026-12-16-bridge-channels.md).
  import { api, type Board } from '$lib/api'
  import { FlaskConical } from '@lucide/svelte'
  import SectionCard from './SectionCard.svelte'
  import { Select } from '$lib/components/ui/select/index.js'
  import { BRIDGE_CHANNELS, bridgeChannel } from '$shared/bridgeChannels'

  let { board, onchanged, class: className = '' }: { board: Board; onchanged: () => Promise<void> | void; class?: string } = $props()

  const options = BRIDGE_CHANNELS.map(c => ({ value: c.id, label: c.label }))
  const picked = $derived(bridgeChannel(board.bridgeChannel))
  // A board switched back keeps its build until the new channel passes it: its channel's warning stays
  const warning = $derived(picked.warning ?? bridgeChannel(board.bridgeUpdate.channel).warning)

  async function set(channel: string) {
    await api.PATCH('/api/boards/{id}/bridge-channel', { params: { path: { id: board.id } }, body: { channel } }).catch(() => null)
    await onchanged()
  }
</script>

<SectionCard title="Bridge updates" icon={FlaskConical} class={className}>
  <div class="flex flex-col gap-2">
    <span aria-hidden="true" class="text-[15px] text-text">Release channel</span>
    <Select label="Release channel" {options} value={picked.id} onchange={set} class="w-full sm:w-[240px]" />
    <span class="text-[13px] text-text-dim">{picked.description}</span>
  </div>
  {#if warning}
    <p class="text-[13.5px] leading-[1.45] text-text-muted" role="note">{warning}</p>
  {/if}
</SectionCard>
