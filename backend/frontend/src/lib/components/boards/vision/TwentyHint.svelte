<script lang="ts">
  // A small board with the single 20 lit: the bed to click on each camera's picture, between the treble and double ring.
  let { class: className = '' }: { class?: string } = $props()

  // Board radii as fractions of the double wire (170 mm): treble out, double in
  const R = 46
  const wedge = (r0: number, r1: number) => {
    const a = Math.PI / 20
    const p = (r: number, s: number) => `${(Math.sin(s * a) * r * R).toFixed(2)} ${(-Math.cos(s * a) * r * R).toFixed(2)}`
    return `M${p(r0, -1)} L${p(r1, -1)} A${r1 * R} ${r1 * R} 0 0 1 ${p(r1, 1)} L${p(r0, 1)} A${r0 * R} ${r0 * R} 0 0 0 ${p(r0, -1)}Z`
  }
  const spokes = Array.from({ length: 20 }, (_, i) => ((i + 0.5) / 20) * 2 * Math.PI)
</script>

<svg viewBox="-56 -66 112 122" aria-hidden="true" class={className}>
  <circle r={R * 1.18} class="fill-bg-deep stroke-line" />
  {#each [0.094, 0.582, 0.629, 0.953, 1] as r (r)}
    <circle r={r * R} fill="none" stroke-width="1" class="stroke-text-dim" />
  {/each}
  {#each spokes as a (a)}
    <line
      x1={Math.sin(a) * 0.094 * R}
      y1={-Math.cos(a) * 0.094 * R}
      x2={Math.sin(a) * R}
      y2={-Math.cos(a) * R}
      stroke-width="1"
      class="stroke-text-dim"
    />
  {/each}
  <path d={wedge(0.629, 0.953)} class="fill-accent" />
  <text y="-56" text-anchor="middle" font-size="13" class="fill-text font-bold">20</text>
</svg>
