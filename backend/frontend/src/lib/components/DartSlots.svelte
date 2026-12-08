<script lang="ts">
  import { ChevronLeft, Ellipsis, Lock, X } from '@lucide/svelte'
  import { Popover } from 'bits-ui'
  // The three dart slots; tapping a thrown dart opens the correction picker, a sheet over the slots
  // that never covers the board nor takes room from it (correctionPicker.ts).
  import { pickerPlace } from '$lib/correctionPicker.js'
  import { nearbyPicks, parseLabel } from '$lib/dartUtils.js'
  import type { Slot } from '$lib/dartSlots.js'

  let {
    slots,
    onCorrect,
    popIndex = null,
    openDart = $bindable(null),
    showPopover = true,
    lockedSlots = false,
    short = false,
  }: {
    slots: Slot[]
    /** Tapping a thrown dart corrects it; without it the slots are view-only. */
    onCorrect?: (dartIndex: number, label: string) => void
    /** Slot of a dart that just landed big (≥ 50): it pops once. */
    popIndex?: number | null
    /** The dart being corrected (bindable, so the board can highlight it). */
    openDart?: number | null
    /** Off: tapping a dart only selects it (the phone keypad then replaces it). */
    showPopover?: boolean
    /** Someone else's visit in a ranked game: darts show as they land but cannot be corrected from here. */
    lockedSlots?: boolean
    /** A screen that fits the viewport (Dungeons & Darts): the slots keep their phone size at every width. */
    short?: boolean
  } = $props()

  let mode = $state<'quick' | 'full'>('quick')
  let mult = $state<'S' | 'D' | 'T'>('S')

  const isThrown = (s: Slot | undefined) => s?.kind === 'thrown' || s?.kind === 'miss'

  // Close the popover when its dart goes away (undo, takeout)
  $effect(() => {
    if (openDart !== null && !isThrown(slots[openDart])) openDart = null
  })

  const quickPicks = $derived(openDart !== null ? nearbyPicks(slots[openDart]?.label ?? 'Miss') : [])

  function toggle(i: number) {
    mode = 'quick'
    openDart = openDart === i ? null : i
  }
  // Measured when the picker opens (and again if the window resizes): the slots and the board it stays off
  let viewport = $state({ width: 0, height: 0 })
  function place(row: HTMLElement) {
    const slots = row.getBoundingClientRect()
    const board = (row.closest('main') ?? document).querySelector('[role="application"][aria-label="Dartboard"]')?.getBoundingClientRect()
    return pickerPlace(slots, board ?? null, viewport)
  }

  // Give focus back to the dart's slot before the popover (which holds it) goes away
  let slotRow: HTMLDivElement | undefined = $state()
  function close() {
    if (openDart !== null) slotRow?.querySelectorAll<HTMLElement>('button')[openDart]?.focus()
    openDart = null
    mode = 'quick'
  }
  function pick(label: string) {
    if (openDart === null) return
    onCorrect?.(openDart, label)
    close()
  }

  const nums = Array.from({ length: 20 }, (_, i) => i + 1)
  const multNames: Record<string, string> = { S: 'Single', D: 'Double', T: 'Treble' }
  // Phones: 58 px slots per Mobile-Match; desktop as before
  const slotBox = $derived(
    short
      ? 'h-[52px] [@media(max-height:700px)]:h-11 box-border rounded-lg px-1 py-1 flex flex-col items-center justify-center gap-[2px]'
      : 'h-[58px] md:h-[min(124px,14vh)] box-border rounded-lg md:rounded-card px-1 md:px-[14px] py-1 md:pt-[10px] md:pb-3 flex flex-col items-center justify-center gap-[2px] md:gap-2',
  )
  const slotLabel = $derived(
    short
      ? 'font-display font-bold text-[24px] leading-[0.9]'
      : 'font-display font-bold text-[26px] md:text-[min(66px,7.5vh)] leading-[0.9]',
  )
  const slotPoints = $derived(short ? 'text-[14px]' : 'text-[14px] md:text-[30px]')
</script>

<svelte:window
  bind:innerWidth={viewport.width}
  bind:innerHeight={viewport.height}
  onkeydown={(e: KeyboardEvent) => {
    if (e.key === 'Escape' && openDart !== null) close()
  }}
/>

