<!--
  The Segment items tab (#/admin/dungeon/segments), a prototyping and balancing tool: what each item does, which items sit on the board when a
  run starts, and testing the form before saving it. A save is what new runs play at once; final balance goes back into the code.
-->
<script lang="ts">
  import { onMount } from 'svelte'
  import { SegmentsEditor } from '$lib/dungeon/content/segments.svelte'
  import { guardUnsaved } from '$lib/admin/dungeon/guard.svelte'
  import ContentToolbar from '../content/ContentToolbar.svelte'
  import SegmentBoard from '../content/SegmentBoard.svelte'
  import ItemEditor from '../content/ItemEditor.svelte'
  import TestPanel from '../content/TestPanel.svelte'
  import ChangesCard from '../content/ChangesCard.svelte'

  const ed = new SegmentsEditor()

  onMount(() => {
    void ed.load()
    return guardUnsaved(() => ed.dirty)
  })
</script>

<p class="text-sm text-text-muted">
  What a dart on a number does: the segment items and the board a run starts with. Simulate tries the form as it is; Save makes it what new
  runs play.
</p>

<ContentToolbar
  part="segments"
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

<div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
  <SegmentBoard {ed} />
  <ItemEditor {ed} />
</div>

<ChangesCard
  changes={ed.changes}
  extra={ed.draft.board.length > 0
    ? [
        {
          label: 'Start board',
          text: `${ed.draft.board.length} item${ed.draft.board.length === 1 ? '' : 's'} placed (built-in: none)`,
        },
      ]
    : []}
/>

<TestPanel busy={ed.busy} dirty={ed.dirty} disabled={ed.problems.length > 0} simulate={ed.simulate} play={ed.play} />
