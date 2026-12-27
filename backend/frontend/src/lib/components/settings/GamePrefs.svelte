<script lang="ts">
  // Settings' Game preferences (Settings-Game board): General, what applies to every game (the
  // account-wide switches a match's game settings drawer also changes, on that device only, and
  // the correction lens), then one group per mode that has settings (lib/settings/gamePrefs.ts).
  // The coach's level is not here: it is set on the Coach page.
  import { tick } from 'svelte'
  import SettingsCard from '$lib/components/settings/SettingsCard.svelte'
  import { parseSettings, type GameSettings } from '$lib/gameSettings.js'
  import { gameModes, shownModes } from '$lib/gameModes'
  import { GENERAL_SWITCHES, prefModes, type PrefSwitch } from '$lib/settings/gamePrefs'
  import { hrefs } from '$lib/routes'
  import SettingSwitch from '$lib/components/SettingSwitch.svelte'
  import SegmentedControl from '$lib/components/SegmentedControl.svelte'
  import Stepper from '$lib/components/Stepper.svelte'
  import GameModeIcon from '$lib/components/GameModeIcon.svelte'
  import DungeonAudioControls from '$lib/components/dungeon/audio/DungeonAudioControls.svelte'
  import CorrectionPrefs from '$lib/components/settings/CorrectionPrefs.svelte'
  import { flag } from '$lib/flags'
  import { gameTitle } from '$shared/gameNames'

  // `focus`: the group the address names (`#/settings/game/x01`, or `general`): opened and scrolled to
  let { settings = $bindable(), focus }: { settings: GameSettings; focus?: string } = $props()

  const coach = flag('coach.enabled')
  const modes = $derived(prefModes($shownModes))
  const current = $derived(focus && (focus === 'general' || modes.some(m => m.id === focus)) ? focus : 'general')

  $effect(() => {
    if (!focus) return
    const el = document.getElementById(`game-${focus}`)
    if (el instanceof HTMLDetailsElement) el.open = true
    void tick().then(() => el?.scrollIntoView({ block: 'start' }))
  })

  // X01's own options (from the backend); the card waits for them
  const x01 = $derived($gameModes.find(g => g.id === 'x01')?.configMeta)
  const THROW_ORDER: Record<string, string> = { off: 'Lobby order', wdc: 'Bull off · WDC', pdc: 'Bull off · PDC' }
  // The controls hand back plain values: the settings' own checks keep only valid ones
  const set = (key: 'x01StartScore' | 'x01OutMode' | 'x01FirstTo' | 'x01BullOff', v: unknown) =>
    (settings = parseSettings({ ...settings, [key]: v }))
</script>

{#snippet switches(rows: PrefSwitch[])}
  {#each rows as row (row.key)}
    <div class="py-[14px] border-t border-line-2">
      <SettingSwitch id="pref-{row.key}" label={row.label} sub={row.sub} bind:checked={settings[row.key]} />
    </div>
  {/each}
{/snippet}

<div class="flex flex-col gap-4 md:gap-5">
  <nav aria-label="Game preferences" class="flex gap-2 overflow-x-auto scrollbar-none">
    {#each [{ id: 'general', title: 'General' }, ...modes.map(m => ({ id: m.id, title: gameTitle(m.id) }))] as g (g.id)}
      <a
        href={hrefs.settings('game', undefined, g.id)}
        aria-current={g.id === current ? 'true' : undefined}
        class="min-h-10 px-4 inline-flex items-center shrink-0 whitespace-nowrap rounded-full border text-label no-underline transition-colors {g.id ===
        current
          ? 'border-accent text-text! font-semibold'
          : 'border-line text-text-muted! font-medium hover:text-text!'}">{g.title}</a
      >
    {/each}
  </nav>

  <div id="game-general" class="grid grid-cols-1 xl:grid-cols-2 gap-4 md:gap-5 items-start scroll-mt-4">
    <section aria-labelledby="general-games" class="box-border p-4 md:p-[22px] card flex flex-col">
      <h2 id="general-games" class="text-[17px] font-semibold">General</h2>
      <p class="m-0 mt-1 mb-[14px] text-kicker/normal text-text-dim">
        Your defaults on every board, in every game. Changing one in a game's settings applies to that board only.
      </p>
      {@render switches(GENERAL_SWITCHES)}
      {#if $coach}
        <p class="pt-[14px] border-t border-line-2 text-small text-text-dim">
          The level the coach grades you as: <a href={hrefs.coach()} class="font-semibold no-underline">change this on the Coach page</a>.
        </p>
      {/if}
    </section>
    <CorrectionPrefs />
  </div>

  {#each modes as m (m.id)}
    <details id="game-{m.id}" open class="group card scroll-mt-4">
      <summary class="flex items-center gap-3 p-4 md:px-[22px] cursor-pointer min-h-14 [&::-webkit-details-marker]:hidden">
        <GameModeIcon mode={m} />
        <h2 class="grow text-body font-semibold">{gameTitle(m.id)}</h2>
        <span aria-hidden="true" class="text-text-muted transition-transform group-open:rotate-90">›</span>
      </summary>
      <div class="grid grid-cols-1 xl:grid-cols-2 gap-4 md:gap-5 items-start p-4 pt-0 md:p-[22px] md:pt-0">
        {#if m.prefs.switches.length}
          <div class="flex flex-col">{@render switches(m.prefs.switches)}</div>
        {/if}
        {#if 'newGameDefaults' in m.prefs && x01}
          <SettingsCard
            id="new-game-defaults"
            title="New game defaults"
            description="Pre-filled on Play for X01. You can still change them per game."
            class="gap-4"
          >
            <fieldset class="border-0 flex flex-col gap-2">
              <legend class="mb-2 text-[15px] text-text-muted">X01 start score</legend>
              <SegmentedControl
                options={x01.startScore.options ?? []}
                value={settings.x01StartScore}
                onchange={v => set('x01StartScore', v)}
              />
            </fieldset>
            <fieldset class="border-0 flex flex-col gap-2">
              <legend class="mb-2 text-[15px] text-text-muted">Check-out</legend>
              <SegmentedControl options={x01.outMode.options ?? []} value={settings.x01OutMode} onchange={v => set('x01OutMode', v)} />
            </fieldset>
            <div class="flex justify-between items-center">
              <span class="text-[15px] text-text-muted">First to</span>
              <Stepper
                value={settings.x01FirstTo}
                label="legs"
                unit={n => (n === 1 ? 'leg' : 'legs')}
                onchange={n => set('x01FirstTo', n)}
              />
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
        {#if 'audio' in m.prefs}
          <SettingsCard id="dungeon-sound" title="Sound" description="Music and sound effects in a dungeon run. Only on this device.">
            <DungeonAudioControls bind:settings idPrefix="pref-dungeon-audio" />
          </SettingsCard>
        {/if}
      </div>
    </details>
  {/each}
</div>
