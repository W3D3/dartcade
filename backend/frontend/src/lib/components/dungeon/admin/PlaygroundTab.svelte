<!--
  The Mechanics playground (#/admin/dungeon/playground): set up any party, enemies and board, throw darts at it and read the
  engine's resolution. Runs the shared engine in the browser; nothing is stored or started.
-->
<script lang="ts">
  import { createPlayground } from '$lib/dungeon/playground/store.svelte'
  import { checks } from '$lib/dungeon/playground/setup'
  import { H2 } from '$lib/dungeon/playground/ui'
  import SetupPanel from '../playground/SetupPanel.svelte'
  import ThrowPanel from '../playground/ThrowPanel.svelte'
  import ResultPanel from '../playground/ResultPanel.svelte'

  const pg = createPlayground()
  const problems = $derived(checks($state.snapshot(pg.setup), pg.catalogue))
</script>

<p class="text-sm text-text-muted">
  The same engine as the game, in your browser: no game, no board. Seed {pg.setup.seed}; the same setup and the same log always give the
  same result.
</p>

{#if problems.length}
  <section class="rounded-lg border border-warn-panel-line bg-warn-panel p-3" aria-label="Checks">
    <h2 class="{H2} text-warn">Checks</h2>
    <ul class="mt-1 p-0 text-sm">
      {#each problems as c, i (i)}
        <li class={c.level === 'error' ? 'text-danger-text' : c.level === 'warn' ? 'text-warn' : 'text-text-muted'}>
          {c.level === 'error' ? 'Breaks the engine: ' : c.level === 'warn' ? 'Check: ' : 'Note: '}{c.message}
        </li>
      {/each}
    </ul>
  </section>
{/if}

<div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
  <SetupPanel {pg} />
  <ThrowPanel {pg} />
  <ResultPanel {pg} />
</div>
