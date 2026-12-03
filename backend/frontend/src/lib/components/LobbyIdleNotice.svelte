<script lang="ts">
  // "Your lobby closed after N minutes without activity": pushed on /ws/me when the server closed it for idleness
  import { Toast } from '$lib/components/ui/toast/index.js'
  import { me } from '$lib/lobby/sockets'

  const idleClosed = me.idleClosed
  // raw: $state would proxy the message, and a proxy never equals the store's object, so the X did nothing
  let dismissed = $state.raw<unknown>(null)
</script>

{#if $idleClosed && dismissed !== $idleClosed}
  <Toast onclose={() => (dismissed = $idleClosed)}>Your lobby closed after {$idleClosed.minutes} minutes without activity.</Toast>
{/if}
