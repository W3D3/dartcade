<script lang="ts">
  import { hrefs } from '$lib/routes'
  import { ChevronRight, MonitorPlay, X } from '@lucide/svelte'
  // Game settings as a drawer on the right, below the header (Settings-InGame board).
  import { onMount } from 'svelte'
  import { Dialog } from 'bits-ui'
  import { Checkbox } from '$lib/components/ui/checkbox/index.js'
  import type { BoardView, GameSettings } from '$lib/gameSettings.js'
  import type { ScoreUpdates } from '$lib/heldScore.js'
  import type { QualityChoice } from '$lib/minigolf/quality.js'
  import { loadVoiceLibrary, voiceLibrary } from '$lib/caller/voices.js'
  import { audioContext } from '$lib/sounds.js'
  import SettingSwitch from './SettingSwitch.svelte'
  import VolumeSlider from './settings/VolumeSlider.svelte'
  import VoiceSelect from './settings/VoiceSelect.svelte'
  import OptionSelect from './settings/OptionSelect.svelte'
  import SegmentedControl from './SegmentedControl.svelte'
  import { LENS_ZOOMS, lensPrefs, setLensPrefs, type LensPrefs } from '$lib/lensPrefs.svelte'
  import { BOARD_VIEWS, BOARD_VIEW_LABELS } from '$lib/gameSettings.js'
  import { flag } from '$lib/flags'
  import { drawerRows } from '$lib/gameViews/settings.js'
  import SectionLabel from '$lib/components/SectionLabel.svelte'

  let {
    settings = $bindable(),
    gameId,
    scoreBased = false,
    bigScreenBoardId = null,
    onclose,
  }: { settings: GameSettings; gameId: string; scoreBased?: boolean; bigScreenBoardId?: string | null; onclose: () => void } = $props()

  const bigScreenOn = flag('bigscreen.enabled')
  const winSoundsOn = flag('winsounds.enabled')

  const display = [
    {
      key: 'checkoutSuggestions',
      label: 'Checkout suggestions',
      sub: 'The finish or the setup dart, on the player cards and in the dart slots',
    },
    { key: 'visitSum', label: 'Visit sum', sub: undefined },
    { key: 'chalkboard', label: 'Chalkboard', sub: undefined },
    { key: 'callout180', label: '180 animation', sub: undefined },
    { key: 'calloutLeg', label: 'Leg won animation', sub: undefined },
    { key: 'calloutMatch', label: 'Match won animation', sub: undefined },
    { key: 'showMarkers', label: "Other players' targets", sub: 'Outline their next number on the dartboard' },
    { key: 'aimDial', label: 'Direction wheel', sub: 'Around your ball while you aim' },
    { key: 'slowMotion', label: 'Slow motion', sub: 'When the ball gets close to the cup' },
  ] as const
  const shown = $derived(drawerRows(gameId))
  const rows = $derived(display.filter(r => shown.display.includes(r.key)))
  const scoreUpdates: { value: ScoreUpdates; label: string }[] = [
    { value: 'dart', label: 'Every dart' },
    { value: 'visit', label: 'After the visit' },
  ]
  const qualities: { value: QualityChoice; label: string }[] = [
    { value: 'auto', label: 'Auto' },
    { value: 'low', label: 'Low' },
    { value: 'medium', label: 'Medium' },
    { value: 'high', label: 'High' },
  ]
  const boardViews: { value: BoardView; label: string }[] = BOARD_VIEWS.map(v => ({ value: v, label: BOARD_VIEW_LABELS[v] }))
  const allSounds = [
    { key: 'soundHit', label: 'Hit' },
    { key: 'soundTreble', label: 'Treble' },
    { key: 'soundMiss', label: 'Miss' },
    { key: 'soundSwitch', label: 'Player switch' },
    { key: 'soundBust', label: 'Bust' },
    { key: 'soundBall', label: 'Ball' },
    { key: 'winSounds', label: 'Wins' },
  ] as const
  const sounds = $derived(allSounds.filter(r => shown.sounds.includes(r.key) && (r.key !== 'winSounds' || $winSoundsOn)))

  // The caller (score-based games) picks from the user's voices, loaded fresh when the drawer opens
  onMount(() => {
    if (scoreBased) void loadVoiceLibrary()
  })
