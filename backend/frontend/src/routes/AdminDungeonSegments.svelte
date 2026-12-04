<!--
  Dungeons & Darts segment items (#/admin/dungeon/segments, admins), a prototyping and balancing tool:
  what each item does, which items sit on the board when a run starts, and testing the form before
  saving it. A save is what new runs play at once; final balance goes back into the code.
-->
<script lang="ts">
  import { onMount } from 'svelte'
  import { push } from 'svelte-spa-router'
  import { currentUser } from '$lib/auth'
  import Layout from '$lib/components/Layout.svelte'
  import { Breadcrumb } from '$lib/components/ui/breadcrumb/index.js'
  import { dungeonSegmentsTrail } from '$lib/admin/breadcrumbs'
  import { SegmentsEditor } from '$lib/dungeon/content/segments.svelte'
  import ContentToolbar from '$lib/components/dungeon/content/ContentToolbar.svelte'
  import SegmentBoard from '$lib/components/dungeon/content/SegmentBoard.svelte'
  import ItemEditor from '$lib/components/dungeon/content/ItemEditor.svelte'
  import TestPanel from '$lib/components/dungeon/content/TestPanel.svelte'
  import ChangesCard from '$lib/components/dungeon/content/ChangesCard.svelte'

  const ed = new SegmentsEditor()

  $effect(() => {
    if ($currentUser && !$currentUser.isAdmin) void push('/')
  })
  onMount(() => void ed.load())
</script>

<Layout title="Dungeons &amp; Darts segments">
  {#if $currentUser?.isAdmin}
    <main class="flex min-h-0 grow flex-col gap-4 box-border overflow-y-auto p-4 md:p-[28px_32px]">
      <header class="flex flex-col gap-2">
        <div class="hidden md:block"><Breadcrumb items={dungeonSegmentsTrail()} /></div>
        <h1 class="hidden font-display font-bold text-4xl leading-none uppercase tracking-title md:block">Dungeons &amp; Darts segments</h1>
        <p class="text-sm text-text-muted">
          What a dart on a number does: the segment items and the board a run starts with. Simulate tries the form as it is; Save makes it
          what new runs play.
        </p>
      </header>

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
    </main>
  {/if}
</Layout>
