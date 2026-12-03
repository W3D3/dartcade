<script lang="ts" module>
  import { ArrowUp, Ban, Flame, Shield, Snowflake } from '@lucide/svelte'
  import type { StatusKind } from '$lib/dungeon/battle'

  // Each chip's icon and colour (Dungeon-Pixel-Battle's enemy plates)
  const LOOK = {
    weak: { icon: ArrowUp, colour: '#5bd37a' },
    immune: { icon: Ban, colour: '#c9bfd8' },
    resist: { icon: Shield, colour: '#9cc4f0' },
    chill: { icon: Snowflake, colour: '#5aa0e8' },
    burn: { icon: Flame, colour: '#ff8a4c' },
  } as const satisfies Record<StatusKind, unknown>
</script>

<script lang="ts">
  // An enemy's defence or status as an icon chip with a short value; its tooltip says what it means
  import type { Entry } from '$lib/dungeon/glossary'
  import Tip from './Tip.svelte'

  let { kind, value, entry, small = false }: { kind: StatusKind; value: string; entry: Entry; small?: boolean } = $props()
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
</Tip>
