<script lang="ts">
  // The speaker in the Dungeon match header: a popover with the sound settings. Keyboard and screen reader
  // friendly (bits-ui's Popover traps focus, Escape closes it); the icon shows whether anything is audible.
  import { Popover } from 'bits-ui'
  import { Volume2, VolumeX } from '@lucide/svelte'
  import { buttonVariants } from '$lib/components/ui/button/index.js'
  import { dungeonAudio } from '$lib/dungeon/audio/session.svelte'
  import type { GameSettings } from '$lib/gameSettings.js'
  import DungeonAudioControls from './DungeonAudioControls.svelte'

  let { settings = $bindable() }: { settings: GameSettings } = $props()
  const silent = $derived(settings.dungeonMuted || (settings.dungeonMusic === 0 && settings.dungeonSfx === 0))
</script>

<Popover.Root onOpenChange={open => dungeonAudio.play(open ? 'ui.open' : 'ui.close')}>
  <Popover.Trigger
    class={buttonVariants({ variant: 'outline', size: 'icon' })}
    aria-label={silent ? 'Sound settings (muted)' : 'Sound settings'}
    data-testid="dungeon-audio-button"
  >
    {#if silent}<VolumeX size={19} />{:else}<Volume2 size={19} />{/if}
  </Popover.Trigger>
  <Popover.Portal>
    <Popover.Content
      side="bottom"
      align="end"
      sideOffset={8}
      collisionPadding={8}
      aria-label="Dungeons &amp; Darts sound"
      class="z-60 box-border w-[min(340px,calc(100vw-16px))] rounded-card border border-line-popover bg-surface-inset p-4 shadow-popover"
    >
      <DungeonAudioControls bind:settings idPrefix="header-audio" />
    </Popover.Content>
  </Popover.Portal>
</Popover.Root>
