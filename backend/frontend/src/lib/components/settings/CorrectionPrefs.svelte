<!--
  Settings → Game preferences → Corrections: the correction lens on this device (lib/lensPrefs.svelte.ts),
  with a live preview of the lens over a dart, drawn by the board itself.
-->
<script lang="ts">
  import SettingsCard from '$lib/components/settings/SettingsCard.svelte'
  import SegmentedControl from '$lib/components/SegmentedControl.svelte'
  import SettingSwitch from '$lib/components/SettingSwitch.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import DartBoard from '$lib/components/DartBoard.svelte'
  import { LENS_DEFAULTS, LENS_SIZES, LENS_TOUCH, LENS_ZOOMS, lensPrefs, setLensPrefs, type LensPrefs } from '$lib/lensPrefs.svelte'

  const SIZE_LABELS = { small: 'Small', medium: 'Medium', large: 'Large' } as const
  const TOUCH_LABELS = { above: 'Above', side: 'Beside', off: 'Off' } as const
  const DART = {
    segment: { name: 'T20', number: 20, bed: 'Triple' as const, multiplier: 3 as const },
    score: 60,
    coords: { x: 0.03, y: 0.6 },
  }
  const canBuzz = typeof navigator !== 'undefined' && 'vibrate' in navigator
  // Same keys in the same order (the defaults' own), so their JSON compares them
  const isDefault = $derived(JSON.stringify(lensPrefs) === JSON.stringify(LENS_DEFAULTS))
</script>

<SettingsCard
  id="correction-lens"
  title="Corrections"
  description="The lens that magnifies the board while you move a dart. Only on this device."
>
  <div class="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_200px] gap-4 items-start">
    <div class="flex flex-col gap-4 min-w-0">
      <fieldset class="border-0 flex flex-col gap-2">
        <legend class="mb-2 text-body text-text-muted">Magnification</legend>
        <SegmentedControl
          label="Magnification"
          options={LENS_ZOOMS.map(z => ({ value: z, label: `${z}×` }))}
          value={lensPrefs.zoom}
          defaultValue={LENS_DEFAULTS.zoom}
          onchange={(zoom: LensPrefs['zoom']) => setLensPrefs({ zoom })}
        />
      </fieldset>
      <fieldset class="border-0 flex flex-col gap-2">
        <legend class="mb-2 text-body text-text-muted">Lens size</legend>
        <SegmentedControl
          label="Lens size"
          options={LENS_SIZES.map(size => ({ value: size, label: SIZE_LABELS[size] }))}
          value={lensPrefs.size}
          defaultValue={LENS_DEFAULTS.size}
          onchange={(size: LensPrefs['size']) => setLensPrefs({ size })}
        />
      </fieldset>
      <fieldset class="border-0 flex flex-col gap-2">
        <legend class="mb-2 text-body text-text-muted">On touch, the lens shows</legend>
        <SegmentedControl
          label="On touch, the lens shows"
          options={LENS_TOUCH.map(touch => ({ value: touch, label: TOUCH_LABELS[touch] }))}
          value={lensPrefs.touch}
          defaultValue={LENS_DEFAULTS.touch}
          onchange={(touch: LensPrefs['touch']) => setLensPrefs({ touch })}
        />
      </fieldset>
    </div>
    <!-- The preview: the board as in a match, the lens over a dart on T20 as a finger (or the mouse) would show it -->
    <div class="relative w-[200px] mx-auto" aria-hidden="true">
      <DartBoard darts={[DART]} selectedDart={0} previewLens={{ at: DART.coords, width: 200 }} />
    </div>
  </div>
  <div class="flex flex-col">
    <div class="py-[14px] border-t border-line-2">
      <SettingSwitch
        id="lens-label"
        label="Segment name"
        sub="T20, D16 or Miss in the lens's rim"
        checked={lensPrefs.label}
        onchange={(label: boolean) => setLensPrefs({ label })}
      />
    </div>
    <div class="py-[14px] border-t border-line-2">
      <SettingSwitch
        id="lens-snap"
        label="Snap to the segment"
        sub="A moved dart lands in the middle of its segment"
        checked={lensPrefs.snap}
        onchange={(snap: boolean) => setLensPrefs({ snap })}
      />
    </div>
    {#if canBuzz}
      <div class="py-[14px] border-t border-line-2">
        <SettingSwitch
          id="lens-haptic"
          label="Buzz on a new segment"
          sub="A short tick as the crosshair crosses a wire"
          checked={lensPrefs.haptic}
          onchange={(haptic: boolean) => setLensPrefs({ haptic })}
        />
      </div>
    {/if}
  </div>
  <Button variant="outline" class="self-start" disabled={isDefault} onclick={() => setLensPrefs({ ...LENS_DEFAULTS })}
    >Reset to defaults</Button
  >
</SettingsCard>
