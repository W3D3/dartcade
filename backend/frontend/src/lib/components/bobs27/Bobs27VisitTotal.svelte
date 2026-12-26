<!--
  What the open visit has done so far, big under the board: "This visit +18 on D9". Before a hit, when
  a miss of all three would put the thrower out, it says so in red with what the miss costs.
-->
<script lang="ts">
  import type { Bobs27Game } from '$lib/api/game-ws'
  import { deltaText, mustHit, targetLabel, targetOf, valueOf } from '$lib/bobs27/view'

  let { game, compact = false }: { game: Bobs27Game; compact?: boolean } = $props()
  const target = $derived(targetOf(game))
  const danger = $derived(mustHit(game, game.currentPlayer))
  const value = $derived(danger ? deltaText(-valueOf(target)) : `+${game.hits * valueOf(target)}`)
  const side = $derived(compact ? 'left-[14px] text-xs' : 'left-5 text-sm')
</script>

<div
  role="status"
  class="shrink-0 relative box-border flex items-center justify-center bg-surface-panel border
         {danger ? 'border-danger-line' : 'border-line-2'} {compact ? 'h-12 rounded-lg' : 'rounded-card px-[18px] py-[10px]'}"
>
  <span class="absolute top-1/2 -translate-y-1/2 {side} label-caps {danger ? 'text-live-text font-bold' : 'text-text-muted'}"
    >{danger ? 'Must hit' : 'This visit'}</span
  >
  <span
    class="font-display font-bold leading-[.85] {compact ? 'text-checkout' : 'text-6xl xl:text-8xl'}
           {danger ? 'text-live-text' : game.hits > 0 ? 'text-accent' : 'text-text-dim'}">{value}</span
  >
  <span class="absolute top-1/2 -translate-y-1/2 {compact ? 'right-[14px] text-xs' : 'right-5 text-sm'} label-caps text-text-muted"
    >on {targetLabel(target)}</span
  >
</div>
