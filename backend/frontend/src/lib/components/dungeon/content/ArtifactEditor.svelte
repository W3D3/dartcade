<!--
  The artifacts: built-in, changed and new ones. An artifact is its rules (what fires when, and what it
  does), a rarity, a trigger line, an art library image (else a built-in sprite) and its text, rendered
  from the rules unless written by hand. A class artifact can be retuned but stays its class's: never
  offered, never deleted.
-->
<script lang="ts">
  import ArtPicker from '$lib/components/dungeon/ArtPicker.svelte'
  import PixelSprite from '$lib/components/dungeon/PixelSprite.svelte'
  import type { ArtifactsEditor } from '$lib/dungeon/content/artifacts.svelte'
  import { artLibrary, artUrl, ensureArtLibrary, type DungeonArt } from '$lib/dungeon/art/library'
  import { BTN, BTN_SM, CARD, FIELD, H2 } from '$lib/dungeon/playground/ui'
  import { isSpriteId } from '$lib/dungeon/sprites'
  import { RARITY_COLOR } from '$lib/dungeon/view'
  import { ARTIFACT_IDS } from '$shared/dungeon/content/artifacts.js'
  import { describeArtifact, type ArtifactDef, type Rule } from '$shared/dungeon/content/artifactRules.js'
  import type { Rarity, Trigger } from '$shared/dungeon/content/types.js'
  import { onMount } from 'svelte'
  import RuleEditor from './RuleEditor.svelte'

  let { ed, editing = $bindable('pinCushion') }: { ed: ArtifactsEditor; editing?: string } = $props()

  const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const satisfies readonly Rarity[]
  const TRIGGERS = ['On each dart', 'After your visit', 'On a treble', 'On a double', 'After a hit'] as const satisfies readonly Trigger[]
  const oneOf = <T extends string>(list: readonly T[], v: string, keep: T): T => list.find(x => x === v) ?? keep

  onMount(() => void ensureArtLibrary())

  const artifact = $derived<ArtifactDef | undefined>(ed.artifacts[editing])
  const classOne = $derived(ed.isClass(editing))
  const tag = (id: string) =>
    ed.isClass(id)
      ? Object.hasOwn(ed.draft.artifacts, id)
        ? 'Class · changed'
        : 'Class'
      : !ARTIFACT_IDS.some(x => x === id)
        ? 'New'
        : Object.hasOwn(ed.draft.artifacts, id)
          ? 'Changed'
          : 'Built-in'
  const problems = $derived(ed.problems.filter(p => p.split(':')[0].split('.')[1] === editing))
  const art = $derived(artifact?.art ? $artLibrary.items.find(a => a.slug === artifact.art) : undefined)
  let hover = $state(false)

  // Every edit writes the whole artifact back, so the editor's rules (an unchanged override is dropped) apply
  const change = (patch: Partial<ArtifactDef>) => artifact && ed.setArtifact(editing, { ...$state.snapshot(artifact), ...patch })
  const setRule = (i: number, r: Rule) => artifact && change({ rules: artifact.rules.map((x, j) => (j === i ? r : x)) })
  function setArt(slug: string | null) {
    if (!artifact) return
    const { art: _, ...rest } = $state.snapshot(artifact)
    ed.setArtifact(editing, slug ? { ...rest, art: slug } : rest)
  }
  function handWritten(on: boolean) {
    if (!artifact) return
    const { text: _, ...rest } = $state.snapshot(artifact)
    ed.setArtifact(editing, on ? { ...rest, text: describeArtifact(artifact) } : rest)
  }
</script>

