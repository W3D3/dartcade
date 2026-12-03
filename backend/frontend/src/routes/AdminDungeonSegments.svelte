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
  import { createSegmentsEditor } from '$lib/dungeon/content/segments.svelte'
  import { CARD, H2 } from '$lib/dungeon/playground/ui'
  import ContentToolbar from '$lib/components/dungeon/content/ContentToolbar.svelte'
  import SegmentBoard from '$lib/components/dungeon/content/SegmentBoard.svelte'
  import ItemEditor from '$lib/components/dungeon/content/ItemEditor.svelte'
  import TestPanel from '$lib/components/dungeon/content/TestPanel.svelte'

  const ed = createSegmentsEditor()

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

      <section class={CARD} aria-label="Changes from the built-in content">
        <h2 class={H2}>Changes from the built-in content</h2>
        {#if ed.changes.length === 0 && ed.draft.board.length === 0}
          <p class="text-sm text-text-muted">None: the form is the built-in content.</p>
        {:else}
          <ul class="flex flex-col gap-2 p-0 text-sm" data-testid="changes">
            {#each ed.changes as c (c.id)}
              <li>
                <span class="font-semibold">{c.kind === 'added' ? 'New' : 'Changed'}</span>
                {#if c.before}<span class="text-text-muted line-through">{c.before}</span> →{/if}
                {c.after}
              </li>
            {/each}
            {#if ed.draft.board.length > 0}
              <li>
                <span class="font-semibold">Start board</span>
                {ed.draft.board.length} item{ed.draft.board.length === 1 ? '' : 's'} placed (built-in: none)
              </li>
            {/if}
          </ul>
        {/if}
      </section>

      <TestPanel busy={ed.busy} dirty={ed.dirty} disabled={ed.problems.length > 0} simulate={ed.simulate} play={ed.play} />
    </main>
  {/if}
</Layout>
