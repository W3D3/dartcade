<!-- The double everyone throws at this round and what a hit is worth: "Everyone throws at D12 worth 24". -->
<script lang="ts">
  import type { Bobs27Game } from '$lib/api/game-ws'
  import { targetLabel, targetOf, valueOf } from '$lib/bobs27/view'

  let { game }: { game: Bobs27Game } = $props()
  const target = $derived(targetOf(game))
</script>

<div class="shrink-0 flex items-center justify-center gap-[14px]">
  <span class="text-sm label-caps text-text-muted">{game.seats.length > 1 ? 'Everyone throws at' : 'Throw at'}</span>
  <span class="font-display font-bold text-5xl leading-none text-accent">{targetLabel(target)}</span>
  <span class="text-sm text-ink-2">worth {valueOf(target)}</span>
</div>
