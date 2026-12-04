<!-- One intent of an enemy: what it does (attack, block, summon, nothing), its numbers, and the animation it plays. -->
<script lang="ts">
  import { ATTACK_FX } from '$lib/dungeon/attackFx'
  import { FIELD } from '$lib/dungeon/playground/ui'
  import type { Intent } from '$shared/dungeon/content/types.js'

  let { intent, enemies, onchange, label }: { intent: Intent; enemies: string[]; onchange: (i: Intent) => void; label: string } = $props()

  const KINDS = ['attack', 'block', 'summon', 'none'] as const
  const FX = Object.keys(ATTACK_FX)
  const base = $derived({ id: intent.id, name: intent.name, ...(intent.fx !== undefined && { fx: intent.fx }) })

  // A new kind keeps the id, name and animation, and starts from that kind's own numbers
  function kindTo(kind: string) {
    if (kind === 'attack') onchange({ kind, ...base, value: 8 })
    else if (kind === 'block') onchange({ kind, ...base, value: 20 })
    else if (kind === 'summon') onchange({ kind, ...base, enemy: enemies[0] ?? 'skeleton', hp: 0.4, cap: 2 })
    else if (kind === 'none') onchange({ kind, ...base })
  }
  const num = (v: string) => Number(v)
</script>

<div class="flex flex-wrap items-center gap-2 text-sm" aria-label={label} role="group">
  <select class={FIELD} value={intent.kind} onchange={e => kindTo(e.currentTarget.value)} aria-label="{label} kind">
    {#each KINDS as k (k)}<option value={k}>{k}</option>{/each}
  </select>
  <input
    class="{FIELD} w-32"
    value={intent.name}
    oninput={e => onchange({ ...intent, name: e.currentTarget.value })}
    aria-label="{label} name"
  />
  <input
    class="{FIELD} w-28 font-mono text-xs"
    value={intent.id}
    oninput={e => onchange({ ...intent, id: e.currentTarget.value })}
    aria-label="{label} id"
  />
  {#if intent.kind === 'attack'}
    <input
      class="{FIELD} w-20"
      type="number"
      min="0"
      max="200"
      value={intent.value}
      oninput={e => onchange({ ...intent, value: num(e.currentTarget.value) })}
      aria-label="{label} damage"
    />
    <label class="flex items-center gap-1"
      ><input
        type="checkbox"
        checked={intent.pierce === true}
        onchange={e => {
          const { pierce: _, ...rest } = intent
          onchange(e.currentTarget.checked ? { ...rest, pierce: true } : rest)
        }}
      />pierces</label
    >
  {:else if intent.kind === 'block'}
    <input
      class="{FIELD} w-20"
      type="number"
      min="0"
      max="500"
      value={intent.value}
      oninput={e => onchange({ ...intent, value: num(e.currentTarget.value) })}
      aria-label="{label} block"
    />
  {:else if intent.kind === 'summon'}
    <select
      class={FIELD}
      value={intent.enemy}
      onchange={e => onchange({ ...intent, enemy: e.currentTarget.value })}
      aria-label="{label} summons"
    >
      {#each enemies as id (id)}<option value={id}>{id}</option>{/each}
    </select>
    <input
      class="{FIELD} w-20"
      type="number"
      min="5"
      max="100"
      value={Math.round(intent.hp * 100)}
      oninput={e => onchange({ ...intent, hp: num(e.currentTarget.value) / 100 })}
      aria-label="{label} HP %"
    />
    <input
      class="{FIELD} w-16"
      type="number"
      min="1"
      max="4"
      value={intent.cap}
      oninput={e => onchange({ ...intent, cap: num(e.currentTarget.value) })}
      aria-label="{label} cap"
    />
  {/if}
  <select
    class={FIELD}
    value={intent.fx ?? ''}
    onchange={e => {
      const { fx: _, ...rest } = intent
      onchange(e.currentTarget.value ? { ...rest, fx: e.currentTarget.value } : rest)
    }}
    aria-label="{label} animation"
  >
    <option value="">{intent.id in ATTACK_FX ? 'own animation' : 'default animation'}</option>
    {#each FX as f (f)}<option value={f}>{f}</option>{/each}
  </select>
</div>
