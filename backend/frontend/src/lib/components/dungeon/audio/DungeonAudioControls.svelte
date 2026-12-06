<script lang="ts">
  // The Dungeon's sound settings: music and effects volume, mute, pause in a hidden tab. One component for the
  // match header's popover and the Settings page, both bound to the same device settings.
  import SettingSwitch from '$lib/components/SettingSwitch.svelte'
  import VolumeSlider from '$lib/components/settings/VolumeSlider.svelte'
  import { dungeonAudio } from '$lib/dungeon/audio/session.svelte'
  import type { GameSettings } from '$lib/gameSettings.js'

  let { settings = $bindable(), idPrefix = 'dungeon-audio' }: { settings: GameSettings; idPrefix?: string } = $props()
</script>

<div class="flex flex-col gap-3" data-testid="dungeon-audio-controls">
  <VolumeSlider label="Music" bind:value={settings.dungeonMusic} />
  <VolumeSlider label="Sound effects" bind:value={settings.dungeonSfx} />
  <SettingSwitch
    id="{idPrefix}-muted"
    label="Mute all"
    bind:checked={settings.dungeonMuted}
    onchange={() => dungeonAudio.play('ui.toggle')}
  />
  <SettingSwitch
    id="{idPrefix}-focus"
    label="Pause when the tab is hidden"
    sub="Music and sounds stop while you are on another tab"
    bind:checked={settings.dungeonAudioFocusOnly}
    onchange={() => dungeonAudio.play('ui.toggle')}
  />
</div>
