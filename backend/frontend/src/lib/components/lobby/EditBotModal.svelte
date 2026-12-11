<script lang="ts">
  // Edit bot (the row's ⋯ menu): a bot's level and speed, changed in place; the next game plays it.
  import type { LobbyPerson } from '$lib/api/lobby-ws'
  import { Button } from '$lib/components/ui/button/index.js'
  import { Modal } from '$lib/components/ui/modal/index.js'
  import type { BotSpeed } from '$shared/botLevels.js'
  import BotPicker from './BotPicker.svelte'

  let {
    person,
    gameId,
    onsave,
    onclose,
  }: {
    person: LobbyPerson & { bot: NonNullable<LobbyPerson['bot']> }
    gameId?: string
    onsave: (bot: { level: number; speed: BotSpeed }) => Promise<boolean>
    onclose: () => void
  } = $props()

  // A draft from the bot as it was when the dialog opened
  // svelte-ignore state_referenced_locally
  let level = $state(person.bot.level)
  // svelte-ignore state_referenced_locally
  let speed = $state<BotSpeed>(person.bot.speed)

  async function save() {
    if (await onsave({ level, speed })) onclose()
  }
</script>

<Modal title="Edit {person.name}" {onclose} dismissOnBackdrop widthClass="max-w-[360px]" zClass="z-[200]">
  <div class="flex flex-col gap-3">
    <BotPicker {gameId} bind:level bind:speed />
  </div>
  {#snippet footer()}
    <Button variant="outline" size="lg" class="flex-1 text-[15px]" onclick={onclose}>Cancel</Button>
    <Button variant="accent" size="lg" class="flex-1" onclick={() => void save()}>Save</Button>
  {/snippet}
</Modal>
