<script lang="ts">
  // A bot's settings: its level (1-20) on a slider, with its face and, in X01, its average; and how
  // fast it throws. Shared by Add bot and Edit bot.
  import { Slider } from '$lib/components/ui/slider/index.js'
  import SegmentedControl from '$lib/components/SegmentedControl.svelte'
  import Avatar from '$lib/components/Avatar.svelte'
  import { LEVEL_AVERAGE, botLevelLabel, type BotSpeed } from '$shared/botLevels.js'

  let { gameId, level = $bindable(), speed = $bindable() }: { gameId?: string; level: number; speed: BotSpeed } = $props()

  const speeds: { value: BotSpeed; label: string }[] = [
    { value: 'fast', label: 'Fast' },
    { value: 'normal', label: 'Normal' },
    { value: 'slow', label: 'Slow' },
  ]
</script>

<div class="flex items-center gap-3">
  <Avatar name="Level {level}" face={{ avatar: { kind: 'none' }, userId: null, bot: { level } }} size={36} />
  <div class="flex flex-col leading-tight">
    <span id="bot-level-name" class="text-[14px] font-semibold text-text">Level {level}</span>
    {#if gameId === 'x01'}
      <span class="text-[12px] text-text-dim">{botLevelLabel(level, gameId)}</span>
    {/if}
  </div>
</div>
<Slider bind:value={level} min={1} max={LEVEL_AVERAGE.length} labelledby="bot-level-name" />
<div class="flex flex-col gap-2">
  <span id="bot-speed-name" class="field-label">Speed</span>
  <SegmentedControl options={speeds} bind:value={speed} labelledby="bot-speed-name" />
</div>
