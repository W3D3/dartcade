<script lang="ts">
  // Mounts the callout layer with a snapshot a test can replace, as a match screen receives them.
  import CalloutLayer from '../../components/callouts/CalloutLayer.svelte'
  import type { Snapshot } from '../../ws'

  let { first, callout180 = true }: { first: Snapshot; callout180?: boolean } = $props()
  // svelte-ignore state_referenced_locally
  let snapshot = $state.raw(first)
  export function push(next: Snapshot) {
    snapshot = next
  }
</script>

<CalloutLayer {snapshot} settings={{ callout180, calloutLeg: true, calloutMatch: true }} />
