<script lang="ts">
  // An event or a won fight gave a segment item: the hero up throws one dart and the item goes on the number it hits (a full
  // number passes it on clockwise, a miss throws again). Once it sits, the takeout moves the party on.
  // The board takes the dart as in a rest room, so a party entering darts by hand can place it too.
  import type { DungeonGame } from '$lib/api/game-ws'
  import type { MatchControls } from '$lib/components/match/types'
  import { termEntry } from '$lib/dungeon/glossary'
  import RoomStage from './RoomStage.svelte'
  import Tip from './Tip.svelte'
  import VisitPanel from './VisitPanel.svelte'

  let { game, names, ...controls }: MatchControls & { game: DungeonGame; names: string[] } = $props()
  const placing = $derived(game.placing)
  const name = $derived(placing ? (game.itemNames[placing.item] ?? placing.item) : '')
</script>

{#if placing}
  <main
    class="flex min-h-0 grow flex-col gap-3 overflow-y-auto bg-dg-bg p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-dg-text md:p-5 portrait:gap-2 portrait:overflow-hidden portrait:p-2 lg:landscape:grid lg:landscape:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:landscape:grid-rows-[minmax(0,1fr)] lg:landscape:gap-x-3.5 lg:landscape:overflow-hidden"
    data-testid="dungeon-place"
  >
    <div class="flex flex-col gap-3 portrait:shrink-0 portrait:gap-2 lg:min-h-0 lg:landscape:overflow-y-auto">
      <RoomStage
        class="h-[220px] shrink-0 md:h-[320px] [--stage-h:clamp(80px,14dvh,220px)] portrait:h-(--stage-h) portrait:md:h-(--stage-h)"
        label="Event room: the party in front of the board"
        heroes={game.heroes}
        prop="well"
        propScale={1.5}
        glow="111,98,133"
      />
      <section
        class="flex flex-col gap-2 rounded-xl border border-dg-dim bg-[#0e0a14] px-5 py-4 portrait:gap-1 portrait:px-3 portrait:py-2"
        aria-live="polite"
      >
        <h2 class="font-display text-xl font-bold uppercase tracking-wider text-dg-gold portrait:text-base/tight">
          <Tip entry={termEntry(placing.fight ? 'itemFound' : 'placeItem')}
            >{placing.fight ? 'Segment item found: ' : ''}Place the {name}</Tip
          >
        </h2>
        {#if placing.placed}
          <p class="text-base md:text-lg portrait:text-sm" data-testid="placed">
            The {name} sits on
            <span class="font-display font-bold text-dg-gold">{placing.placed.number === 25 ? 'the bull' : placing.placed.number}</span>. It
            fires for every hero who hits that number. Take your darts out to go on.
          </p>
        {:else}
          <p class="text-base md:text-lg portrait:text-sm">
            {names[game.currentPlayer]}, throw one dart: the {name} goes on the number you hit and fires for every hero who hits it for the rest
            of the run. A number that already holds an item passes it on clockwise; a miss throws again.
          </p>
        {/if}
      </section>
    </div>
    <div
      class="flex flex-col gap-3 rounded-xl border border-dg-line bg-dg-panel p-3 portrait:min-h-0 portrait:flex-1 portrait:gap-1.5 portrait:p-2 lg:min-h-0"
    >
      <VisitPanel {...controls} darts={game.currentVisitDarts} fit={controls.layout === 'phone' || controls.layout === 'portrait'} />
    </div>
  </main>
{/if}
