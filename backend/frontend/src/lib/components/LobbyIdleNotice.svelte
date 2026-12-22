<script lang="ts">
  // "Your lobby closed after N minutes without activity": pushed on /ws/me when the server closed it for idleness
  import { Toast } from '$lib/components/ui/toast/index.js'
  import { dismissedIdle, lobbyClosedNotice } from '$lib/lobby/closedNotice'
  import { me } from '$lib/lobby/sockets'

  const idleClosed = me.idleClosed
</script>

{#if $idleClosed && $dismissedIdle !== $idleClosed}
  <Toast
    onclose={() => {
      dismissedIdle.set($idleClosed)
      lobbyClosedNotice.set(null)
    }}
  >
    Your lobby closed after {$idleClosed.minutes} minutes without activity.
  </Toast>
{:else if $lobbyClosedNotice}
  <Toast onclose={() => lobbyClosedNotice.set(null)}>{$lobbyClosedNotice}</Toast>
{/if}
