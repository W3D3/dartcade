<!--
  One rule of an artifact: when it fires (the hook and its conditions, all of which must hold) and what it
  does (effects of the engine's kinds, each a fixed number or a value read from the game). A condition or
  effect the engine lacks is a code change (docs/adding-a-dungeon-artifact.md).
-->
<script lang="ts">
  import { BTN_SM, FIELD } from '$lib/dungeon/playground/ui'
  import {
    VISIT_CONDS,
    type Cond,
    type CondKind,
    type Hook,
    type Rule,
    type RuleEffect,
    type ValueRef,
  } from '$shared/dungeon/content/artifactRules.js'
  import { EFFECT_BOUNDS, EFFECT_KINDS } from '$shared/dungeon/content/overrides.js'
  import type { EffectKind } from '$shared/dungeon/content/types.js'

  let { rule, label, onchange, onremove }: { rule: Rule; label: string; onchange: (r: Rule) => void; onremove: () => void } = $props()

  const HOOKS: { id: Hook; label: string }[] = [
    { id: 'onDart', label: 'As a dart lands' },
    { id: 'afterDart', label: 'After a dart dealt its damage' },
    { id: 'afterVisit', label: 'After the visit' },
  ]
  const CONDS: { kind: CondKind; label: string }[] = [
    { kind: 'scoring', label: 'the dart scores' },
    { kind: 'rings', label: 'it is on a ring' },
    { kind: 'sameAsPrevious', label: 'same segment as the dart before' },
    { kind: 'allThreeSame', label: 'all three on one segment' },
    { kind: 'allDifferent', label: 'three different numbers' },
    { kind: 'dart', label: 'it is dart n of the visit' },
    { kind: 'targetChilled', label: 'the target is chilled' },
    { kind: 'anotherEnemy', label: 'another enemy stands' },
    { kind: 'healerNumber', label: "it is on the Healer's number" },
  ]
  const RINGS = ['single', 'double', 'treble', 'bull', 'bullseye'] as const
  const FROM: { id: ValueRef['from'] | 'fixed'; label: string }[] = [
    { id: 'fixed', label: 'a fixed value' },
    { id: 'heroBlock', label: 'your block' },
    { id: 'dealtSum', label: "the visit's damage so far" },
    { id: 'numberHit', label: 'the number hit' },
  ]

  const offered = $derived(CONDS.filter(c => rule.hook !== 'afterVisit' || VISIT_CONDS.includes(c.kind)))
  const newCond = (kind: CondKind): Cond => (kind === 'rings' ? { kind, rings: ['treble'] } : kind === 'dart' ? { kind, n: 1 } : { kind })
  const setCond = (i: number, c: Cond) => onchange({ ...rule, when: rule.when.map((x, j) => (j === i ? c : x)) })
  const setEffect = (i: number, e: RuleEffect) => onchange({ ...rule, effects: rule.effects.map((x, j) => (j === i ? e : x)) })
  const refOf = (e: RuleEffect): ValueRef | null => (typeof e.value === 'number' ? null : e.value)
  const fromOf = (e: RuleEffect) => (typeof e.value === 'number' ? 'fixed' : e.value.from)
  const oneOf = <T extends string>(list: readonly T[], v: string, keep: T): T => list.find(x => x === v) ?? keep
</script>

<div class="flex flex-col gap-2 rounded-md border border-line-2 p-2" role="group" aria-label={label}>
  <div class="flex flex-wrap items-center gap-2 text-sm">
    <select
      class={FIELD}
      value={rule.hook}
      aria-label="{label} hook"
      onchange={e => {
        const hook = oneOf(
          HOOKS.map(h => h.id),
          e.currentTarget.value,
          rule.hook,
        )
        onchange({ ...rule, hook, when: hook === 'afterVisit' ? rule.when.filter(c => VISIT_CONDS.includes(c.kind)) : rule.when })
      }}
    >
      {#each HOOKS as h (h.id)}<option value={h.id}>{h.label}</option>{/each}
    </select>
    <button class={BTN_SM} onclick={onremove}>Remove rule</button>
  </div>

  {#each rule.when as c, i (i)}
    <div class="flex flex-wrap items-center gap-2 text-sm">
      <span class="text-xs text-text-muted">when</span>
      {CONDS.find(x => x.kind === c.kind)?.label}
      {#if c.kind === 'rings'}
        {#each RINGS as ring (ring)}
          <label class="flex items-center gap-1"
            ><input
              type="checkbox"
              checked={c.rings.includes(ring)}
              onchange={e =>
                setCond(i, { kind: 'rings', rings: e.currentTarget.checked ? [...c.rings, ring] : c.rings.filter(x => x !== ring) })}
            />{ring}</label
          >
        {/each}
      {:else if c.kind === 'dart'}
        <select
          class={FIELD}
          value={String(c.n)}
          aria-label="{label} dart"
          onchange={e => setCond(i, { kind: 'dart', n: e.currentTarget.value === '3' ? 3 : e.currentTarget.value === '2' ? 2 : 1 })}
        >
          <option value="1">first</option><option value="2">second</option><option value="3">third</option>
        </select>
      {/if}
      <button
        class={BTN_SM}
        onclick={() => onchange({ ...rule, when: rule.when.filter((_, j) => j !== i) })}
        aria-label="Remove condition {i + 1}">×</button
      >
    </div>
  {/each}
  <select
    class="{FIELD} self-start"
    value=""
    aria-label="{label} add condition"
    onchange={e => {
      const kind = CONDS.find(c => c.kind === e.currentTarget.value)?.kind
      if (kind) onchange({ ...rule, when: [...rule.when, newCond(kind)] })
      e.currentTarget.value = ''
    }}
  >
    <option value="">add a condition…</option>
    {#each offered as c (c.kind)}<option value={c.kind}>{c.label}</option>{/each}
  </select>

  {#each rule.effects as e, i (i)}
    <div class="flex flex-wrap items-center gap-2 text-sm">
      <span class="text-xs text-text-muted">does</span>
      <select
        class={FIELD}
        value={e.effect}
        aria-label="{label} effect {i + 1}"
        onchange={ev => setEffect(i, { ...e, effect: oneOf<EffectKind>(EFFECT_KINDS, ev.currentTarget.value, e.effect) })}
      >
        {#each EFFECT_KINDS as k (k)}<option value={k}>{k}</option>{/each}
      </select>
      <select
        class={FIELD}
        value={fromOf(e)}
        aria-label="{label} effect {i + 1} value from"
        onchange={ev => {
          const from = ev.currentTarget.value
          setEffect(i, {
            ...e,
            value:
              from === 'heroBlock' || from === 'dealtSum' || from === 'numberHit'
                ? { from }
                : EFFECT_BOUNDS[e.effect].min > 0
                  ? EFFECT_BOUNDS[e.effect].min
                  : 5,
          })
        }}
      >
        {#each FROM as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
      </select>
      {#if typeof e.value === 'number'}
        <input
          class="{FIELD} w-20"
          type="number"
          step="any"
          value={e.value}
          aria-label="{label} effect {i + 1} value"
          oninput={ev => setEffect(i, { ...e, value: Number(ev.currentTarget.value) })}
        />
      {:else}
        {@const ref = refOf(e)}
        {#if ref}
          <label class="flex items-center gap-1 text-xs"
            >x<input
              class="{FIELD} w-16"
              type="number"
              step="any"
              value={ref.times ?? 1}
              aria-label="{label} effect {i + 1} share"
              oninput={ev => setEffect(i, { ...e, value: { ...ref, times: Number(ev.currentTarget.value) } })}
            /></label
          >
          <label class="flex items-center gap-1 text-xs"
            >to the nearest<input
              class="{FIELD} w-16"
              type="number"
              min="1"
              value={ref.roundTo ?? 1}
              aria-label="{label} effect {i + 1} rounding"
              oninput={ev => setEffect(i, { ...e, value: { ...ref, roundTo: Number(ev.currentTarget.value) } })}
            /></label
          >
        {/if}
      {/if}
      {#if e.effect === 'block' || e.effect === 'heal'}
        <label class="flex items-center gap-1"
          ><input
            type="checkbox"
            checked={e.party === true}
            onchange={ev => {
              const { party: _, ...rest } = e
              setEffect(i, ev.currentTarget.checked ? { ...rest, party: true } : rest)
            }}
          />party</label
        >
      {/if}
      {#if e.effect === 'damage'}
        <label class="flex items-center gap-1"
          ><input
            type="checkbox"
            checked={e.second === true}
            onchange={ev => {
              const { second: _, ...rest } = e
              setEffect(i, ev.currentTarget.checked ? { ...rest, second: true } : rest)
            }}
          />next enemy</label
        >
      {/if}
      {#if rule.effects.length > 1}<button
          class={BTN_SM}
          onclick={() => onchange({ ...rule, effects: rule.effects.filter((_, j) => j !== i) })}>Remove</button
        >{/if}
    </div>
  {/each}
  <button class="{BTN_SM} self-start" onclick={() => onchange({ ...rule, effects: [...rule.effects, { effect: 'base_add', value: 5 }] })}
    >Add effect</button
  >
</div>
