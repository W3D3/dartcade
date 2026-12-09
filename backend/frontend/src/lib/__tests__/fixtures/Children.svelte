<script lang="ts">
  // Stands in for a menu: renders its items at once, with a close that does nothing
  import type { Snippet } from 'svelte'
  let { children }: { children: Snippet<[() => void]> } = $props()
</script>

{@render children(() => {})}
