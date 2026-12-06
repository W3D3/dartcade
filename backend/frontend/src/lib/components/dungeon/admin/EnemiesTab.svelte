<!--
  The Enemies tab (#/admin/dungeon/enemies), a prototyping and balancing tool: each enemy's stats, pattern, defences and where it shows
  up, and testing the form before saving it. A save is what new runs play at once; final balance goes back into the code.
-->
<script lang="ts">
  import { onMount } from 'svelte'
  import { EnemiesEditor } from '$lib/dungeon/content/enemies.svelte'
  import { guardUnsaved } from '$lib/admin/dungeon/guard.svelte'
  import ContentToolbar from '../content/ContentToolbar.svelte'
  import EnemyEditor from '../content/EnemyEditor.svelte'
  import TestPanel from '../content/TestPanel.svelte'
  import ChangesCard from '../content/ChangesCard.svelte'

  const ed = new EnemiesEditor()

  onMount(() => {
    void ed.load()
    return guardUnsaved(() => ed.dirty)
  })
</script>

<p class="text-sm text-text-muted">
  Each enemy's stats, pattern, defences and where it shows up. Simulate tries the form as it is; Save makes it what new runs play. Status
  immunities and per-enemy rewards have no engine support yet: those are code changes.
</p>

<ContentToolbar
  part="enemies"
  server={ed.server}
  dirty={ed.dirty}
  busy={ed.busy}
  problems={ed.problems}
  message={ed.message}
  onsave={ed.save}
  onreset={ed.resetToDefault}
  exportJson={ed.exportJson}
  onimport={ed.importJson}
/>

<EnemyEditor {ed} />

<ChangesCard changes={ed.changes} />

<TestPanel busy={ed.busy} dirty={ed.dirty} disabled={ed.problems.length > 0} simulate={ed.simulate} play={ed.play} />
