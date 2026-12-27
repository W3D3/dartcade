<!--
  Bomb Defusal's match screen. shortcut: a placeholder while the mode is behind its flag with no Play
  card; the screen built from the Defuse-* artboards replaces it in the client PR.
-->
<script lang="ts">
  import { gameState } from '$lib/gameState'
  import type { MatchProps } from '../types'

  let { snapshot }: MatchProps = $props()
  const game = $derived(gameState(snapshot).defuse)
</script>

{#if game}
  <main class="grow min-h-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
    <h2 class="text-body font-semibold">Bomb Defusal</h2>
    <p class="text-small text-text-muted">This screen is still being built.</p>
  </main>
{/if}
