<!--
  Dungeons & Darts enemies (#/admin/dungeon/enemies, admins), a prototyping and balancing tool: each
  enemy's stats, pattern, defences and where it shows up, and testing the form before saving it. A save
  is what new runs play at once; final balance goes back into the code.
-->
<script lang="ts">
  import { onMount } from 'svelte'
  import { push } from 'svelte-spa-router'
  import { currentUser } from '$lib/auth'
  import Layout from '$lib/components/Layout.svelte'
  import { Breadcrumb } from '$lib/components/ui/breadcrumb/index.js'
  import { dungeonEnemiesTrail } from '$lib/admin/breadcrumbs'
  import { EnemiesEditor } from '$lib/dungeon/content/enemies.svelte'
  import ContentToolbar from '$lib/components/dungeon/content/ContentToolbar.svelte'
  import EnemyEditor from '$lib/components/dungeon/content/EnemyEditor.svelte'
  import TestPanel from '$lib/components/dungeon/content/TestPanel.svelte'
  import ChangesCard from '$lib/components/dungeon/content/ChangesCard.svelte'

  const ed = new EnemiesEditor()

  $effect(() => {
    if ($currentUser && !$currentUser.isAdmin) void push('/')
  })
  onMount(() => void ed.load())
</script>

<Layout title="Dungeons &amp; Darts enemies">
  {#if $currentUser?.isAdmin}
    <main class="flex min-h-0 grow flex-col gap-4 box-border overflow-y-auto p-4 md:p-[28px_32px]">
      <header class="flex flex-col gap-2">
        <div class="hidden md:block"><Breadcrumb items={dungeonEnemiesTrail()} /></div>
        <h1 class="hidden font-display font-bold text-4xl leading-none uppercase tracking-title md:block">Dungeons &amp; Darts enemies</h1>
        <p class="text-sm text-text-muted">
          Each enemy's stats, pattern, defences and where it shows up. Simulate tries the form as it is; Save makes it what new runs play.
          Status immunities and per-enemy rewards have no engine support yet: those are code changes.
        </p>
      </header>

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
    </main>
  {/if}
</Layout>