</script>

<!-- A bits-ui Dialog (focus kept inside, Escape, focus back to the cog), closed by unmounting it.
     The backdrop takes clicks outside, so the cog stays clickable: no scroll lock. -->
<Dialog.Root bind:open={() => true, open => !open && onclose()}>
  <div role="presentation" class="fixed inset-x-0 top-14 md:top-16 bottom-0 z-40 bg-[rgba(8,9,7,0.62)]" onclick={onclose}></div>

  <Dialog.Content
    aria-labelledby="game-settings-title"
    interactOutsideBehavior="ignore"
    preventScroll={false}
    class="fixed top-14 md:top-16 right-0 bottom-0 z-50 w-[460px] max-w-full box-border px-4 md:px-7 pt-5 pb-6 flex flex-col overflow-y-auto scrollbar-themed
         bg-surface-active border-l border-line-2 [box-shadow:-24px_0_48px_rgba(0,0,0,.45)] outline-none"
  >
    <div class="h-12 shrink-0 flex items-center justify-between">
      <h2 id="game-settings-title" class="font-display font-bold text-[28px] uppercase">Game settings</h2>
      <button
        type="button"
        onclick={onclose}
        aria-label="Close settings"
        class="size-11 -mr-2 flex items-center justify-center border-0 text-ink-2 cursor-pointer"
      >
        <X size={18} />
      </button>
    </div>

    <section class="py-[18px] border-t border-line-2 flex flex-col gap-4">
      <SectionLabel as="h3">Display</SectionLabel>
      {#each rows as row (row.key)}
        <SettingSwitch id="setting-{row.key}" label={row.label} sub={row.sub} bind:checked={settings[row.key]} />
      {/each}
      <div class="flex flex-col gap-2">
        <span class="flex flex-col gap-[2px]">
          <span id="setting-boardView" class="text-[15px] text-text">Board view</span>
          <span class="text-[13px] text-text-dim">Drawn, or a camera's picture of the real board after each dart</span>
        </span>
        <!-- Phones: five options don't fit side by side, so a menu -->
        <div class="sm:hidden">
          <OptionSelect
            value={settings.boardView}
            groups={[{ options: boardViews }]}
            labelledby="setting-boardView"
            class="w-full"
            onchange={(v: string) => {
              const view = BOARD_VIEWS.find(b => b === v)
              if (view) settings.boardView = view
            }}
          />
        </div>
        <SegmentedControl labelledby="setting-boardView" options={boardViews} bind:value={settings.boardView} class="hidden sm:flex" />
      </div>
      {#if gameId === 'minigolf'}
        <div class="flex flex-col gap-2">
          <span class="flex flex-col gap-[2px]">
            <span id="setting-minigolfQuality" class="text-body text-text">3D quality</span>
            <span class="text-small text-text-dim">On this device. Lower runs smoother on slow screens such as a Raspberry Pi</span>
          </span>
          <SegmentedControl labelledby="setting-minigolfQuality" options={qualities} bind:value={settings.minigolfQuality} />
        </div>
      {/if}
      {#if gameId === 'x01'}
        <div class="flex flex-col gap-2">
          <span class="flex flex-col gap-[2px]">
            <span id="setting-scoreUpdates" class="text-[15px] text-text">Score left</span>
            <span class="text-[13px] text-text-dim">When the big score counts down</span>
          </span>
          <SegmentedControl labelledby="setting-scoreUpdates" options={scoreUpdates} bind:value={settings.scoreUpdates} />
        </div>
      {/if}
      {#if gameId !== 'minigolf'}
        <!-- This device's correction lens (lensPrefs): the magnification here, the rest in Settings -->
        <div class="flex flex-col gap-2">
          <span class="flex flex-col gap-[2px]">
            <span id="setting-lensZoom" class="text-body text-text">Correction lens</span>
            <span class="text-small text-text-dim">How much it magnifies the board, on this device</span>
          </span>
          <SegmentedControl
            labelledby="setting-lensZoom"
            options={LENS_ZOOMS.map(zoom => ({ value: zoom, label: `${zoom}×` }))}
            value={lensPrefs.zoom}
            onchange={(zoom: LensPrefs['zoom']) => setLensPrefs({ zoom })}
          />
          <a
            href={hrefs.settings('game')}
            class="self-start min-h-10 inline-flex items-center gap-[6px] text-label font-semibold no-underline"
          >
            More lens settings<ChevronRight size={14} strokeWidth={2.2} />
          </a>
        </div>
      {/if}
    </section>

    <section class="py-[18px] border-t border-line-2 flex flex-col gap-4">
      <SectionLabel as="h3">Sound effects</SectionLabel>
      <VolumeSlider bind:value={settings.effectsVolume} />
      <div class="grid grid-cols-2 gap-x-4">
        {#each sounds as row (row.key)}
          <label class="h-11 flex items-center gap-3 cursor-pointer text-[15px]">
            <Checkbox bind:checked={settings[row.key]} class="size-6" />
            {row.label}
          </label>
        {/each}
      </div>
    </section>

    {#if scoreBased}
      <section class="py-[18px] border-t border-line-2 flex flex-col gap-4">
        <SectionLabel as="h3">Caller</SectionLabel>
        <SettingSwitch
          id="setting-callerOn"
          label="Caller"
          sub="Calls each visit and your checkouts"
          bind:checked={settings.callerOn}
          onchange={() => {
            audioContext()
          }}
        />
        {#if settings.callerOn}
          <SettingSwitch
            id="setting-callerCheckouts"
            label="Checkout calls"
            sub="“You require 121” when the next thrower can finish"
            bind:checked={settings.callerCheckouts}
          />
          {#if settings.callerCheckouts}
            <SettingSwitch
              id="setting-callerCheckoutRepeat"
              label="Repeat checkout calls"
              sub="Say it again while the score stays the same"
              bind:checked={settings.callerCheckoutRepeat}
            />
          {/if}
        {/if}
        <div class="flex items-center justify-between gap-4">
          <span id="setting-callerVoice" class="text-[15px] text-text">Voice</span>
          <VoiceSelect
            bind:value={settings.callerVoice}
            packs={$voiceLibrary.packs}
            builtins={$voiceLibrary.builtins}
            labelledby="setting-callerVoice"
          />
        </div>
        <div class="flex flex-col gap-1">
          <a
            href={hrefs.settings('caller')}
            class="self-start min-h-10 inline-flex items-center gap-[6px] text-[14px] font-semibold no-underline"
          >
            Manage voices<ChevronRight size={14} strokeWidth={2.2} />
          </a>
          <span class="text-[12px] text-text-dim">Import packs, delete them and set caller defaults in Settings.</span>
        </div>
      </section>
    {/if}

    {#if bigScreenBoardId && $bigScreenOn}
      <section class="py-[18px] border-t border-line-2 flex flex-col gap-3">
        <SectionLabel as="h3">Big screen</SectionLabel>
        <a
          href={hrefs.bigScreen(bigScreenBoardId)}
          class="self-start min-h-10 inline-flex items-center gap-2 text-[14px] font-semibold no-underline"
        >
          <MonitorPlay size={16} />Show the big screen in this window
        </a>
      </section>
    {/if}

    <p class="mt-auto mb-0 text-[13px] text-text-dim">Saved on this device. Changes apply right away.</p>
  </Dialog.Content>
</Dialog.Root>
