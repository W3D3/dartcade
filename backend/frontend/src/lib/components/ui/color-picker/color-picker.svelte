<script lang="ts">
  // Any colour: a trigger that opens a bits-ui popover with svelte-awesome-color-picker's colour
  // area and hue slider (restyled to the theme), a hex field, preset swatches and, given the
  // surface it will sit on, a warning when the colour is hard to read there.
  import type { Snippet } from 'svelte'
  import { Popover } from 'bits-ui'
  import AwesomeColorPicker from 'svelte-awesome-color-picker'
  import { Check, TriangleAlert } from '@lucide/svelte'
  import PopoverPanel from '$lib/components/lobby/PopoverPanel.svelte'
  import { Input } from '$lib/components/ui/input'
  import { contrastRatio, READABLE } from '$lib/contrast'
  import { cn } from '$lib/utils.js'

  let {
    value = $bindable(),
    label,
    swatches = [],
    contrastWith,
    triggerClass,
    trigger,
  }: {
    /** Lower case #rrggbb. */
    value: string
    /** What the trigger and the popover are called. */
    label: string
    swatches?: readonly { hex: string; name: string }[]
    /** The surface the colour is shown on: warns when it doesn't read there (WCAG AA). */
    contrastWith?: string
    triggerClass?: string
    /** The trigger's content; a swatch of the colour by default. */
    trigger?: Snippet
  } = $props()

  const HEX = /^#?([0-9a-f]{6})$/i
  let typed = $state(value)
  const typedOk = $derived(HEX.test(typed.trim()))
  const lowContrast = $derived(contrastWith !== undefined && contrastRatio(value, contrastWith) < READABLE)

  const set = (hex: string) => {
    value = hex.toLowerCase()
    typed = value
  }
  const type = (text: string) => {
    typed = text
    const m = HEX.exec(text.trim())
    if (m) value = `#${m[1].toLowerCase()}`
  }
</script>

<Popover.Root onOpenChange={o => o && (typed = value)}>
  <Popover.Trigger
    aria-label="{label}: {value}. Change"
    class={cn('cursor-pointer focus-visible:outline-2 focus-visible:outline-accent', triggerClass)}
  >
    {#if trigger}{@render trigger()}{:else}
      <span class="block size-8 rounded-full border border-line-strong" style:background={value}></span>
    {/if}
  </Popover.Trigger>
  <PopoverPanel {label} role="dialog" width={248}>
    <div class="color-area flex flex-col gap-3 p-1.5">
      <AwesomeColorPicker
        bind:hex={() => value, (hex: string | null) => hex && set(hex)}
        {label}
        isDialog={false}
        isAlpha={false}
        isTextInput={false}
        sliderDirection="horizontal"
      />
      <label class="flex flex-col gap-1">
        <span class="field-label">Hex</span>
        <Input
          bind:value={() => typed, v => type(String(v ?? ''))}
          spellcheck={false}
          autocomplete="off"
          maxlength={7}
          aria-invalid={!typedOk}
          class="font-mono"
        />
        {#if !typedOk}<span class="text-caption text-danger-text">Use six hex digits, like #3fb6e8</span>{/if}
      </label>
      {#if swatches.length}
        <div role="radiogroup" aria-label="Presets" class="flex flex-wrap gap-1.5">
          {#each swatches as s (s.hex)}
            {@const selected = s.hex === value}
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={s.name}
              title={s.name}
              onclick={() => set(s.hex)}
              class="grid size-7 cursor-pointer place-items-center rounded-full border border-line-strong focus-visible:outline-2 focus-visible:outline-accent"
              style:background={s.hex}
            >
              {#if selected}<Check size={14} class="text-black" aria-hidden="true" />{/if}
            </button>
          {/each}
        </div>
      {/if}
      {#if lowContrast}
        <p role="status" class="flex items-start gap-1.5 text-caption text-warn">
          <TriangleAlert size={14} class="mt-px shrink-0" aria-hidden="true" />
          Hard to read on dark panels; it will be shown lighter there.
        </p>
      {/if}
    </div>
  </PopoverPanel>
</Popover.Root>

<style>
  .color-area {
    --cp-bg-color: transparent;
    --cp-border-color: var(--color-line-strong);
    --cp-text-color: var(--color-text);
    --focus-color: var(--color-accent);
    --picker-width: 224px;
    --picker-height: 140px;
    --picker-radius: var(--radius-md);
    --picker-indicator-size: 14px;
    --slider-width: 14px;
  }
  .color-area :global(.wrapper) {
    margin: 0;
    padding: 0;
    border: 0;
  }
</style>
