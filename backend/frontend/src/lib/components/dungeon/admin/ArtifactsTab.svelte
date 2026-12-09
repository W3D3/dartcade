<!--
  The Artifacts tab (#/admin/dungeon/artifacts), a prototyping and balancing tool: each artifact's rules,
  rarity, art and text, and testing the form before saving it: what the artifact is worth on the first
  hero (bot runs with and without it), and a real run where the first hero has it. A save is what new runs
  play at once; final balance goes back into the code.
-->
<script lang="ts">
  import { onMount } from 'svelte'
  import { ArtifactsEditor } from '$lib/dungeon/content/artifacts.svelte'
  import { guardUnsaved } from '$lib/admin/dungeon/guard.svelte'
  import ContentToolbar from '../content/ContentToolbar.svelte'
  import ArtifactEditor from '../content/ArtifactEditor.svelte'
  import TestPanel from '../content/TestPanel.svelte'
  import ChangesCard from '../content/ChangesCard.svelte'

  const ed = new ArtifactsEditor()
  let editing = $state('pinCushion')
  // A class artifact only its class has: its runs weigh it (Simulate plays the draft), it is not granted to the first hero
  const grant = $derived(
    Object.hasOwn(ed.artifacts, editing) && !ed.isClass(editing)
      ? { id: editing, name: ed.artifacts[editing].name, saved: ed.savedAs(editing) }
      : null,
  )

  onMount(() => {
    void ed.load()
    return guardUnsaved(() => ed.dirty)
  })
</script>

<p class="text-sm text-text-muted">
  Each artifact's rules, rarity, art and text. Simulate weighs the artifact being edited on the first hero (a class artifact in its own
  class's runs, as the draft has it); Save makes the form what new runs play. A condition or effect the engine does not have yet is a code
  change.
</p>

<ContentToolbar
  part="artifacts"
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

<ArtifactEditor {ed} bind:editing />

<ChangesCard changes={ed.changes} />

<TestPanel busy={ed.busy} dirty={ed.dirty} disabled={ed.problems.length > 0} simulate={ed.simulate} play={ed.play} {grant} />
