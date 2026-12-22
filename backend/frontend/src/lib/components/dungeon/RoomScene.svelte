<script lang="ts">
  // The in-run screens (a fight or the boss, treasure, rest, event, the run's end) as the router's
  // scenes: each gets the game, the names and the controls it needs from MatchProps
  import type { MatchProps } from '$lib/components/match/types'
  import { BossFinale } from '$lib/dungeon/bossFinale.svelte'
  import { gameState } from '$lib/gameState'
  import BattleScreen from './BattleScreen.svelte'
  import EventScreen from './EventScreen.svelte'
  import PlaceScreen from './PlaceScreen.svelte'
  import RestScreen from './RestScreen.svelte'
  import RunEndScreen from './RunEndScreen.svelte'
  import TreasureScreen from './TreasureScreen.svelte'

  let props: MatchProps = $props()
  const game = $derived(gameState(props.snapshot).dungeon)
  const names = $derived(props.snapshot.players.map(p => p.name))
  const throwing = $derived({ ...props, onDart: props.canThrow ? props.onDart : () => {} })
  // The boss's last visit plays out on the battle screen before the result
  const finale = new BossFinale(() => game)
  // One branch for a fight and the held finale, so the same BattleScreen (and its dart player) plays on
  const fight = $derived(finale.game ?? (game?.phase === 'battle' && game.battle ? { ...game, battle: game.battle } : null))
  const choosing = $derived({ names, mySeats: props.snapshot.mySeats, host: props.host, viewOnly: props.viewOnly, send: props.send })
</script>

{#if game}
  <div class="flex min-h-0 grow flex-col">
    {#if fight}
      <BattleScreen game={fight} battle={fight.battle} {names} {...throwing} onsettled={finale.game ? () => finale.release() : null} />
    {:else if game.phase === 'treasure'}
      <TreasureScreen {game} {...choosing} />
    {:else if game.phase === 'rest'}
      <RestScreen {game} {names} {...throwing} />
    {:else if game.phase === 'event'}
      <EventScreen {game} {...choosing} />
    {:else if game.phase === 'place'}
      <PlaceScreen {game} {names} {...throwing} />
    {:else if game.phase === 'ended'}
      <RunEndScreen {game} {names} {...props} />
    {/if}
    {#if props.host && !props.viewOnly && game.phase !== 'ended'}
      <!-- DEV until the run is balanced: walks a run to its end without playing each room. In the
           column under the screen, not over it: laid on the bottom-left it covered Undo on a phone -->
      <button
        type="button"
        class="m-1 shrink-0 self-start rounded-lg portrait:m-0.5 portrait:text-xs border-2 border-dashed border-dg-hp bg-dg-bg px-3 py-1 font-display text-sm font-bold uppercase text-dg-hp portrait:py-0.5"
        onclick={() => props.send({ type: 'dungeon_dev_resolve' })}>DEV: resolve this room</button
      >
    {/if}
  </div>
{/if}
