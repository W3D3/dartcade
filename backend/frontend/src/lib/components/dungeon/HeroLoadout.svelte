<script lang="ts">
  // A hero's plate as a button that opens their loadout: class passive, HP and block, and every
  // artifact with its effect and when it fires. A non-modal popover (a bottom sheet on phones), so the
  // board and keypad keep their pointer events; Escape, an outside click or the X close it.
  import { X } from '@lucide/svelte'
  import { Popover } from 'bits-ui'
  import type { Snippet } from 'svelte'
  import type { DungeonGame } from '$lib/api/game-ws'
  import { termEntry } from '$lib/dungeon/glossary'
  import { loadoutOf } from '$lib/dungeon/loadout'
  import { RARITY_COLOR } from '$lib/dungeon/view'
  import ArtifactArt from './ArtifactArt.svelte'
  import PixelSprite from './PixelSprite.svelte'

  let {
    hero,
    name,
    class: cls = '',
    children,
    ...rest
  }: { hero: DungeonGame['heroes'][number]; name: string; class?: string; children: Snippet; 'data-testid'?: string } = $props()
  const l = $derived(loadoutOf(hero, name))
  const rules = $derived([termEntry('hp', { hp: l.hp, max: l.maxHp }), termEntry('block', { value: l.block, carry: l.blockCarry })])
</script>

<Popover.Root>
  <Popover.Trigger
    {...rest}
    type="button"
    aria-label="{name}, HP {hero.hp} of {hero.maxHp}, block {hero.block}: show loadout"
    class="cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-dg-gold {cls}"
  >
    {@render children()}
  </Popover.Trigger>
  <Popover.Portal>
    <Popover.Content
      side="bottom"
      sideOffset={8}
      collisionPadding={8}
      data-testid="hero-loadout"
      aria-label="{name}'s loadout"
      class="z-60 flex max-h-[min(80dvh,560px)] w-[320px] max-w-[calc(100vw-16px)] flex-col gap-3 overflow-y-auto rounded-lg border-2 border-dg-line bg-dg-panel p-3 text-dg-text shadow-tooltip max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none {l.dead
        ? 'opacity-70 grayscale'
        : ''}"
    >
      {#snippet child({ wrapperProps, props, open })}
        <!-- phones: the positioner's inline placement is overridden, so the popup is a sheet on the bottom edge -->
        {#if open}
          <div
            {...wrapperProps}
            class="max-sm:fixed! max-sm:inset-x-0! max-sm:top-auto! max-sm:bottom-0! max-sm:transform-none! max-sm:w-full! max-sm:min-w-0!"
          >
            <div {...props}>{@render body()}</div>
          </div>
        {/if}
      {/snippet}
    </Popover.Content>
  </Popover.Portal>
</Popover.Root>

{#snippet body()}
  <div class="flex items-center gap-3">
    {#if l.classId}<PixelSprite id={l.classId} scale={3} />{/if}
    <div class="flex min-w-0 flex-1 flex-col">
      <span class="truncate font-display text-xl font-bold uppercase leading-none">{l.name}</span>
      <span class="text-sm text-dg-muted">{l.passive?.name ?? 'No class yet'}{l.dead ? ' · down' : ''}</span>
    </div>
    <Popover.Close aria-label="Close" class="rounded-md p-1 hover:bg-dg-raised"><X class="size-5" aria-hidden="true" /></Popover.Close>
  </div>
  <p class="flex gap-3 text-sm" data-testid="loadout-vitals">
    <span>HP {l.hp}/{l.maxHp}</span><span class="text-dg-block">Block {l.block}</span>
    {#if l.healSegment}<span class="text-dg-muted">Heal on {l.healSegment}</span>{/if}
  </p>
  <ul class="flex flex-col gap-1 p-0 text-xs text-dg-muted" aria-label="What they mean" data-testid="loadout-rules">
    {#each rules as r (r.title)}<li><b class="text-dg-text">{r.title}.</b> {r.text}</li>{/each}
  </ul>
  {#if l.passive}
    <section class="flex flex-col gap-0.5" aria-label="Class passive">
      <h4 class="font-display text-sm font-bold uppercase text-dg-muted">Class passive</h4>
      <span class="text-sm">{l.passive.description}</span>
      <span class="text-xs uppercase tracking-wide text-dg-muted">{l.passive.trigger}</span>
    </section>
  {/if}
  <section class="flex flex-col gap-2" aria-label="Artifacts">
    <h4 class="font-display text-sm font-bold uppercase text-dg-muted">Artifacts · {l.artifacts.length}</h4>
    {#if l.artifacts.length === 0}
      <p class="text-sm text-dg-muted">No artifacts yet</p>
    {:else}
      <ul class="flex flex-col gap-2 p-0">
        {#each l.artifacts as a (a.id)}
          <li class="flex gap-2" data-testid="loadout-artifact">
            <ArtifactArt id={a.id} scale={3} outline={RARITY_COLOR[a.rarity]} />
            <span class="flex min-w-0 flex-col">
              <span class="font-display font-bold uppercase leading-tight">{a.name}</span>
              <span class="text-xs" style:color={RARITY_COLOR[a.rarity]}>{a.rarity} · hero</span>
              <span class="text-sm">{a.description}</span>
              <span class="text-xs uppercase tracking-wide text-dg-muted">{a.trigger}</span>
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/snippet}
