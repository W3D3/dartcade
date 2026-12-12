<script lang="ts">
  // Over the effects while a board light is paired: it stays steady while darts are thrown, so the
  // player knows why an effect doesn't show on it.
  import { Info } from '@lucide/svelte'
  import { boardLightNote, type DeviceRole } from '$lib/lights/view'

  let { devices }: { devices: readonly { role: DeviceRole }[] } = $props()

  const note = $derived(boardLightNote(devices))
</script>

{#if note}
  <p role="note" class="flex items-start gap-2 p-3 rounded-lg bg-surface-active border border-line-2 text-small text-text-muted">
    <Info size={16} class="shrink-0 mt-[2px] text-accent" />
    <span>{note}</span>
  </p>
{/if}
