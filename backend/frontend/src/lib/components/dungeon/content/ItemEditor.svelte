<!--
  The segment items: the built-in ones, changed ones and new ones. An item is the rings it fires on
  and its effects (the engine's effect types; a new type is a code change); its text is rendered
  from them.
-->
<script lang="ts">
  import type { SegmentsEditor } from '$lib/dungeon/content/segments.svelte'
  import { BTN, BTN_SM, CARD, FIELD, H2 } from '$lib/dungeon/playground/ui'
  import { EFFECT_BOUNDS, EFFECT_KINDS } from '$shared/dungeon/content/overrides.js'
  import { ITEM_RINGS, describeItem, isSegmentItemId, type SegmentItemDef } from '$shared/dungeon/content/segmentItems.js'
  import type { Effect, EffectKind, Rarity } from '$shared/dungeon/content/types.js'

  let { ed, editing = $bindable('whetstoneRune') }: { ed: SegmentsEditor; editing?: string } = $props()

  const RARITIES: Exclude<Rarity, 'class'>[] = ['common', 'uncommon', 'rare', 'epic', 'legendary']
  // A select's value as one of its options (the select only offers those)
  const oneOf = <T extends string>(list: readonly T[], v: string, keep: T): T => list.find(x => x === v) ?? keep
  const KIND_LABEL: Record<EffectKind, string> = {
    base_add: 'Damage +',
    mult_add: 'Mult +',
    mult_mul: 'Damage x',
    block: 'Block',
    heal: 'Heal',
    burn: 'Burn',
    chill: 'Chill',
    gold: 'Gold',
    damage: 'Extra hit',
  }

  const item = $derived<SegmentItemDef | undefined>(ed.items[editing])
  const tag = (id: string) => (!isSegmentItemId(id) ? 'New' : Object.hasOwn(ed.draft.items, id) ? 'Changed' : 'Built-in')
  const problems = $derived(ed.problems.filter(p => p.split(':')[0].split('.')[1] === editing))

  // Every edit writes the whole item back, so the editor's rules (an unchanged override is dropped) apply
  const change = (patch: Partial<SegmentItemDef>) => item && ed.setItem(editing, { ...$state.snapshot(item), ...patch })
  const setEffect = (i: number, patch: Partial<Effect>) =>
    item && change({ effects: item.effects.map((e, j) => (j === i ? { ...e, ...patch } : e)) })
  const toggle = (on: boolean, flag: 'party' | 'second', i: number) =>
    item && change({ effects: item.effects.map((e, j) => (j === i ? { ...e, [flag]: on ? true : undefined } : e)) })
</script>

<section class={CARD} aria-label="Segment items">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <h2 class={H2}>Segment items</h2>
    <button class={BTN_SM} onclick={() => (editing = ed.addItem())}>New item</button>
  </div>
  <ul class="flex flex-wrap gap-1" aria-label="Items">
    {#each Object.entries(ed.items) as [id, it] (id)}
      <li>
        <button
          class="{BTN_SM} {editing === id ? 'border-accent text-accent' : ''}"
          onclick={() => (editing = id)}
          aria-pressed={editing === id}
        >
          {it.name} <span class="text-text-muted">· {tag(id)}</span>
        </button>
      </li>
    {/each}
  </ul>

  {#if item}
    <div class="flex flex-col gap-3 border-t border-line-2 pt-3" data-testid="item-form">
      <div class="flex flex-wrap items-end gap-3">
        <label class="flex flex-col gap-1 text-xs text-text-muted"
          >Name <input class={FIELD} value={item.name} maxlength="40" oninput={e => change({ name: e.currentTarget.value })} /></label
        >
        <label class="flex flex-col gap-1 text-xs text-text-muted"
          >Rarity
          <select class={FIELD} value={item.rarity} onchange={e => change({ rarity: oneOf(RARITIES, e.currentTarget.value, item.rarity) })}>
            {#each RARITIES as r (r)}<option value={r}>{r}</option>{/each}
          </select></label
        >
        <span class="text-xs text-text-muted">id <code>{editing}</code></span>
      </div>
      <fieldset class="flex flex-wrap gap-3 text-sm">
        <legend class="mb-1 text-xs text-text-muted">Fires on (none ticked: any ring)</legend>
        {#each ITEM_RINGS as r (r)}
          <label class="flex items-center gap-1"
            ><input
              type="checkbox"
              checked={item.rings.includes(r)}
              onchange={e => change({ rings: e.currentTarget.checked ? [...item.rings, r] : item.rings.filter(x => x !== r) })}
            />{r}</label
          >
        {/each}
      </fieldset>
      <div class="flex flex-col gap-2">
        <span class="text-xs text-text-muted">Effects, in the order they fire</span>
        {#each item.effects as e, i (i)}
          <div class="flex flex-wrap items-center gap-2 text-sm">
            <select
              class={FIELD}
              value={e.effect}
              onchange={ev => setEffect(i, { effect: oneOf(EFFECT_KINDS, ev.currentTarget.value, e.effect) })}
              aria-label="Effect {i + 1}"
            >
              {#each EFFECT_KINDS as k (k)}<option value={k}>{KIND_LABEL[k]}</option>{/each}
            </select>
            <input
              class="{FIELD} w-24"
              type="number"
              step="any"
              min={EFFECT_BOUNDS[e.effect].min}
              max={EFFECT_BOUNDS[e.effect].max}
              value={e.value}
              oninput={ev => setEffect(i, { value: Number(ev.currentTarget.value) })}
              aria-label="Effect {i + 1} value"
            />
            <label class="flex items-center gap-1"
              ><input
                type="checkbox"
                checked={e.party === true}
                onchange={ev => toggle(ev.currentTarget.checked, 'party', i)}
              />party</label
            >
            <label class="flex items-center gap-1"
              ><input type="checkbox" checked={e.second === true} onchange={ev => toggle(ev.currentTarget.checked, 'second', i)} />next
              enemy</label
            >
            <button
              class={BTN_SM}
              onclick={() => change({ effects: item.effects.filter((_, j) => j !== i) })}
              aria-label="Remove effect {i + 1}">Remove</button
            >
          </div>
        {/each}
        <button class="{BTN_SM} self-start" onclick={() => change({ effects: [...item.effects, { effect: 'base_add', value: 10 }] })}
          >Add effect</button
        >
      </div>
      <p class="text-sm" data-testid="item-text"><strong>{item.name}</strong>: {describeItem(item)}</p>
      {#each problems as p (p)}<p class="text-sm text-danger-text">{p}</p>{/each}
      <div class="flex flex-wrap gap-2">
        <button class={BTN} onclick={() => (editing = ed.addItem(editing))}>Duplicate</button>
        {#if tag(editing) === 'Changed'}
          <button class={BTN} onclick={() => ed.removeItem(editing)}>Revert to built-in</button>
        {:else if tag(editing) === 'New'}
          <button
            class={BTN}
            onclick={() => {
              ed.removeItem(editing)
              editing = 'whetstoneRune'
            }}>Delete</button
          >
        {/if}
      </div>
    </div>
  {/if}
</section>
