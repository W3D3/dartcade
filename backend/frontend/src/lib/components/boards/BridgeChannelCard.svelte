<script lang="ts">
  // The board's bridge release channel (behind bridge.channels.enabled): Stable, or Early access, which
  // is also offered the bridge releases marked pre-release (docs/superpowers/specs/2026-12-16-bridge-channels.md).
  import { api, type Board } from '$lib/api'
  import { FlaskConical } from '@lucide/svelte'
  import SectionCard from './SectionCard.svelte'
  import SettingSwitch from '$lib/components/SettingSwitch.svelte'
  import { EARLY_ACCESS_NOTE } from '$lib/boards'

  let { board, onchanged, class: className = '' }: { board: Board; onchanged: () => Promise<void> | void; class?: string } = $props()

  async function set(early: boolean) {
    await api
      .PATCH('/api/boards/{id}/bridge-channel', { params: { path: { id: board.id } }, body: { channel: early ? 'early' : 'stable' } })
      .catch(() => null)
    await onchanged()
  }
</script>

<SectionCard title="Bridge updates" icon={FlaskConical} class={className}>
  <SettingSwitch
    id="board-bridge-channel"
    label="Early access"
    sub="Get new bridge versions before everybody else."
    checked={board.bridgeChannel === 'early'}
    onchange={set}
  />
  {#if board.bridgeChannel === 'early' || board.bridgeUpdate.earlyAccess}
    <p class="text-[13.5px] leading-[1.45] text-text-muted" role="note">{EARLY_ACCESS_NOTE}</p>
  {/if}
</SectionCard>
