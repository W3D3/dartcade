<!--
  The live wire's card (Defuse-Solo, -Bust): which wire of how many, how hard it is, its number, what's left
  of it this visit and the darts to cut it. Red after a bust or no outshot, until the darts come out.
  A cut ends the visit: until the darts come out it shows the wire just cut, done, not the next one.
-->
<script lang="ts">
  import type { DefuseGame } from '$lib/api/game-ws'
  import { TIER_LABEL, WIRE_INK, visitEnd } from '$lib/defuse/view'
  import TierMark from './TierMark.svelte'

  let {
    game,
    compact = false,
    row = false,
  }: {
    game: Pick<DefuseGame, 'wires' | 'live' | 'visit' | 'route'>
    compact?: boolean
    /** Phones: everything on one row. */
    row?: boolean
  } = $props()

  const last = $derived(game.visit.at(-1))
  const cut = $derived(last?.result === 'cut')
  const index = $derived(cut && last ? last.wire : game.live)
  const wire = $derived(index === null ? null : game.wires[index])
  const ended = $derived(visitEnd(game))
  const bust = $derived(ended !== null)
  const title = $derived(cut ? 'Wire cut' : (ended ?? 'Live wire'))
  const left = $derived(cut ? 0 : (wire?.left ?? wire?.number))
</script>

{#if wire && index !== null}
  {#if row}
    <!-- Phones: one row, so the bomb, the board and the slots fit the screen with it -->
    <section
      aria-label="{title} {index + 1} of {game.wires.length}: {wire.number}, {TIER_LABEL[wire.colour]}"
      class="shrink-0 box-border rounded-2xl bg-surface-active border-2 px-3 py-2 flex items-center gap-3 {bust
        ? 'border-live'
        : 'border-accent'}"
    >
      <div class="flex flex-col gap-1 min-w-0">
        <span class="text-caption font-bold label-caps whitespace-nowrap {bust ? 'text-live' : 'text-accent'}"
          >{title} <span class="font-normal text-text-muted">{index + 1}/{game.wires.length}</span></span
        >
        <span class="inline-flex items-center gap-[6px] text-small font-bold whitespace-nowrap" style:color={WIRE_INK[wire.colour].main}
          ><TierMark colour={wire.colour} />{TIER_LABEL[wire.colour]}</span
        >
      </div>
      <div class="flex flex-col items-center leading-none">
        <span class="type-checkout {cut ? 'text-accent' : 'text-text'}">{left}</span>
        <span class="text-caption label-caps text-text-muted">of {wire.number}</span>
      </div>
      {#if !bust && !cut && game.route}
        <div class="ml-auto flex flex-col items-end gap-1 min-w-0">
          <span class="text-caption label-caps text-text-muted">To cut</span>
          <span class="text-body font-semibold text-text text-right">{game.route.join(' ')}</span>
        </div>
      {/if}
    </section>
  {:else}
    <section
      aria-label="{title} {index + 1} of {game.wires.length}: {wire.number}, {TIER_LABEL[wire.colour]}"
      class="shrink-0 box-border rounded-2xl bg-surface-active border-2 flex flex-col {compact
        ? 'px-4 py-3 gap-2'
        : 'px-[22px] py-[18px] gap-3'} {bust ? 'border-live' : 'border-accent'}"
    >
      <div class="flex items-center gap-[10px]">
        <span class="text-caption font-bold label-caps {bust ? 'text-live' : 'text-accent'}">{title}</span>
        <span class="text-small text-text-muted">{index + 1} of {game.wires.length}</span>
        <span
          class="ml-auto inline-flex items-center gap-[7px] h-7 px-3 rounded-full text-small font-bold label-caps whitespace-nowrap"
          style:background="color-mix(in srgb, {WIRE_INK[wire.colour].main} 18%, var(--color-surface-panel))"
          style:color={WIRE_INK[wire.colour].main}
        >
          <TierMark colour={wire.colour} />{TIER_LABEL[wire.colour]}
        </span>
      </div>
      <div class="flex items-end gap-[22px]">
        <div class="flex flex-col gap-[2px]">
          <span class="text-caption label-caps text-text-muted">Wire</span>
          <span class="type-checkout text-ink-2">{wire.number}</span>
        </div>
        <div class="flex flex-col gap-[2px]">
          <span class="text-caption label-caps text-text-muted">Left</span>
          <span class="font-display {compact ? 'text-glyph' : 'text-hero'} {cut ? 'text-accent' : 'text-text'}">{left}</span>
        </div>
        {#if !bust && !cut && game.route}
          <div class="ml-auto flex flex-col items-end gap-1 max-w-[170px]">
            <span class="text-caption label-caps text-text-muted">To cut</span>
            <span class="text-body font-semibold text-text text-right">{game.route.join(' ')}</span>
          </div>
        {/if}
      </div>
    </section>
  {/if}
{/if}
