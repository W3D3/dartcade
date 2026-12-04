<!--
  An enemy's pattern: a cycle (one intent a round, in order, from round 1) or a boss's rhythm (`regular`
  rounds drawn from the moves by weight, then the wind-up that shows the hard hit, then the hard hit).
-->
<script lang="ts">
  import { BTN_SM, FIELD } from '$lib/dungeon/playground/ui'
  import { isRhythm } from '$shared/dungeon/content/enemies.js'
  import type { Intent, Rhythm } from '$shared/dungeon/content/types.js'
  import IntentEditor from './IntentEditor.svelte'

  let {
    pattern,
    enemies,
    onchange,
  }: { pattern: readonly Intent[] | Rhythm; enemies: string[]; onchange: (p: readonly Intent[] | Rhythm) => void } = $props()

  const hit = (n: number): Intent => ({ kind: 'attack', id: `move${n}`, name: `Move ${n}`, value: 8 })
  const list = $derived(isRhythm(pattern) ? null : pattern)
  const rhythm = $derived(isRhythm(pattern) ? pattern : null)

  // Switching keeps what is there: a cycle's intents become the moves, a rhythm's moves the cycle
  function mode(to: string) {
    if (to === 'rhythm' && list) onchange({ regular: 2, moves: list.map(intent => ({ intent, weight: 1 })), prep: hit(98), hard: hit(99) })
    if (to === 'cycle' && rhythm) onchange(rhythm.moves.map(m => m.intent))
  }
</script>

<div class="flex flex-col gap-2">
  <label class="flex items-center gap-2 text-sm"
    >Pattern
    <select class={FIELD} value={rhythm ? 'rhythm' : 'cycle'} onchange={e => mode(e.currentTarget.value)} aria-label="Pattern kind">
      <option value="cycle">Cycle: one intent a round, in order</option>
      <option value="rhythm">Rhythm: drawn moves, wind-up, hard hit</option>
    </select></label
  >
  {#if list}
    {#each list as intent, i (i)}
      <div class="flex flex-wrap items-center gap-2">
        <span class="w-14 text-xs text-text-muted">Round {i + 1}</span>
        <IntentEditor {intent} {enemies} label="Intent {i + 1}" onchange={(v: Intent) => onchange(list.map((x, j) => (j === i ? v : x)))} />
        {#if list.length > 1}<button class={BTN_SM} onclick={() => onchange(list.filter((_, j) => j !== i))}>Remove</button>{/if}
      </div>
    {/each}
    <button class="{BTN_SM} self-start" onclick={() => onchange([...list, hit(list.length + 1)])}>Add intent</button>
  {:else if rhythm}
    <label class="flex items-center gap-2 text-sm"
      >Drawn rounds before the wind-up
      <input
        class="{FIELD} w-16"
        type="number"
        min="0"
        max="6"
        value={rhythm.regular}
        oninput={e => onchange({ ...rhythm, regular: Number(e.currentTarget.value) })}
        aria-label="Drawn rounds"
      /></label
    >
    {#each rhythm.moves as m, i (i)}
      <div class="flex flex-wrap items-center gap-2">
        <span class="w-14 text-xs text-text-muted">Move {i + 1}</span>
        <IntentEditor
          intent={m.intent}
          {enemies}
          label="Move {i + 1}"
          onchange={(v: Intent) => onchange({ ...rhythm, moves: rhythm.moves.map((x, j) => (j === i ? { ...x, intent: v } : x)) })}
        />
        <input
          class="{FIELD} w-16"
          type="number"
          min="1"
          max="10"
          value={m.weight}
          oninput={e =>
            onchange({ ...rhythm, moves: rhythm.moves.map((x, j) => (j === i ? { ...x, weight: Number(e.currentTarget.value) } : x)) })}
          aria-label="Move {i + 1} weight"
        />
        {#if rhythm.moves.length > 1}<button
            class={BTN_SM}
            onclick={() => onchange({ ...rhythm, moves: rhythm.moves.filter((_, j) => j !== i) })}>Remove</button
          >{/if}
      </div>
    {/each}
    <button
      class="{BTN_SM} self-start"
      onclick={() => onchange({ ...rhythm, moves: [...rhythm.moves, { intent: hit(rhythm.moves.length + 1), weight: 1 }] })}
      >Add move</button
    >
    <div class="flex flex-wrap items-center gap-2">
      <span class="w-14 text-xs text-text-muted">Wind-up</span>
      <IntentEditor intent={rhythm.prep} {enemies} label="Wind-up" onchange={(v: Intent) => onchange({ ...rhythm, prep: v })} />
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <span class="w-14 text-xs text-text-muted">Hard hit</span>
      <IntentEditor intent={rhythm.hard} {enemies} label="Hard hit" onchange={(v: Intent) => onchange({ ...rhythm, hard: v })} />
    </div>
  {/if}
</div>
