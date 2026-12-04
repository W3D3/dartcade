<!-- A list of board spots (a ring of any number, or one number) an enemy is weak to, resists or is immune to. -->
<script lang="ts">
  import { BTN_SM, FIELD } from '$lib/dungeon/playground/ui'
  import { ITEM_RINGS } from '$shared/dungeon/content/segmentItems.js'
  import type { Spot } from '$shared/dungeon/hit.js'

  let { label, spots, onchange }: { label: string; spots: readonly Spot[]; onchange: (spots: Spot[]) => void } = $props()

  // Every spot as a select value: "ring:double", "number:20"
  const OPTIONS = [...ITEM_RINGS.map(r => `ring:${r}`), ...Array.from({ length: 20 }, (_, i) => `number:${i + 1}`), 'number:25']
  const keyOf = (s: Spot) => ('ring' in s ? `ring:${s.ring}` : `number:${s.number}`)
  const textOf = (s: Spot) => ('ring' in s ? `${s.ring}s` : s.number === 25 ? 'bull' : String(s.number))
  function add(value: string) {
    const [kind, v] = value.split(':')
    const ring = ITEM_RINGS.find(r => r === v)
    const spot: Spot | null = kind === 'ring' ? (ring ? { ring } : null) : { number: Number(v) }
    if (spot && !spots.some(s => keyOf(s) === value)) onchange([...spots, spot])
  }
</script>

<div class="flex flex-wrap items-center gap-1 text-sm">
  <span class="w-16 text-xs text-text-muted">{label}</span>
  {#each spots as s (keyOf(s))}
    <button class={BTN_SM} onclick={() => onchange(spots.filter(x => keyOf(x) !== keyOf(s)))} aria-label="Remove {label} {textOf(s)}"
      >{textOf(s)} ×</button
    >
  {/each}
  <select
    class="{FIELD} h-7 text-xs"
    aria-label="Add {label}"
    value=""
    onchange={e => {
      add(e.currentTarget.value)
      e.currentTarget.value = ''
    }}
  >
    <option value="">add…</option>
    {#each OPTIONS.filter(o => !spots.some(s => keyOf(s) === o)) as o (o)}<option value={o}>{o.split(':')[1]}</option>{/each}
  </select>
</div>
