<script lang="ts">
  // Settings' Game preferences (Settings-Game board): the account-wide switches a match's game
  // settings drawer also changes (on that device only), and X01's New game defaults for the Play
  // page, offered with X01's own options, and the tier the coach grades you as (behind coach.enabled).
  // Only rows with a setting behind them.
  import SettingsCard from '$lib/components/settings/SettingsCard.svelte'
  import { parseSettings, type GameSettings } from '$lib/gameSettings.js'
  import { gameModes } from '$lib/gameModes'
  import SettingSwitch from '$lib/components/SettingSwitch.svelte'
  import SegmentedControl from '$lib/components/SegmentedControl.svelte'
  import Stepper from '$lib/components/Stepper.svelte'
  import CoachTargetSelect from '$lib/components/coach/CoachTargetSelect.svelte'
  import DungeonAudioControls from '$lib/components/dungeon/audio/DungeonAudioControls.svelte'
  import CorrectionPrefs from '$lib/components/settings/CorrectionPrefs.svelte'
  import { flag } from '$lib/flags'

  let { settings = $bindable() }: { settings: GameSettings } = $props()

  const coach = flag('coach.enabled')
  const dungeon = flag('gamemode.dungeon.enabled')

  const during = [
    {
      key: 'checkoutSuggestions',
      label: 'Checkout suggestions',
      sub: 'The finish or the setup dart, on the player cards and in the dart slots',
    },
    { key: 'visitSum', label: 'Visit sum', sub: 'Big total of the current visit' },
    { key: 'chalkboard', label: 'Chalkboard', sub: 'Scored and left for every visit this leg' },
    { key: 'callout180', label: '180 animation', sub: 'X01: a full-screen “One hundred and eighty!” when someone throws one' },
    { key: 'calloutLeg', label: 'Leg won animation', sub: 'X01: “Game shot and the 2nd leg” with the checkout' },
    { key: 'calloutMatch', label: 'Match won animation', sub: 'X01: “Game shot and the match” with the winner’s numbers' },
    { key: 'showMarkers', label: "Other players' targets", sub: 'Around the Clock: their next number on the board' },
  ] as const

  // X01's own options (from the backend); the card waits for them
  const x01 = $derived($gameModes.find(g => g.id === 'x01')?.configMeta)
  const THROW_ORDER: Record<string, string> = { off: 'Lobby order', wdc: 'Bull off · WDC', pdc: 'Bull off · PDC' }
  // The controls hand back plain values: the settings' own checks keep only valid ones
  const set = (key: 'x01StartScore' | 'x01OutMode' | 'x01FirstTo' | 'x01BullOff', v: unknown) =>
    (settings = parseSettings({ ...settings, [key]: v }))
</script>

<div class="grid grid-cols-1 xl:grid-cols-2 gap-4 md:gap-5 items-start">
  <section aria-labelledby="during-games" class="box-border p-4 md:p-[22px] card flex flex-col">
    <h2 id="during-games" class="text-[17px] font-semibold">During games</h2>
    <p class="m-0 mt-1 mb-[14px] text-kicker/normal text-text-dim">
      Your defaults on every board. Changing one in a game's settings applies to that board only.
    </p>
    {#each during as row (row.key)}
      <div class="py-[14px] border-t border-line-2">
        <SettingSwitch id="pref-{row.key}" label={row.label} sub={row.sub} bind:checked={settings[row.key]} />
      </div>
    {/each}
  </section>

  <div class="flex flex-col gap-4 md:gap-5">
    {#if x01}
      <SettingsCard
        id="new-game-defaults"
        title="New game defaults"
        description="Pre-filled on Play for X01. You can still change them per game."
        class="gap-4"
      >
        <fieldset class="border-0 flex flex-col gap-2">
          <legend class="mb-2 text-[15px] text-text-muted">X01 start score</legend>
          <SegmentedControl options={x01.startScore.options ?? []} value={settings.x01StartScore} onchange={v => set('x01StartScore', v)} />
        </fieldset>
        <fieldset class="border-0 flex flex-col gap-2">
          <legend class="mb-2 text-[15px] text-text-muted">Check-out</legend>
          <SegmentedControl options={x01.outMode.options ?? []} value={settings.x01OutMode} onchange={v => set('x01OutMode', v)} />
        </fieldset>
        <div class="flex justify-between items-center">
          <span class="text-[15px] text-text-muted">First to</span>
          <Stepper value={settings.x01FirstTo} label="legs" unit={n => (n === 1 ? 'leg' : 'legs')} onchange={n => set('x01FirstTo', n)} />
        </div>
        <fieldset class="border-0 flex flex-col gap-2">
          <legend class="mb-2 text-[15px] text-text-muted">Throw order</legend>
          <SegmentedControl
            options={(x01.bullOff.options ?? []).map(o => ({ ...o, label: THROW_ORDER[String(o.value)] ?? o.label }))}
            value={settings.x01BullOff}
            onchange={v => set('x01BullOff', v)}
          />
        </fieldset>
      </SettingsCard>
    {/if}
    <CorrectionPrefs />
    {#if $dungeon}
      <SettingsCard
        id="dungeon-sound"
        title="Dungeons &amp; Darts sound"
        description="Music and sound effects in a dungeon run. Only on this device."
      >
        <DungeonAudioControls bind:settings idPrefix="pref-dungeon-audio" />
      </SettingsCard>
    {/if}
    {#if $coach}
      <SettingsCard id="coach-target" title="Coach" description="The level the coach grades your legs and the live coach as.">
        <CoachTargetSelect />
      </SettingsCard>
    {/if}
  </div>
</div>
