<script lang="ts" module>
  import { AlarmClock, ArrowUp, Ban, Flame, Shield, Snowflake, Sparkles } from '@lucide/svelte'
  import { STUN_STREAK } from '$shared/dungeon/clock'
  import type { StatusKind } from '$lib/dungeon/battle'

  // Each chip's icon and colour (Dungeon-Pixel-Battle's enemy plates)
  const LOOK = {
    weak: { icon: ArrowUp, colour: '#5bd37a' },
    immune: { icon: Ban, colour: '#c9bfd8' },
    resist: { icon: Shield, colour: '#9cc4f0' },
    chill: { icon: Snowflake, colour: '#5aa0e8' },
    burn: { icon: Flame, colour: '#ff8a4c' },
    clock: { icon: AlarmClock, colour: '#f2c14e' },
    stun: { icon: Sparkles, colour: '#f5c030' },
  } as const satisfies Record<StatusKind, unknown>
</script>

<script lang="ts">
  // An enemy's defence or status as an icon chip with a short value (a clock's streak as pips); its tooltip says what it means
  import type { Entry } from '$lib/dungeon/glossary'
  import Tip from './Tip.svelte'

  let {
    kind,
    value,
    entry,
    pips,
    small = false,
  }: { kind: StatusKind; value: string; entry: Entry; pips?: number; small?: boolean } = $props()
  const look = $derived(LOOK[kind])
</script>

<Tip
  {entry}
  style="border-color: {look.colour}; color: {look.colour}"
  class="shrink-0 gap-1 rounded-md border bg-dg-bg font-display font-bold leading-none {small
    ? 'h-6 px-1.5 text-sm'
    : 'h-7 px-[7px] text-base'}"
>
  <look.icon class="size-3.5" aria-hidden="true" />{value}
  {#if pips !== undefined}
    <span class="ml-0.5 inline-flex gap-[3px]" role="img" aria-label="{pips} of {STUN_STREAK} hits in a row" data-testid="streak">
      {#each { length: STUN_STREAK } as _, i (i)}
        <span class="size-1.5 rounded-full border border-current {i < pips ? 'bg-current' : ''}" data-filled={i < pips || undefined}></span>
      {/each}
    </span>
  {/if}
</Tip>
