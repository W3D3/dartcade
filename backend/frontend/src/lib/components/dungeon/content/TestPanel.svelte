<!--
  Try the content: Simulate plays bot runs on the server with the game's own rules on the form as it
  is, saved or not; Play it starts a real run on your board with the saved content. Shared by the
  content pages.
-->
<script lang="ts">
  import { push } from 'svelte-spa-router'
  import { hrefs } from '$lib/routes'
  import type { PlayOptions, SimOptions, Simulation } from '$lib/dungeon/content/segments.svelte'
  import { BTN, CARD, FIELD, H2 } from '$lib/dungeon/playground/ui'
  import { DIFFICULTIES, DIFFICULTY_LABEL, FLOOR_COUNTS } from '$shared/dungeon/rules.js'

  let {
    busy,
    disabled,
    dirty,
    simulate,
    play,
    grant = null,
  }: {
    busy: boolean
    /** The form has problems: nothing can run it. */
    disabled: boolean
    /** The form has unsaved changes, which Play it would not play. */
    dirty: boolean
    simulate: (o: SimOptions) => Promise<Simulation | null>
    play: (o: PlayOptions) => Promise<string | null>
    /** The artifact under test (the Artifacts tab): Simulate weighs it on the first hero, Play it gives it to them; `saved`: the saved set has it. */
    grant?: { id: string; name: string; saved: boolean } | null
  } = $props()

  let opts = $state<SimOptions>({ runs: 50, party: 2, difficulty: 'medium', floors: 5, average: 45 })
  let result = $state<Simulation | null>(null)

  const pct = (n: number, of: number) => `${Math.round((n / of) * 100)}%`

  async function start() {
    const id = await play({ difficulty: opts.difficulty, floors: opts.floors, ...(grant && { grant: grant.id }) })
    if (id) void push(hrefs.session(id).slice(1))
  }
</script>

<section class={CARD} aria-label="Test">
  <h2 class={H2}>Test</h2>
  <div class="flex flex-wrap items-end gap-3">
    <label class="flex flex-col gap-1 text-xs text-text-muted"
      >Runs <input class="{FIELD} w-20" type="number" min="1" max="200" bind:value={opts.runs} /></label
    >
    <label class="flex flex-col gap-1 text-xs text-text-muted"
      >Heroes <input class="{FIELD} w-16" type="number" min="1" max="4" bind:value={opts.party} /></label
    >
    <label class="flex flex-col gap-1 text-xs text-text-muted"
      >Bot average <input class="{FIELD} w-20" type="number" min="15" max="120" bind:value={opts.average} /></label
    >
    <label class="flex flex-col gap-1 text-xs text-text-muted"
      >Difficulty
      <select class={FIELD} bind:value={opts.difficulty}>
        {#each DIFFICULTIES as d (d)}<option value={d}>{DIFFICULTY_LABEL[d]}</option>{/each}
      </select></label
    >
    <label class="flex flex-col gap-1 text-xs text-text-muted"
      >Floors
      <select class={FIELD} bind:value={opts.floors}>
        {#each FLOOR_COUNTS as f (f)}<option value={f}>{f}</option>{/each}
      </select></label
    >
    <button
      class={BTN}
      disabled={busy || disabled}
      onclick={async () => (result = await simulate({ ...$state.snapshot(opts), ...(grant && { grant: grant.id }) }))}
      >{grant ? `Simulate ${grant.name}` : 'Simulate'}</button
    >
    <button class={BTN} disabled={busy || dirty || (grant !== null && !grant.saved)} onclick={start}
      >{dirty ? 'Play it (save first)' : grant ? `Give ${grant.name} to the first hero and play` : 'Play it'}</button
    >
  </div>
  <p class="text-xs text-text-muted">
    Simulate: bots aim at the treble 20 with the average's spread, take the first treasure and the first event choice. Play it: a run on
    your board with the saved content.
  </p>
  {#if result?.baseline}
    {@const delta = Math.round((result.victories / result.runs - result.baseline.victories / result.baseline.runs) * 100)}
    <p class="text-sm" data-testid="sim-delta">
      The first hero with it: win rate {pct(result.victories, result.runs)} against {pct(result.baseline.victories, result.baseline.runs)} without,
      <strong>{delta >= 0 ? '+' : ''}{delta} points</strong>; HP left {result.hpLeft} against {result.baseline.hpLeft}. The same runs, one
      seed.
    </p>
  {/if}
  {#if result}
    <dl class="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4" data-testid="sim-result">
      <dt class="text-text-muted">Win rate</dt>
      <dd>{pct(result.victories, result.runs)} ({result.victories}/{result.runs})</dd>
      <dt class="text-text-muted">Rooms cleared</dt>
      <dd>{result.cleared}</dd>
      <dt class="text-text-muted">Rounds a fight</dt>
      <dd>{result.roundsPerFight}</dd>
      <dt class="text-text-muted">Fights a run</dt>
      <dd>{result.fights}</dd>
      <dt class="text-text-muted">Damage taken</dt>
      <dd>{result.damageTaken}</dd>
      <dt class="text-text-muted">HP left</dt>
      <dd>{result.hpLeft}</dd>
    </dl>
    <details>
      <summary class="cursor-pointer text-sm font-semibold">Sample run, visit by visit</summary>
      <ol class="mt-2 max-h-72 overflow-y-auto font-mono text-xs/5">
        {#each result.log as line, i (i)}<li>{line}</li>{/each}
      </ol>
    </details>
  {/if}
</section>
