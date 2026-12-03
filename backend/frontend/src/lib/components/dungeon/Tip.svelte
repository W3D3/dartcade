<script lang="ts">
  // A mechanic's tooltip (lib/dungeon/glossary.ts): hover, keyboard focus, or a tap on touch opens it;
  // Escape, an outside tap or scrolling closes it. Never on the board, and it ignores the pointer, so
  // it cannot steal a dart. The words are also in the page for screen readers (aria-describedby).
  import { Popover } from 'bits-ui'
  import type { Snippet } from 'svelte'
  import { highlight, type Entry } from '$lib/dungeon/glossary'
  import { tipGate } from '$lib/dungeon/tipGate.svelte'
  import ArtifactArt from './ArtifactArt.svelte'
  import PixelSprite from './PixelSprite.svelte'

  let {
    entry,
    children,
    side = 'top',
    class: className = '',
    style = undefined,
  }: { entry: Entry; children: Snippet; side?: 'top' | 'bottom'; class?: string; style?: string } = $props()
  const uid = $props.id()
  let open = $state(false)
  const shown = $derived(open && !tipGate.paused)
  const mouse = (e: PointerEvent) => e.pointerType === 'mouse'
</script>

<svelte:window onscrollcapture={() => (open = false)} />

<span id="tip-{uid}" class="sr-only">{entry.title}. {entry.text}</span>
<Popover.Root open={shown} onOpenChange={o => (open = o)}>
  <Popover.Trigger
    type="button"
    aria-describedby="tip-{uid}"
    {style}
    class="inline-flex cursor-help items-center focus-visible:outline-2 focus-visible:outline-dg-gold {className}"
    onpointerenter={(e: PointerEvent) => mouse(e) && (open = true)}
    onpointerleave={(e: PointerEvent) => mouse(e) && (open = false)}
    onfocus={(e: FocusEvent) => e.currentTarget instanceof HTMLElement && e.currentTarget.matches(':focus-visible') && (open = true)}
    onblur={() => (open = false)}
  >
    {@render children()}
  </Popover.Trigger>
  <Popover.Portal>
    <Popover.Content
      role="tooltip"
      {side}
      sideOffset={8}
      collisionPadding={8}
      trapFocus={false}
      onOpenAutoFocus={(e: Event) => e.preventDefault()}
      onCloseAutoFocus={(e: Event) => e.preventDefault()}
      class="dg-tip pointer-events-none z-60 flex w-max max-w-[min(280px,calc(100vw-16px))] gap-3 rounded-lg border-2 border-dg-line bg-dg-panel p-3 text-dg-text shadow-tooltip"
      data-testid="dg-tip"
    >
      {#if entry.art}<ArtifactArt id={entry.art} scale={3} outline={entry.outline} />{:else if entry.sprite}<PixelSprite
          id={entry.sprite}
          scale={3}
          outline={entry.outline}
        />{:else if entry.icon}<entry.icon
          class="mt-0.5 size-5 shrink-0"
          style={entry.tone ? `color: ${entry.tone}` : undefined}
          aria-hidden="true"
        />{/if}
      <span class="flex min-w-0 flex-col gap-1">
        <span class="font-display text-lg leading-none font-bold uppercase" style:color={entry.tone}>{entry.title}</span>
        {#if entry.kicker}<span class="text-xs tracking-wide text-dg-muted uppercase">{entry.kicker}</span>{/if}
        <span class="text-sm">
          {#each highlight(entry.text) as part, i (i)}{#if part.keyword}<b class="font-bold text-dg-gold">{part.text}</b
              >{:else}{part.text}{/if}{/each}
        </span>
      </span>
    </Popover.Content>
  </Popover.Portal>
</Popover.Root>

<style>
  :global(.dg-tip) {
    animation: dg-tip-in 0.12s ease-out;
  }
  @keyframes dg-tip-in {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    :global(.dg-tip) {
      animation: none;
    }
  }
</style>
