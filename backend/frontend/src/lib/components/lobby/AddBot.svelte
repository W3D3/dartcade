<script lang="ts">
  // "+ Bot": a small popover to pick a bot's level and speed and add a bot seat. Sits next to
  // AddSomeone; unlike it, there's no text to type. The picker opens on what was picked last.
  import { Bot } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { LEVEL_AVERAGE, type BotSpeed } from '$shared/botLevels.js'
  import PopoverPanel from './PopoverPanel.svelte'
  import BotPicker from './BotPicker.svelte'
  import { Popover } from 'bits-ui'
  import { get } from 'svelte/store'
  import { rememberBot, rememberedBot } from '$lib/lobby/lastBot'

  let { gameId, onbot }: { gameId?: string; onbot: (level: number, speed: BotSpeed) => Promise<boolean> } = $props()

  let open = $state(false)
  const last = get(rememberedBot)
  let level = $state(last.level ?? Math.ceil(LEVEL_AVERAGE.length / 2))
  let speed = $state<BotSpeed>(last.speed ?? 'normal')

  async function add() {
    if (await onbot(level, speed)) {
      rememberBot(level, speed)
      open = false
    }
  }
</script>

<Popover.Root bind:open>
  <Popover.Trigger aria-haspopup="dialog">
    {#snippet child({ props })}
      <Button {...props} variant="outline" size="md" type="button" class="bg-surface-key border-0 font-semibold">
        <Bot size={16} />Add bot
      </Button>
    {/snippet}
  </Popover.Trigger>
  <PopoverPanel label="Bot difficulty" role="dialog" width={260}>
    <div class="flex flex-col gap-3 p-2">
      <BotPicker {gameId} bind:level bind:speed />
      <Button variant="outline" size="md" type="button" class="bg-surface-key border-0 font-semibold" onclick={() => void add()}
        >Add Level {level}</Button
      >
    </div>
  </PopoverPanel>
</Popover.Root>
