<script lang="ts">
  // The maintenance notice over every page (Layout, ScrollPage) until dismissed for the session;
  // after that the chip in the nav keeps it (MaintenanceChip).
  import { dismissNotice, maintenance } from '$lib/maintenance'
  import MaintenanceBar from './MaintenanceBar.svelte'
</script>

{#if $maintenance && !$maintenance.hidden}
  {@const state = $maintenance}
  <MaintenanceBar {state} ondismiss={() => dismissNotice(state.notice)} />
{/if}
