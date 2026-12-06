<!--
  The enemies: built-in, changed and new ones. An enemy is its stats, the built-in sprite it borrows,
  its pattern, defences, its clock, boss phases and where it shows up; the preview reads its rounds and links each
  animation to the lab. Status immunities and per-enemy rewards are code changes (no engine support).
-->
<script lang="ts">
  import PixelSprite from '$lib/components/dungeon/PixelSprite.svelte'
  import type { EnemiesEditor } from '$lib/dungeon/content/enemies.svelte'
  import { patternRows } from '$lib/dungeon/content/enemyText'
  import { animationById, normalize } from '$lib/dungeon/animations'
  import { defaultState, hashFor } from '$lib/dungeon/lab/url'
  import { BTN, BTN_SM, CARD, FIELD, H2 } from '$lib/dungeon/playground/ui'
  import { isSpriteId } from '$lib/dungeon/sprites'
  import { ENEMY_IDS, isRhythm } from '$shared/dungeon/content/enemies.js'
  import type { Appearance, Defences, EnemyDef, Rarity } from '$shared/dungeon/content/types.js'
  import type { Spot } from '$shared/dungeon/hit.js'
  import PatternEditor from './PatternEditor.svelte'
  import SpotsField from './SpotsField.svelte'

  let { ed, editing = $bindable('slime') }: { ed: EnemiesEditor; editing?: string } = $props()

  const RARITIES: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary']
  const ROOMS = ['fight', 'elite', 'boss'] as const
  const oneOf = <T extends string>(list: readonly T[], v: string, keep: T): T => list.find(x => x === v) ?? keep

  const enemy = $derived<EnemyDef | undefined>(ed.enemies[editing])
  const ids = $derived(Object.keys(ed.enemies))
  const tag = (id: string) => (!ENEMY_IDS.some(x => x === id) ? 'New' : Object.hasOwn(ed.draft.enemies, id) ? 'Changed' : 'Built-in')
  const problems = $derived(ed.problems.filter(p => p.split(':')[0].split('.')[1] === editing))
  const intents = $derived(
    !enemy
      ? []
      : isRhythm(enemy.pattern)
        ? [...enemy.pattern.moves.map(m => m.intent), enemy.pattern.prep, enemy.pattern.hard]
        : enemy.pattern,
  )
  // The lab's scene for an animation: the attack entry, if the lab has one
  const labHref = (fx: string) => {
    const a = animationById(`attack.${fx}`)
    return a ? hashFor({ ...defaultState(), entry: a.id, values: normalize(a.params) }) : null
  }

  // Every edit writes the whole enemy back, so the editor's rules (an unchanged override is dropped) apply
  const change = (patch: Partial<EnemyDef>) => enemy && ed.setEnemy(editing, { ...$state.snapshot(enemy), ...patch })
  const setDefences = (d: Defences, key: keyof Defences, v: Defences[keyof Defences]) => ({ ...d, [key]: v })
  const setPhase = (i: number, p: NonNullable<EnemyDef['phases']>[number]) =>
    enemy && change({ phases: (enemy.phases ?? []).map((x, j) => (j === i ? p : x)) })
  const setAppear = (i: number, a: Appearance) => enemy && change({ appears: enemy.appears.map((x, j) => (j === i ? a : x)) })
</script>

