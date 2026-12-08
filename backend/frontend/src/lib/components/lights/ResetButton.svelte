<script lang="ts">
  // An effect's "Reset the board after this effect": once the light has settled, Board Manager looks at the empty
  // board again under it, so the cameras' new exposure doesn't read as a dart or a takeout. Shows the delay when on;
  // an effect that plays with darts on the board (or during the takeout) says why it can't.
  import { RotateCcw } from '@lucide/svelte'
  import { Popover } from 'bits-ui'
  import PopoverPanel from '$lib/components/lobby/PopoverPanel.svelte'
  import SegmentedControl from '$lib/components/SegmentedControl.svelte'
  import { Switch } from '$lib/components/ui/switch/index.js'
  import { isTrigger, RESET_AFTER_MS, resetBlocked } from '$shared/lights/index.js'
  import { RESET_CHOICES, resetLabel } from '$lib/lights/reset'

  let {
    trigger,
    resetAfterMs,
    name,
    onreset,
  }: {
    trigger: string
    resetAfterMs: number | undefined
    /** The effect's name, for the button's label. */
    name: string
    onreset: (ms: number | null) => void
  } = $props()

  const uid = $props.id()
  const blocked = $derived(isTrigger(trigger) ? resetBlocked(trigger) : "This server doesn't know when this effect plays.")
  const on = $derived(resetAfterMs !== undefined && !blocked)
  const choices = RESET_CHOICES.map(ms => ({ value: ms, label: resetLabel(ms) }))
</script>

<Popover.Root>
  <Popover.Trigger
    type="button"
    aria-label="Reset the board after {name}: {on && resetAfterMs !== undefined ? `on, ${resetLabel(resetAfterMs)}` : 'off'}"
    class="h-8 px-2 shrink-0 flex items-center gap-1 rounded-md border text-caption font-semibold cursor-pointer
           {on ? 'border-accent-line bg-accent-tint text-accent' : 'border-line-3 bg-transparent text-text-dim'}"
  >
    <RotateCcw size={14} />
    {#if on && resetAfterMs !== undefined}{resetLabel(resetAfterMs)}{/if}
  </Popover.Trigger>
  <PopoverPanel label="Reset the board after {name}" role="dialog" align="right" width={280}>
    <div class="flex flex-col gap-3 p-3">
      <div class="flex items-center justify-between gap-3">
        <span id="{uid}-reset" class="text-small font-semibold">Reset the board after this effect</span>
        <Switch
          size="sm"
          checked={on}
          disabled={blocked !== null}
          aria-labelledby="{uid}-reset"
          onCheckedChange={(checked: boolean) => onreset(checked ? (resetAfterMs ?? RESET_AFTER_MS.default) : null)}
        />
      </div>
      {#if blocked}
        <span class="text-caption text-text-muted">{blocked}</span>
      {:else}
        <span class="text-caption text-text-muted">
          Once the light has settled, Board Manager looks at the empty board again, so the new light isn't seen as a dart. Never while darts
          are on the board.
        </span>
        {#if on}
          <SegmentedControl
            label="Wait after the light settles"
            options={choices}
            value={resetAfterMs}
            onchange={(ms: number) => onreset(ms)}
          />
        {/if}
      {/if}
    </div>
  </PopoverPanel>
</Popover.Root>
