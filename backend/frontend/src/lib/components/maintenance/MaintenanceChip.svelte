<script lang="ts">
  // The maintenance notice folded to a dot: in the nav once the banner was dismissed, on the match
  // screen (`always`) in its place, so the board never moves. Tap or hover for the whole notice.
  import { Wrench } from '@lucide/svelte'
  import Tooltip from '$lib/components/Tooltip.svelte'
  import { maintenance } from '$lib/maintenance'

  let { always = false, class: className = '' }: { always?: boolean; class?: string } = $props()
  const lines = $derived(
    $maintenance ? [$maintenance.notice.message, $maintenance.window, $maintenance.status].filter(l => l !== null) : [],
  )
</script>

{#if $maintenance && (always || $maintenance.hidden)}
  {@const warning = $maintenance.notice.tone === 'warning'}
  <Tooltip
    {lines}
    label="Maintenance notice"
    class="relative shrink-0 size-9 inline-flex items-center justify-center rounded-sm border cursor-pointer {warning
      ? 'border-warn-line bg-warn-soft text-warn'
      : 'border-line-3 bg-surface-1 text-text-muted'} {className}"
  >
    {#snippet trigger()}
      <Wrench size={16} aria-hidden="true" />
      <span class="absolute top-1 right-1 size-[6px] rounded-full {warning ? 'bg-warn' : 'bg-accent'}" aria-hidden="true"></span>
    {/snippet}
  </Tooltip>
{/if}
