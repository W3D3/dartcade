<!--
  Killer's marks on the dartboard (drawn in its overlay, board units): each marked number's ring is
  tinted and its number gets a badge, lime for what the thrower can hit, red for their own ring when
  it costs a life, grey for players who are out, white for numbers taken in the draw.
-->
<script lang="ts">
  import { HALF, R, SEGS, sectorPath, segAngle } from '$shared/board'
  import type { KillerRing } from '$shared/killer'
  import type { RingMark } from '$lib/killer/view'

  let { marks, ring }: { marks: RingMark[]; ring: KillerRing } = $props()

  const RADII: Record<KillerRing, [number, number]> = { double: [R.so, R.db], treble: [R.si, R.tr], segment: [R.bull25, R.db] }
  const FILL = { target: 'var(--color-accent)', own: 'var(--color-live)', out: 'var(--color-ink-3)', taken: 'var(--color-text)' }
  // On the board's own number labels (DartBoard draws them at 1.06), inside its 1.12 clip
  const BADGE_R = 1.06
  const at = (n: number) => segAngle(SEGS.indexOf(n))
</script>

{#each marks as m (m.number)}
  {@const a = at(m.number)}
  {#if m.tone !== 'taken'}
    <path
      data-killer={m.tone}
      d={sectorPath(RADII[ring][0], RADII[ring][1], a + HALF, a - HALF)}
      fill={FILL[m.tone]}
      fill-opacity={m.tone === 'out' ? 0.5 : 0.75}
    />
  {/if}
  <circle cx={BADGE_R * Math.cos(a)} cy={-BADGE_R * Math.sin(a)} r="0.06" fill={FILL[m.tone]} />
  <text
    x={BADGE_R * Math.cos(a)}
    y={-BADGE_R * Math.sin(a)}
    fill={m.tone === 'out' ? 'var(--color-text-dim)' : 'var(--color-bg)'}
    font-size="0.085"
    font-weight="700"
    text-anchor="middle"
    dominant-baseline="central"
    class="font-display">{m.number}</text
  >
{/each}
