<!-- The animation lab: play every Dungeon animation on the game's own stage without a game. List (left), stage and
     transport (centre), parameters, sequence and scenarios (right). The state is in the page address. -->
<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import { GripVertical, Pause, Play, Repeat, RotateCcw, SkipForward, Square, X } from '@lucide/svelte'
  import { sortable, type SortableDrop } from '$lib/actions/sortable'
  import { ANIMATIONS, CATEGORIES, animationById, type Category } from '$lib/dungeon/animations'
  import { useDungeonAudio } from '$lib/dungeon/audio/session.svelte'
  import { loadSettings } from '$lib/gameSettings.js'
  import { LabController } from '$lib/dungeon/lab/controller.svelte'
  import { MAX_CAST } from '$lib/dungeon/lab/sample'
  import { SPEEDS } from '$lib/dungeon/lab/transport'
  import { BACKGROUNDS, fromHash, hashFor, toJson, ZOOMS } from '$lib/dungeon/lab/url'
  import { SCENARIOS } from '$lib/dungeon/playground/presets'
  import { BTN, BTN_SM, CARD, FIELD, H2 } from '$lib/dungeon/playground/ui'
  import { CLASS_IDS, CLASSES } from '$shared/dungeon/content/classes'
  import { ENEMY_IDS, ENEMIES } from '$shared/dungeon/content/enemies'
  import LabStage from './LabStage.svelte'

  // The controller can be passed in (the tests pump its clock by hand)
  let { ctl = new LabController() }: { ctl?: LabController } = $props()
  // The lab's sounds follow the player's device volumes, and its first click wakes the audio
  const settings = loadSettings(localStorage)
  useDungeonAudio(() => settings)
  let query = $state('')
  let category = $state<Category | 'all'>('all')
  let copied = $state('')

  const shown = $derived(
    ANIMATIONS.filter(
      a =>
        (category === 'all' || a.category === category) &&
        `${a.label} ${a.id} ${a.description}`.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  )
  const entry = $derived(ctl.entry)
  const playing = $derived(ctl.t.status === 'playing')

  onMount(() => {
    const s = fromHash(location.hash)
    if (s) ctl.load(s)
    ctl.setReduced(ctl.state.reduced)
  })
  // The address follows the state, without a history entry
  $effect(() => {
    const hash = hashFor($state.snapshot(ctl.state))
    history.replaceState(null, '', hash)
  })
  onDestroy(() => ctl.destroy())

  async function copy(what: 'json' | 'link') {
    const text = what === 'json' ? toJson($state.snapshot(ctl.state)) : location.href
    try {
      await navigator.clipboard.writeText(text)
      copied = what
    } catch {
      copied = 'failed'
    }
  }

  const ondrop = (d: SortableDrop) => ctl.moveItem(Number(d.id), d.beforeId === null ? null : Number(d.beforeId))
  const onkey = (id: string, dir: string) => {
    const seq = ctl.state.seq
    const i = seq.findIndex(s => String(s.key) === id)
    if (dir === 'up' && i > 0) ctl.moveItem(seq[i].key, seq[i - 1].key)
    if (dir === 'down' && i >= 0 && i < seq.length - 1) ctl.moveItem(seq[i].key, seq[i + 2]?.key ?? null)
  }
  const label = (id: string) => animationById(id)?.label ?? id
</script>

<div
  class="grid grid-cols-1 items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_340px]"
  data-testid="animation-lab"
>
  <section class="{CARD} lg:sticky lg:top-0" aria-label="Animations">
    <h2 class={H2}>Animations</h2>
    <input class={FIELD} type="search" placeholder="Search" aria-label="Search animations" bind:value={query} />
    <select class={FIELD} aria-label="Category" bind:value={category}>
      <option value="all">All categories</option>
      {#each CATEGORIES as c (c)}<option value={c}>{c}</option>{/each}
    </select>
    <ul class="flex max-h-[60vh] flex-col gap-1 overflow-y-auto p-0" data-testid="lab-list">
      {#each shown as a (a.id)}
        <li>
          <button
            type="button"
            data-testid="lab-entry"
            data-id={a.id}
            aria-pressed={a.id === ctl.state.entry}
            class="flex w-full cursor-pointer flex-col items-start rounded-md border px-2 py-1.5 text-left text-sm {a.id === ctl.state.entry
              ? 'border-accent bg-surface-hover'
              : 'border-transparent bg-transparent hover:bg-surface-2'}"
            onclick={() => ctl.pick(a.id)}
          >
            <span class="font-medium text-text">{a.label}</span>
            <span class="text-xs text-text-muted">{a.category}</span>
          </button>
        </li>
      {:else}
        <li class="text-sm text-text-muted">Nothing matches.</li>
      {/each}
    </ul>
  </section>

  <div class="flex min-w-0 flex-col gap-3">
    <LabStage {ctl} />

    <section class={CARD} aria-label="Transport">
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class={BTN}
          aria-label={playing ? 'Pause' : 'Play'}
          onclick={() => ctl.send({ t: playing ? 'pause' : 'play' })}
        >
          {#if playing}<Pause class="inline size-4" aria-hidden="true" /> Pause{:else}<Play class="inline size-4" aria-hidden="true" /> Play{/if}
        </button>
        <button type="button" class={BTN} onclick={() => ctl.send({ t: 'replay' })}
          ><RotateCcw class="inline size-4" aria-hidden="true" /> Replay</button
        >
        <button type="button" class={BTN} onclick={() => ctl.send({ t: 'step' })}
          ><SkipForward class="inline size-4" aria-hidden="true" /> Step</button
        >
        <button type="button" class={BTN} onclick={() => ctl.send({ t: 'stop' })}
          ><Square class="inline size-4" aria-hidden="true" /> Stop</button
        >
        <label class="inline-flex items-center gap-1.5 text-sm"
          ><input type="checkbox" checked={ctl.t.loop} onchange={() => ctl.send({ t: 'loop' })} /><Repeat
            class="size-4"
            aria-hidden="true"
          /> Loop</label
        >
        <span class="ml-auto font-mono text-sm text-text-muted" data-testid="lab-readout">
          {ctl.t.status} · frame {ctl.frame} · {ctl.time.toFixed(2)} s
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span class="inline-flex items-center gap-1" role="group" aria-label="Speed">
          Speed
          {#each SPEEDS as v (v)}
            <button
              type="button"
              class="{BTN_SM} {ctl.t.speed === v ? 'border-accent' : ''}"
              aria-pressed={ctl.t.speed === v}
              onclick={() => ctl.setSpeed(v)}>{v}×</button
            >
          {/each}
        </span>
        <span class="inline-flex items-center gap-1" role="group" aria-label="Zoom">
          Zoom
          {#each ZOOMS as z (z)}
            <button
              type="button"
              class="{BTN_SM} {ctl.state.zoom === z ? 'border-accent' : ''}"
              aria-pressed={ctl.state.zoom === z}
              onclick={() => (ctl.state.zoom = z)}>{z}×</button
            >
          {/each}
        </span>
        <label class="inline-flex items-center gap-1.5"
          >Background
          <select class={FIELD} bind:value={ctl.state.bg}>
            {#each BACKGROUNDS as b (b)}<option value={b}>{b}</option>{/each}
          </select></label
        >
        <label
          class="inline-flex items-center gap-1.5"
          title="Forces the script paths (effects, dart pop) to their reduced-motion version; CSS-only motion follows the system setting"
          ><input type="checkbox" checked={ctl.state.reduced} onchange={e => ctl.setReduced(e.currentTarget.checked)} /> Reduced motion</label
        >
      </div>
    </section>

    <section class={CARD} aria-label="Cast">
      <h2 class={H2}>Cast</h2>
      <div class="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="w-16 text-text-muted">Heroes</span>
          {#each ctl.state.cast.heroes as hero, i (i)}
            <select class={FIELD} aria-label="Hero {i + 1}" value={hero} onchange={e => ctl.setHero(i, e.currentTarget.value)}>
              {#each CLASS_IDS as id (id)}<option value={id}>{CLASSES[id].name}</option>{/each}
            </select>
          {/each}
          <button
            type="button"
            class={BTN_SM}
            aria-label="Add hero"
            disabled={ctl.state.cast.heroes.length >= MAX_CAST}
            onclick={() => ctl.resize('heroes', 1)}>+</button
          >
          <button
            type="button"
            class={BTN_SM}
            aria-label="Remove hero"
            disabled={ctl.state.cast.heroes.length <= 1}
            onclick={() => ctl.resize('heroes', -1)}>−</button
          >
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="w-16 text-text-muted">Enemies</span>
          {#each ctl.state.cast.enemies as enemy, i (i)}
            <select class={FIELD} aria-label="Enemy {i + 1}" value={enemy} onchange={e => ctl.setEnemy(i, e.currentTarget.value)}>
              {#each ENEMY_IDS as id (id)}<option value={id}>{ENEMIES[id].name}</option>{/each}
            </select>
          {/each}
          <button
            type="button"
            class={BTN_SM}
            aria-label="Add enemy"
            disabled={ctl.state.cast.enemies.length >= MAX_CAST}
            onclick={() => ctl.resize('enemies', 1)}>+</button
          >
          <button
            type="button"
            class={BTN_SM}
            aria-label="Remove enemy"
            disabled={ctl.state.cast.enemies.length <= 1}
            onclick={() => ctl.resize('enemies', -1)}>−</button
          >
        </div>
      </div>
    </section>
  </div>

  <div class="flex min-w-0 flex-col gap-3 lg:col-span-2 xl:col-span-1">
    <section class={CARD} aria-label="Parameters">
      <h2 class={H2}>{entry.label}</h2>
      <p class="text-sm text-text-muted">{entry.description}</p>
      {#each Object.entries(entry.params) as [k, p] (k)}
        <label class="flex items-center justify-between gap-3 text-sm">
          <span>{p.label}</span>
          {#if p.type === 'number'}
            <input
              class="{FIELD} w-28"
              type="number"
              min={p.min}
              max={p.max}
              step={p.step ?? 1}
              name={k}
              value={ctl.state.values[k]}
              onchange={e => ctl.setValue(k, e.currentTarget.valueAsNumber)}
            />
          {:else if p.type === 'select'}
            <select class="{FIELD} w-40" name={k} value={ctl.state.values[k]} onchange={e => ctl.setValue(k, e.currentTarget.value)}>
              {#each p.options as o (o)}<option value={o}>{o}</option>{/each}
            </select>
          {:else}
            <input
              type="checkbox"
              name={k}
              checked={ctl.state.values[k] === true}
              onchange={e => ctl.setValue(k, e.currentTarget.checked)}
            />
          {/if}
        </label>
      {:else}
        <p class="text-sm text-text-muted">No parameters.</p>
      {/each}
      <button type="button" class={BTN} onclick={() => ctl.addToSequence()}>Add to sequence</button>
    </section>

    <section class={CARD} aria-label="Sequence">
      <h2 class={H2}>Sequence</h2>
      <ol class="flex flex-col gap-1 p-0" use:sortable={{ ondrop, onkey }} data-sortable-zone="seq" data-testid="lab-sequence">
        {#each ctl.state.seq as item, i (item.key)}
          <li
            data-sortable-id={item.key}
            class="flex items-center gap-1 rounded-md border p-1 text-sm {ctl.seqAt === i ? 'border-accent' : 'border-line-2'}"
          >
            <button
              type="button"
              data-sortable-handle
              aria-label="Reorder {label(item.id)}"
              class="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center border-0 bg-transparent text-text-muted"
              ><GripVertical size={16} /></button
            >
            <span class="grow truncate">{i + 1}. {label(item.id)}</span>
            <button type="button" class="{BTN_SM} border-0" aria-label="Remove {label(item.id)}" onclick={() => ctl.removeItem(item.key)}
              ><X class="size-4" /></button
            >
          </li>
        {:else}
          <li class="text-sm text-text-muted">Pick animations and add them: they play in this order.</li>
        {/each}
      </ol>
      <button type="button" class={BTN} disabled={!ctl.state.seq.length} onclick={() => ctl.begin('sequence')}>Play sequence</button>
    </section>

    <section class={CARD} aria-label="Scenarios">
      <h2 class={H2}>Scenarios</h2>
      <p class="text-sm text-text-muted">
        Runs the engine on a playground preset and plays what it produced: the visit, then the enemy turn.
      </p>
      {#each SCENARIOS as sc (sc.name)}
        <button type="button" class={BTN} onclick={() => ctl.runScenario(sc)}>{sc.name}</button>
      {/each}
    </section>

    <section class={CARD} aria-label="Share">
      <div class="flex flex-wrap gap-2">
        <button type="button" class={BTN} onclick={() => copy('json')}>Copy as JSON</button>
        <button type="button" class={BTN} onclick={() => copy('link')}>Copy link</button>
      </div>
      {#if copied}<p class="text-sm text-text-muted" role="status">
          {copied === 'failed' ? 'Copy was refused by the browser.' : `Copied the ${copied}.`}
        </p>{/if}
    </section>
  </div>
</div>
