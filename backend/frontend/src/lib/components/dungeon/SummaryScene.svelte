<script lang="ts">
  // The run summary while the deciding visit waits for Finish; once the game is over GameDisplay shows
  // it with its buttons
  import { gameState } from '$lib/gameState'
  import type { MatchProps } from '$lib/components/match/types'
  import RunSummary from './RunSummary.svelte'

  let { snapshot }: MatchProps = $props()
  const game = $derived(gameState(snapshot).dungeon)
</script>

{#if game?.summary}
  <!-- From lg up the summary scrolls inside the screen, which never scrolls itself -->
  <main
    class="flex min-h-0 grow flex-col overflow-y-auto bg-dg-bg p-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:p-5 lg:overflow-hidden"
  >
    <div class="lg:min-h-0 lg:overflow-y-auto">
      <RunSummary summary={game.summary} names={snapshot.players.map(p => p.name)} darts={game.totalDarts} />
    </div>
  </main>
{/if}