{#snippet defencesFields(d: Defences, set: (d: Defences) => void, prefix: string)}
  <SpotsField label="{prefix}weak" spots={d.weak} onchange={(v: Spot[]) => set(setDefences(d, 'weak', v))} />
  <SpotsField label="{prefix}resists" spots={d.resist} onchange={(v: Spot[]) => set(setDefences(d, 'resist', v))} />
  <SpotsField label="{prefix}immune" spots={d.immune} onchange={(v: Spot[]) => set(setDefences(d, 'immune', v))} />
{/snippet}

<section class={CARD} aria-label="Enemies">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <h2 class={H2}>Enemies</h2>
    <button class={BTN_SM} onclick={() => (editing = ed.addEnemy())}>New enemy</button>
  </div>
  <ul class="flex flex-wrap gap-1" aria-label="Enemy list">
    {#each Object.entries(ed.enemies) as [id, e] (id)}
      <li>
        <button
          class="{BTN_SM} {editing === id ? 'border-accent text-accent' : ''}"
          onclick={() => (editing = id)}
          aria-pressed={editing === id}
        >
          {e.name} <span class="text-text-muted">· {tag(id)}</span>
        </button>
      </li>
    {/each}
  </ul>

  {#if enemy}
    <div class="grid grid-cols-1 gap-4 border-t border-line-2 pt-3 xl:grid-cols-[1fr_320px]" data-testid="enemy-form">
      <div class="flex min-w-0 flex-col gap-3">
        <div class="flex flex-wrap items-end gap-3">
          <label class="flex flex-col gap-1 text-xs text-text-muted"
            >Name <input class={FIELD} value={enemy.name} maxlength="40" oninput={e => change({ name: e.currentTarget.value })} /></label
          >
          <label class="flex flex-col gap-1 text-xs text-text-muted"
            >HP <input
              class="{FIELD} w-24"
              type="number"
              min="1"
              max="2000"
              value={enemy.hp}
              oninput={e => change({ hp: Number(e.currentTarget.value) })}
              aria-label="HP"
            /></label
          >
          <label class="flex flex-col gap-1 text-xs text-text-muted"
            >Rarity
            <select
              class={FIELD}
              value={enemy.rarity}
              onchange={e => change({ rarity: oneOf(RARITIES, e.currentTarget.value, enemy.rarity) })}
            >
              {#each RARITIES as r (r)}<option value={r}>{r}</option>{/each}
            </select></label
          >
          <label class="flex flex-col gap-1 text-xs text-text-muted"
            >Sprite
            <select class={FIELD} value={enemy.sprite} onchange={e => change({ sprite: e.currentTarget.value })} aria-label="Sprite">
              {#each ENEMY_IDS as id (id)}<option value={id}>{id}</option>{/each}
            </select></label
          >
          <span class="text-xs text-text-muted">id <code>{editing}</code></span>
        </div>
        <label class="flex flex-col gap-1 text-xs text-text-muted"
          >Note <input class={FIELD} value={enemy.note} maxlength="200" oninput={e => change({ note: e.currentTarget.value })} /></label
        >

        <PatternEditor pattern={enemy.pattern} enemies={ids} onchange={(pattern: EnemyDef['pattern']) => change({ pattern })} />

        <fieldset class="flex flex-col gap-1">
          <legend class="mb-1 text-xs text-text-muted">Defences: weak doubles a dart, resists halves it, immune stops it</legend>
          {@render defencesFields(enemy.defences, d => change({ defences: d }), '')}
        </fieldset>

        <label class="flex flex-col gap-1 text-xs text-text-muted"
          >Clock: weak on a number that moves when hit, immune beside it (the Clockmaster); empty for none
          <input
            class="{FIELD} w-24"
            type="number"
            min="1"
            max="20"
            placeholder="none"
            value={enemy.clock?.start ?? ''}
            oninput={e => change({ clock: e.currentTarget.value ? { start: Number(e.currentTarget.value) } : undefined })}
            aria-label="Clock start"
          /></label
        >

        <fieldset class="flex flex-col gap-2">
          <legend class="mb-1 text-xs text-text-muted">Boss phases: defences that replace the above once HP falls to a share of max</legend>
          {#each enemy.phases ?? [] as p, i (i)}
            <div class="flex flex-col gap-1 rounded-md border border-line-2 p-2">
              <div class="flex items-center gap-2 text-sm">
                Below
                <input
                  class="{FIELD} w-20"
                  type="number"
                  min="1"
                  max="99"
                  value={Math.round(p.below * 100)}
                  oninput={e => setPhase(i, { ...p, below: Number(e.currentTarget.value) / 100 })}
                  aria-label="Phase {i + 1} below %"
                />% HP
                <button class={BTN_SM} onclick={() => change({ phases: (enemy.phases ?? []).filter((_, j) => j !== i) })}>Remove</button>
              </div>
              {@render defencesFields(p, d => setPhase(i, { ...d, below: p.below }), `Phase ${i + 1} `)}
            </div>
          {/each}
          <button
            class="{BTN_SM} self-start"
            onclick={() => change({ phases: [...(enemy.phases ?? []), { below: 0.5, weak: [], resist: [], immune: [] }] })}
            >Add phase</button
          >
        </fieldset>

        <fieldset class="flex flex-col gap-2">
          <legend class="mb-1 text-xs text-text-muted">Shows up alone, besides the code's encounters (a boss room: a boss)</legend>
          {#each enemy.appears as a, i (i)}
            <div class="flex flex-wrap items-center gap-2 text-sm">
              <select
                class={FIELD}
                value={a.room}
                onchange={e => setAppear(i, { ...a, room: oneOf(ROOMS, e.currentTarget.value, a.room) })}
                aria-label="Appearance {i + 1} room"
              >
                {#each ROOMS as r (r)}<option value={r}>{r}</option>{/each}
              </select>
              from floor
              <input
                class="{FIELD} w-16"
                type="number"
                min="1"
                max="9"
                value={a.from}
                oninput={e => setAppear(i, { ...a, from: Number(e.currentTarget.value) })}
                aria-label="Appearance {i + 1} from floor"
              />
              weight
              <input
                class="{FIELD} w-16"
                type="number"
                min="1"
                max="10"
                value={a.weight}
                oninput={e => setAppear(i, { ...a, weight: Number(e.currentTarget.value) })}
                aria-label="Appearance {i + 1} weight"
              />
              <button class={BTN_SM} onclick={() => change({ appears: enemy.appears.filter((_, j) => j !== i) })}>Remove</button>
            </div>
          {/each}
          <button class="{BTN_SM} self-start" onclick={() => change({ appears: [...enemy.appears, { room: 'fight', from: 1, weight: 1 }] })}
            >Add appearance</button
          >
        </fieldset>

        {#each problems as p (p)}<p class="text-sm text-danger-text">{p}</p>{/each}
        <div class="flex flex-wrap gap-2">
          <button class={BTN} onclick={() => (editing = ed.addEnemy(editing))}>Duplicate</button>
          {#if tag(editing) === 'Changed'}
            <button class={BTN} onclick={() => ed.removeEnemy(editing)}>Revert to built-in</button>
          {:else if tag(editing) === 'New'}
            <button
              class={BTN}
              onclick={() => {
                ed.removeEnemy(editing)
                editing = 'slime'
              }}>Delete</button
            >
          {/if}
        </div>
      </div>

      <aside class="flex flex-col gap-3" aria-label="Preview" data-testid="enemy-preview">
        <div class="dg-theme flex items-end justify-center rounded-md bg-dg-bg p-4">
          {#if isSpriteId(enemy.sprite)}<PixelSprite id={enemy.sprite} scale={5} flip shadow />{/if}
        </div>
        <p class="text-sm"><strong>{enemy.name}</strong>, {enemy.hp} HP (one hero, Medium)</p>
        <table class="text-sm">
          <thead
            ><tr class="text-left text-xs text-text-muted"><th class="pr-2">Round</th><th class="pr-2">Intent</th><th>Does</th></tr></thead
          >
          <tbody>
            {#each patternRows(enemy) as r, i (i)}<tr
                ><td class="pr-2 text-text-muted">{r.round}</td><td class="pr-2">{r.name}</td><td>{r.does}</td></tr
              >{/each}
          </tbody>
        </table>
        <ul class="flex flex-col gap-1 p-0 text-xs">
          {#each intents as i (i.id)}
            {@const href = labHref(i.fx ?? i.id)}
            <li>
              {i.name}: {href ? '' : 'default animation'}{#if href}<a {href}>play its animation in the lab</a>{/if}
            </li>
          {/each}
        </ul>
      </aside>
    </div>
  {/if}
</section>
