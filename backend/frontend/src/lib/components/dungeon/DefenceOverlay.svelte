<script lang="ts">
  // The front enemy's weak, strong and immune segments, drawn on the battle board (board units, r = 1 at
  // the outer double wire). Never takes a tap: pointer-events none. Colour is never the only cue: weak is
  // a green outline with an up arrow, strong a steel-blue outline with a shield, immune a dark hatch with
  // its number dimmed. No motion.
  import type { Defences } from '$shared/dungeon/content/types'
  import { MARK_LINE as LINE, defenceRegions, markOutlines } from '$lib/dungeon/defenceMarks'

  let { defences }: { defences: Defences } = $props()
  const regions = $derived(defenceRegions(defences))
  // Fills, then every halo, then every line: no region's halo covers a neighbour's line, and a shared wire is one line
  const outlines = $derived(markOutlines(regions))
</script>

<g style="pointer-events:none" data-testid="defence-overlay">
  <defs>
    <pattern id="dg-immune-hatch" patternUnits="userSpaceOnUse" width="0.035" height="0.035" patternTransform="rotate(45)">
      <rect width="0.035" height="0.035" fill="#14101a" fill-opacity="0.6" />
      <line x1="0" y1="0" x2="0" y2="0.035" stroke="#c9bfd8" stroke-width="0.008" stroke-opacity="0.55" />
    </pattern>
  </defs>
  {#each regions as r (r.key)}
    <path
      d={r.path}
      fill={r.mark === 'immune' ? 'url(#dg-immune-hatch)' : LINE[r.mark]}
      fill-opacity={r.mark === 'immune' ? undefined : 0.12}
      data-testid="defence-segment"
      data-mark={r.mark}
      data-region={r.key}
    />
  {/each}
  <!-- a dark halo under the bright line keeps it apart from the board's own red and green rings -->
  {#each outlines as o (o.mark)}
    <path d={o.d} fill="none" stroke="#0a0a08" stroke-width="0.03" stroke-linecap="round" data-testid="defence-halo" />
  {/each}
  {#each outlines as o (o.mark)}
    <path
      d={o.d}
      fill="none"
      stroke={LINE[o.mark]}
      stroke-width="0.016"
      stroke-linecap="round"
      data-testid="defence-outline"
      data-mark={o.mark}
    />
  {/each}
  {#each regions as r (r.key)}
    {#if r.dim}
      <circle cx={r.dim.x} cy={r.dim.y} r="0.07" fill="var(--color-bg-deep)" />
      <text
        x={r.dim.x}
        y={r.dim.y}
        text-anchor="middle"
        dy="0.35em"
        fill="#7a7886"
        font-size="0.09"
        font-family="Barlow Condensed, sans-serif"
        font-weight="600">{r.dim.number}</text
      >
    {/if}
    {#if r.glyph && r.mark !== 'immune'}
      <g
        transform="translate({r.glyph.x} {r.glyph.y}) scale({r.glyph.size})"
        fill={LINE[r.mark]}
        stroke="#0a0a08"
        stroke-width="0.25"
        stroke-linejoin="round"
        paint-order="stroke"
      >
        {#if r.mark === 'weak'}
          <path d="M0 -1 L0.95 0.05 H0.4 V0.95 H-0.4 V0.05 H-0.95 Z" />
        {:else}
          <path d="M0 -1 L0.85 -0.65 V0.1 Q0.85 0.7 0 1 Q-0.85 0.7 -0.85 0.1 V-0.65 Z" />
        {/if}
      </g>
    {/if}
  {/each}
</g>
