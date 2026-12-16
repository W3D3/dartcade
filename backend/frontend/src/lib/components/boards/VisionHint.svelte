<script lang="ts">
  // Shown on an online Board Manager board whose bridge predates the source switch: the Source card
  // (Dartcade Vision) only appears once the bridge is updated.
  let { updateAvailable }: { updateAvailable: boolean } = $props()
</script>

<p class="px-[14px] py-3 rounded-lg bg-surface-inset text-[14px] leading-[1.45] text-ink-2">
  Want Dartcade Vision on this board? Its bridge is too old to switch.
  {updateAvailable ? 'Use Update bridge above, then' : 'Update the bridge to the latest version, then'}
  the Source card appears here.
</p>