<div class="min-w-0">
  <div bind:this={slotRow} class="grid grid-cols-3 gap-[10px]">
    {#each slots as slot, i (i)}
      {#if lockedSlots && (slot.kind === 'thrown' || slot.kind === 'miss')}
        {@const latest = slots.findLastIndex(s => s.kind === 'thrown' || s.kind === 'miss') === i}
        <div
          role="img"
          aria-label="{slot.aria}. Locked"
          class="{slotBox} relative bg-surface-hover {latest ? 'border-2 border-accent' : 'border border-line-chip'}"
        >
          <Lock size={16} aria-hidden="true" class="absolute right-3 top-[10px] text-ink-faint max-md:hidden" />
          <span class="{slotLabel} {slot.struck ? 'line-through text-text-muted' : 'text-text'}">{slot.label}</span>
          {#if latest}
            <span class="text-[11px] md:text-[13px] font-bold uppercase tracking-wordmark text-accent whitespace-nowrap"
              >{slot.points}<span class="max-md:hidden"> · just landed</span></span
            >
          {:else}
            <span class="font-display font-bold {slotPoints} leading-none text-text-muted">{slot.points}</span>
          {/if}
        </div>
      {:else if slot.kind === 'thrown' || slot.kind === 'miss'}
        <button
          type="button"
          onclick={() => toggle(i)}
          aria-expanded={openDart === i}
          disabled={!onCorrect}
          aria-label="{slot.aria}. Correct this dart"
          class="{slotBox} cursor-pointer disabled:cursor-default
                 {slot.alert
            ? 'bg-live-soft text-live-text border-0'
            : slot.kind === 'thrown'
              ? 'bg-accent text-accent-fg border-0'
              : 'bg-surface-chip text-text border border-line-key'}
                 {openDart === i ? '[box-shadow:0_0_0_3px_var(--color-bg),0_0_0_5px_var(--color-accent)]' : ''}"
          class:fx-pop={popIndex === i}
        >
          <span class="{slotLabel} {slot.struck ? 'line-through decoration-[3px] text-text-muted' : ''}">{slot.label}</span>
          <span class="font-display font-bold {slotPoints} leading-none whitespace-nowrap {slot.kind === 'miss' ? 'text-text-muted' : ''}"
            >{slot.points}</span
          >
        </button>
      {:else}
        <div
          class="{slotBox}
                    {slot.kind === 'suggested-next' || slot.kind === 'empty-next'
            ? 'border-2 border-dashed border-accent'
            : slot.kind === 'suggested-later'
              ? 'border-[1.5px] border-dashed border-line-next'
              : 'border-[1.5px] border-dashed border-line-dashed'}"
        >
          <span class="sr-only">{slot.aria}</span>
          {#if slot.kind === 'empty-next'}
            <span aria-hidden="true" class="size-3 rounded-full bg-accent"></span>
          {:else if slot.label}
            <span aria-hidden="true" class="{slotLabel} text-text-dim">{slot.label}</span>
            <span
              aria-hidden="true"
              class="text-[10px] md:text-[12px] leading-[1.15] font-semibold uppercase tracking-wordmark text-ink-faint text-center line-clamp-2 max-w-full shrink-0"
              >{slot.foot}</span
            >
          {/if}
        </div>
      {/if}
    {/each}
  </div>

  <Popover.Root open={openDart !== null && showPopover} onOpenChange={open => !open && close()}>
    <Popover.Portal>
      {#if openDart !== null && slotRow}
        {@const at = place(slotRow)}
        <!-- Placed anew when it switches to every segment: placed for the short quick picks, the taller grid would reach the board -->
        {#key mode}
          <!-- A board tap while it is open moves the dart (BoardOrKeypad), so a tap outside doesn't close it.
           Focus goes back to the dart's slot (close), not to a trigger. -->
          <Popover.Content
            role="dialog"
            aria-label="Correct dart {openDart + 1}"
            customAnchor={slotRow}
            side={at.side}
            sideOffset={at.sideOffset}
            align="start"
            alignOffset={at.alignOffset}
            avoidCollisions={false}
            trapFocus={false}
            preventScroll={false}
            onInteractOutside={e => e.preventDefault()}
            onCloseAutoFocus={e => e.preventDefault()}
            style="width: {at.width}px; max-height: {at.maxHeight}px"
            class="z-60 box-border px-3 pt-2 pb-3 rounded-card bg-surface-inset border border-line-popover
               flex flex-col gap-2 shadow-popover outline-none overflow-y-auto"
          >
            {@render picker(openDart)}
          </Popover.Content>
        {/key}
      {/if}
    </Popover.Portal>
  </Popover.Root>
</div>

{#snippet picker(dart: number)}
  <div class="flex items-center gap-2 min-w-0">
    {#if mode === 'full'}
      <button
        type="button"
        onclick={() => (mode = 'quick')}
        aria-label="Back to nearby segments"
        class="size-9 -ml-2 shrink-0 flex items-center justify-center border-0 text-ink-2 cursor-pointer"
      >
        <ChevronLeft size={16} />
      </button>
    {/if}
    <span class="text-[14px] font-semibold whitespace-nowrap">Correct dart {dart + 1}</span>
    <span class="text-[13px] text-text-muted truncate">
      Detected <strong class="text-text">{slots[dart]?.label}</strong> · or tap the board to move it
    </span>
    <button
      type="button"
      onclick={close}
      aria-label="Close"
      class="size-9 -mr-2 ml-auto shrink-0 flex items-center justify-center border-0 text-ink-2 cursor-pointer"
    >
      <X size={16} />
    </button>
  </div>

  {#if mode === 'quick'}
    <div class="grid gap-[6px]" style:grid-template-columns="repeat({quickPicks.length + 1}, minmax(0, 1fr))">
      {#each quickPicks as label (label)}
        <button
          type="button"
          onclick={() => pick(label)}
          class="h-11 min-w-0 flex flex-col items-center justify-center bg-surface-key border border-line-key rounded-key text-text cursor-pointer"
        >
          <span class="font-display font-bold text-[18px] leading-none">{label}</span>
          <span class="text-[10px] text-text-muted leading-tight">{parseLabel(label).score}</span>
        </button>
      {/each}
      <!-- An icon, not a word: it fits the narrowest phone in any language -->
      <button
        type="button"
        onclick={() => (mode = 'full')}
        aria-label="Other segments"
        title="Other segments"
        class="h-11 min-w-0 flex items-center justify-center border-[1.5px] border-dashed border-line-pip rounded-key text-accent cursor-pointer"
        ><Ellipsis size={18} strokeWidth={2.4} aria-hidden="true" /></button
      >
    </div>
  {:else}
    <div class="grid grid-cols-3 gap-1 p-1 bg-bg rounded-key">
      {#each ['S', 'D', 'T'] as const as m (m)}
        <button
          type="button"
          onclick={() => (mult = m)}
          aria-pressed={mult === m}
          class="h-9 border-0 rounded-chip text-[14px] cursor-pointer
                 {mult === m ? 'bg-accent text-accent-fg font-bold' : 'bg-transparent text-ink-2'}">{multNames[m]}</button
        >
      {/each}
    </div>
    <div class="grid grid-cols-10 gap-1">
      {#each nums as n (n)}
        <button
          type="button"
          onclick={() => pick(`${mult}${n}`)}
          aria-label="{multNames[mult]} {n}"
          class="h-10 bg-surface-key border border-line-key rounded-sm text-text font-display font-bold text-[18px] cursor-pointer"
          >{n}</button
        >
      {/each}
    </div>
    <div class="grid grid-cols-3 gap-1">
      <button
        type="button"
        onclick={() => pick('25')}
        class="h-10 bg-[#1e3a2b] border border-[#2f5a42] rounded-sm text-text text-[14px] font-semibold cursor-pointer"
        >25 · Outer bull</button
      >
      <button
        type="button"
        onclick={() => pick('Bull')}
        class="h-10 bg-[#4a1f1c] border border-[#6e2e2a] rounded-sm text-text text-[14px] font-semibold cursor-pointer">50 · Bull</button
      >
      <button
        type="button"
        onclick={() => pick('Miss')}
        class="h-10 border border-line-key rounded-sm text-ink-2 text-[14px] font-semibold cursor-pointer">Miss · 0</button
      >
    </div>
  {/if}
{/snippet}

<style>
  .fx-pop {
    animation: dc-pop 2.4s ease-out 1;
  }
  @keyframes dc-pop {
    0% {
      transform: scale(1);
      box-shadow: 0 0 0 0 rgba(198, 242, 78, 0.35);
    }
    12% {
      transform: scale(1.08);
      box-shadow: 0 0 0 10px rgba(198, 242, 78, 0.35);
    }
    40%,
    100% {
      transform: scale(1);
      box-shadow: 0 0 0 18px rgba(198, 242, 78, 0);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .fx-pop {
      animation: none;
    }
  }
</style>
