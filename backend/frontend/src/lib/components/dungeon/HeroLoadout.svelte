<script lang="ts">
  // A hero's plate as a button that opens their loadout in a modal (bits-ui Dialog, portaled to the body so
  // no scaled stage clips it): the portrait and class, HP, block and the healer's number, every artifact
  // with its effect and when it fires (the class's own first: the hero's passive), then what HP and block
  // mean. Focus stays inside; Escape, the backdrop or the X close it and focus returns to the plate. A
  // bottom sheet on phones, centred from md up; it scrolls inside and never past the viewport.
  import { Shield, X } from '@lucide/svelte'
  import { Dialog } from 'bits-ui'
  import type { Snippet } from 'svelte'
  import type { DungeonGame } from '$lib/api/game-ws'
  import { termEntry } from '$lib/dungeon/glossary'
  import { loadoutOf } from '$lib/dungeon/loadout'
  import { RARITY_COLOR } from '$lib/dungeon/view'
  import ArtifactArt from './ArtifactArt.svelte'
  import HpBar from './HpBar.svelte'
  import PixelSprite from './PixelSprite.svelte'

  let {
    hero,
    name,
    class: cls = '',
    children,
    ...rest
  }: { hero: DungeonGame['heroes'][number]; name: string; class?: string; children: Snippet; 'data-testid'?: string } = $props()
  const l = $derived(loadoutOf(hero, name))
  const uid = $props.id()
  const rules = $derived([termEntry('heroHp', { hp: l.hp, max: l.maxHp }), termEntry('block', { value: l.block })])
</script>

<Dialog.Root>
  <Dialog.Trigger
    {...rest}
    type="button"
    aria-label="{name}, HP {hero.hp} of {hero.maxHp}, block {hero.block}: show loadout"
    class="cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-dg-gold {cls}"
  >
    {@render children()}
  </Dialog.Trigger>
  <Dialog.Portal>
    <Dialog.Overlay class="fixed inset-0 z-60 bg-black/70" data-screenshot-omit />
    <Dialog.Content
      data-testid="hero-loadout"
      class="dg-theme fixed inset-x-0 bottom-0 z-60 flex max-h-[90dvh] flex-col overflow-hidden rounded-t-xl border-2 border-dg-line bg-dg-panel text-dg-text shadow-tooltip md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:w-[min(560px,calc(100vw-32px))] md:-translate-1/2 md:rounded-xl {l.dead
        ? 'grayscale'
        : ''}"
    >
      <header class="flex items-center gap-3 border-b border-dg-line p-4">
        <span class="flex size-16 shrink-0 items-center justify-center rounded-xl border border-dg-line bg-dg-bg">
          {#if l.classId}<PixelSprite id={l.classId} scale={3} />{/if}
        </span>
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <Dialog.Title class="truncate font-display text-2xl leading-none font-bold uppercase">{l.name}</Dialog.Title>
          <Dialog.Description class="flex items-center gap-2 text-sm text-dg-muted">
            {l.className ?? 'No class yet'}
            {#if l.dead}<span class="rounded-full bg-dg-hp px-2 font-display text-xs font-bold text-dg-text uppercase">Down</span>{/if}
          </Dialog.Description>
        </div>
        <Dialog.Close
          aria-label="Close"
          class="self-start rounded-md p-1.5 hover:bg-dg-raised focus-visible:outline-2 focus-visible:outline-dg-gold"
          ><X class="size-5" aria-hidden="true" /></Dialog.Close
        >
      </header>

      <div class="flex min-h-0 flex-col gap-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <section class="flex flex-col gap-2" aria-label="Vitals" data-testid="loadout-vitals">
          <HpBar hp={l.hp} maxHp={l.maxHp} tall />
          <div class="flex flex-wrap gap-2 text-sm">
            <span class="flex items-center gap-1.5 rounded-lg border border-dg-line bg-dg-raised px-2.5 py-1 text-dg-block"
              ><Shield class="size-4" aria-hidden="true" />Block {l.block}</span
            >
            {#if l.healSegment}<span class="rounded-lg border border-dg-line bg-dg-raised px-2.5 py-1 text-dg-heal"
                >Heals on {l.healSegment}</span
              >{/if}
          </div>
        </section>

        <section class="flex flex-col gap-2" aria-labelledby="loadout-artifacts-{uid}">
          <h3 id="loadout-artifacts-{uid}" class="font-display text-sm font-bold tracking-wider text-dg-muted uppercase">
            Artifacts · {l.artifacts.length}
          </h3>
          {#if l.artifacts.length === 0}
            <p class="text-sm text-dg-muted">No artifacts yet</p>
          {:else}
            <ul class="flex flex-col gap-2 p-0">
              {#each l.artifacts as a (a.id)}
                <li class="flex gap-3 rounded-xl border border-dg-line bg-dg-raised p-3" data-testid="loadout-artifact">
                  <span class="flex size-14 shrink-0 items-center justify-center rounded-lg bg-dg-bg">
                    <ArtifactArt id={a.id} scale={3} outline={RARITY_COLOR[a.rarity]} />
                  </span>
                  <span class="flex min-w-0 flex-col gap-0.5">
                    <span class="flex flex-wrap items-baseline gap-x-2">
                      <span class="font-display text-lg/tight font-bold uppercase">{a.name}</span>
                      <span class="font-display text-xs font-bold tracking-wider uppercase" style:color={RARITY_COLOR[a.rarity]}
                        >{a.rarity === 'class' ? 'Class · passive' : a.rarity}</span
                      >
                    </span>
                    <span class="text-sm">{a.description}</span>
                    <span class="font-display text-xs tracking-wider text-dg-gold uppercase">{a.trigger}</span>
                  </span>
                </li>
              {/each}
            </ul>
          {/if}
        </section>

        <section class="flex flex-col gap-2" aria-label="What they mean">
          <ul class="flex flex-col gap-1.5 p-0 text-sm text-dg-muted" data-testid="loadout-rules">
            {#each rules as r (r.title)}<li><b class="text-dg-text">{r.title}.</b> {r.text}</li>{/each}
          </ul>
        </section>
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
