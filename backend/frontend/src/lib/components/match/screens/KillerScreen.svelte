<script lang="ts">
  // Placeholder until Killer's match screen lands; the mode stays behind gamemode.killer.enabled (off) meanwhile.
  import type { MatchProps } from '../types'

  let { snapshot }: MatchProps = $props()
</script>

<main class="flex flex-1 items-center justify-center p-6 text-body text-text-muted">
  {snapshot.gameId === 'killer' ? 'Killer’s match screen is not built yet.' : ''}
</main>
