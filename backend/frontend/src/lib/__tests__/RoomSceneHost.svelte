<script lang="ts">
  // RoomScene whose game a DOM test changes in place (`set`), as the game socket's snapshots would
  import type { DungeonGame } from '$lib/api/game-ws'
  import type { MatchProps } from '$lib/components/match/types'
  import { untrack } from 'svelte'
  import RoomScene from '$lib/components/dungeon/RoomScene.svelte'
  import { controls, names, send } from './dungeonFixtures'

  let { initial }: { initial: DungeonGame } = $props()
  let game: DungeonGame = $state(untrack((): DungeonGame => initial))
  export function set(next: DungeonGame): void {
    game = next
  }
  const snapshot = $derived({ gameId: 'dungeon', game, players: names.map(name => ({ name })), mySeats: [0] })
  // Only what RoomScene reads; the rest of MatchProps is the match screen's, so the object is cast
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
  const scene: MatchProps = $derived({ ...controls, snapshot, host: false, viewOnly: false, send } as unknown as MatchProps)
</script>

<RoomScene {...scene} />
