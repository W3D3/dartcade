<script lang="ts">
  // BattleScreen whose game a DOM test changes in place (`set`), so its player sees darts arrive one by one
  import type { DungeonGame } from '$lib/api/game-ws'
  import { untrack } from 'svelte'
  import BattleScreen from '$lib/components/dungeon/BattleScreen.svelte'
  import { fight } from './dungeonFixtures'

  let { initial, onNext = () => {} }: { initial: DungeonGame; onNext?: () => void } = $props()
  let game = $state(untrack(() => initial))
  export function set(next: DungeonGame): void {
    game = next
  }
</script>

<BattleScreen {...fight(game)} {onNext} />