<section class={CARD} aria-label="Artifacts">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <h2 class={H2}>Artifacts</h2>
    <button class={BTN_SM} onclick={() => (editing = ed.addArtifact())}>New artifact</button>
  </div>
  <ul class="flex flex-wrap gap-1" aria-label="Artifact list">
    {#each Object.entries(ed.artifacts) as [id, a] (id)}
      <li>
        <button
          class="{BTN_SM} {editing === id ? 'border-accent text-accent' : ''}"
          onclick={() => (editing = id)}
          aria-pressed={editing === id}
        >
          {a.name} <span class="text-text-muted">· {tag(id)}</span>
        </button>
      </li>
    {/each}
  </ul>

  {#if artifact}
    <div class="grid grid-cols-1 gap-4 border-t border-line-2 pt-3 xl:grid-cols-[1fr_320px]" data-testid="artifact-form">
      <div class="flex min-w-0 flex-col gap-3">
        <div class="flex flex-wrap items-end gap-3">
          <label class="flex flex-col gap-1 text-xs text-text-muted"
            >Name <input class={FIELD} value={artifact.name} maxlength="40" oninput={e => change({ name: e.currentTarget.value })} /></label
          >
          <label class="flex flex-col gap-1 text-xs text-text-muted"
            >Rarity
            {#if classOne}
              <span class="{FIELD} flex items-center">class (its class's own)</span>
            {:else}
              <select
                class={FIELD}
                value={artifact.rarity}
                onchange={e => change({ rarity: oneOf(RARITIES, e.currentTarget.value, 'common') })}
                aria-label="Rarity"
              >
                {#each RARITIES as r (r)}<option value={r}>{r}</option>{/each}
              </select>
            {/if}</label
          >
          <label class="flex flex-col gap-1 text-xs text-text-muted"
            >Trigger line
            <select
              class={FIELD}
              value={artifact.trigger}
              onchange={e => change({ trigger: oneOf(TRIGGERS, e.currentTarget.value, artifact.trigger) })}
              aria-label="Trigger"
            >
              {#each TRIGGERS as t (t)}<option value={t}>{t}</option>{/each}
            </select></label
          >
          <label class="flex flex-col gap-1 text-xs text-text-muted"
            >Sprite without art
            <select class={FIELD} value={artifact.sprite} onchange={e => change({ sprite: e.currentTarget.value })} aria-label="Sprite">
              {#each ARTIFACT_IDS as id (id)}<option value={id}>{id}</option>{/each}
            </select></label
          >
          <span class="text-xs text-text-muted">id <code>{editing}</code></span>
        </div>
        {#if classOne}
          <p class="text-xs text-text-muted" data-testid="class-flag">
            A class artifact: its class starts with it, no treasure or shop offers it, and it cannot be deleted.
          </p>
        {/if}

        <div class="flex flex-col gap-2">
          <span class="text-xs text-text-muted">Rules, in the order they fire</span>
          {#each artifact.rules as rule, i (i)}
            <RuleEditor
              {rule}
              label="Rule {i + 1}"
              onchange={(r: Rule) => setRule(i, r)}
              onremove={() => change({ rules: artifact.rules.filter((_, j) => j !== i) })}
            />
          {/each}
          <button
            class="{BTN_SM} self-start"
            onclick={() =>
              change({ rules: [...artifact.rules, { hook: 'onDart', when: [], effects: [{ effect: 'base_add', value: 5 }] }] })}
            >Add rule</button
          >
        </div>

        <div class="flex flex-col gap-1">
          <label class="flex items-center gap-2 text-sm"
            ><input type="checkbox" checked={artifact.text !== undefined} onchange={e => handWritten(e.currentTarget.checked)} />Write the
            text by hand</label
          >
          {#if artifact.text !== undefined}
            <textarea class="{FIELD} h-16 py-1" maxlength="240" aria-label="Text" oninput={e => change({ text: e.currentTarget.value })}
              >{artifact.text}</textarea
            >
            <p class="text-xs text-text-muted">From the rules: {describeArtifact(artifact)}</p>
          {/if}
        </div>

        <details>
          <summary class="cursor-pointer text-sm font-semibold">Art: {artifact.art ?? 'none (its sprite)'}</summary>
          <div class="mt-2 flex flex-col gap-2">
            <button class="{BTN_SM} self-start" onclick={() => setArt(null)} disabled={artifact.art === undefined}
              >No art: show the sprite</button
            >
            <ArtPicker value={artifact.art ?? null} onpick={(a: DungeonArt) => setArt(a.slug)} />
          </div>
        </details>

        {#each problems as p (p)}<p class="text-sm text-danger-text">{p}</p>{/each}
        <div class="flex flex-wrap gap-2">
          <button class={BTN} onclick={() => (editing = ed.addArtifact(editing))}>Duplicate</button>
          {#if Object.hasOwn(ed.draft.artifacts, editing) && ARTIFACT_IDS.some(x => x === editing)}
            <button class={BTN} onclick={() => ed.removeArtifact(editing)}>Revert to built-in</button>
          {:else if !ARTIFACT_IDS.some(x => x === editing)}
            <button
              class={BTN}
              onclick={() => {
                ed.removeArtifact(editing)
                editing = 'pinCushion'
              }}>Delete</button
            >
          {/if}
        </div>
      </div>

      <aside class="flex flex-col gap-3" aria-label="Preview" data-testid="artifact-preview">
        <div
          class="dg-theme flex min-h-32 items-center justify-center rounded-md bg-dg-bg p-4"
          role="img"
          aria-label="{artifact.name}, {art ? 'its art' : 'its sprite'}"
          onmouseenter={() => (hover = true)}
          onmouseleave={() => (hover = false)}
        >
          {#if art}
            <img src={artUrl(art, hover ? 'gif' : 'png')} alt="" width={art.width * 2} class="[image-rendering:pixelated]" />
          {:else if isSpriteId(artifact.sprite)}
            <PixelSprite id={artifact.sprite} scale={5} outline={RARITY_COLOR[artifact.rarity]} />
          {/if}
        </div>
        <p class="text-sm"><strong>{artifact.name}</strong> · {artifact.rarity} · {artifact.trigger}</p>
        <p class="text-sm" data-testid="artifact-text">{artifact.text ?? describeArtifact(artifact)}</p>
        {#if art}<p class="text-xs text-text-muted">Hover the picture to play its animation.</p>{/if}
      </aside>
    </div>
  {/if}
</section>
