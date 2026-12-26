<script lang="ts">
  // A team's colour: one round swatch per preset (Team-Create, Tournament-Create's Edit team), and a
  // last one that opens the colour picker for any other colour.
  import { Pipette } from '@lucide/svelte'
  import { ColorPicker } from '$lib/components/ui/color-picker'
  import { THEME } from '$lib/theme'
  import { TEAM_COLOR_NAMES, TEAM_COLORS } from '$shared/teams.js'

  let { value = $bindable(), name }: { value: string; name: string } = $props()

  const presets = TEAM_COLORS.map(hex => ({ hex, name: TEAM_COLOR_NAMES[hex] }))
  const custom = $derived(!TEAM_COLORS.some(c => c === value))
</script>

<fieldset class="flex flex-col gap-1.5 border-0 p-0">
  <legend class="field-label mb-1.5">Colour</legend>
  <div class="flex flex-wrap gap-2.5">
    {#each TEAM_COLORS as c (c)}
      <label class="cursor-pointer rounded-full">
        <input type="radio" {name} value={c} bind:group={value} class="peer sr-only" aria-label={TEAM_COLOR_NAMES[c]} />
        <span class="swatch block size-8 rounded-full peer-focus-visible:outline-2 peer-focus-visible:outline-accent" style:background={c}
        ></span>
      </label>
    {/each}
    <ColorPicker bind:value label="Custom colour" swatches={presets} contrastWith={THEME.surfacePanel} triggerClass="rounded-full">
      {#snippet trigger()}
        <span
          class="swatch grid size-8 place-items-center rounded-full text-black"
          class:chosen={custom}
          class:rainbow={!custom}
          style:background={custom ? value : undefined}
        >
          <Pipette size={14} aria-hidden="true" class={custom ? 'mix-blend-difference text-white' : ''} />
        </span>
      {/snippet}
    </ColorPicker>
  </div>
</fieldset>

<style>
  :checked + .swatch,
  .swatch.chosen {
    box-shadow:
      0 0 0 2px var(--color-surface-1),
      0 0 0 4px var(--color-text);
  }
  .rainbow {
    background: conic-gradient(#ff6b6b, #eac24f, #7fd18f, #4fd1c5, #3fb6e8, #9b7bff, #ff6b9a, #ff6b6b);
  }
</style>
