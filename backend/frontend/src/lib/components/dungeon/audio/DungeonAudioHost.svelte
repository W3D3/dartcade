<script lang="ts">
  // Switches the Dungeon's sound on for as long as the live match screen is open (no markup). The big screen
  // never mounts it, so it stays silent: it is view only.
  import { useDungeonAudio } from '$lib/dungeon/audio/session.svelte'
  import type { GameSettings } from '$lib/gameSettings.js'

  let { settings }: { settings: GameSettings } = $props()
  useDungeonAudio(() => settings)
</script>
