<!-- The three darts of a player's round on this double: lit for a hit, dim until thrown or missed. -->
<script lang="ts">
  import type { Pip } from '$lib/bobs27/view'

  let { pips, size = 'size-3', lit = 'bg-accent' }: { pips: Pip[]; size?: string; lit?: string } = $props()
</script>

<span class="flex gap-[3px]" role="img" aria-label="{pips.filter(p => p === 'hit').length} of 3 hit">
  {#each pips as p, i (i)}<span class="{size} rounded-full {p === 'hit' ? lit : 'bg-line-2'}"></span>{/each}
</span>
