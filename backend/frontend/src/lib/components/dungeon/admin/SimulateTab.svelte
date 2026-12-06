<!--
  Simulate and Play it in one place (#/admin/dungeon/simulate): bot runs on the content as it is saved, and a real run on your board with it.
  The editors keep their own Simulate, which tries the form's unsaved draft.
-->
<script lang="ts">
  import TestPanel from '../content/TestPanel.svelte'
  import { RunTester } from '$lib/dungeon/content/runs.svelte'

  const runs = new RunTester()
</script>

<p class="text-sm text-text-muted">
  Both use what is saved on the Enemies and Segment items tabs (the code's content where nothing is). To try a form before saving it, use
  the Simulate button on its own tab.
</p>

<TestPanel busy={runs.busy} dirty={false} disabled={false} simulate={runs.simulate} play={runs.play} />
{#if runs.message}<p class="text-sm text-danger-text" role="alert">{runs.message}</p>{/if}
