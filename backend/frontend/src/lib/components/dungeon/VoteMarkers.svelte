<script lang="ts">
  // Where each hero's vote dart landed (the map's vote board overlay, in board units, y down): their class
  // sprite in a circle ringed in the class colour, so peers see who threw where. Taps pass through.
  import type { DungeonGame } from '$lib/api/game-ws'
  import { ALL_SPRITES } from '$lib/dungeon/sprites'
  import { CLASS_COLOR, distanceLabel, spriteRects, voteMarkers } from '$lib/dungeon/view'
  import { CLASSES } from '$shared/dungeon/content/classes'

  let { game, names }: { game: DungeonGame; names: string[] } = $props()
  const R = 0.095
  const markers = $derived(voteMarkers(game))
</script>

<g data-testid="vote-markers" style="pointer-events:none">
  {#each markers as m (m.seat)}
    {@const sprite = ALL_SPRITES[m.classId]}
    {@const h = R * 1.3}
    {@const w = (h * sprite.w) / sprite.h}
    <g
      data-testid="vote-marker"
      data-seat={m.seat}
      role="img"
      aria-label="{names[m.seat]}, {CLASSES[m.classId].name}: {distanceLabel(m.dist)}"
    >
      <title>{names[m.seat]} · {distanceLabel(m.dist)}</title>
      <circle cx={m.x} cy={-m.y} r={R} fill="#0e0a14" stroke={CLASS_COLOR[m.classId]} stroke-width="0.022" />
      <svg x={m.x - w / 2} y={-m.y - h / 2} width={w} height={h} viewBox="0 0 {sprite.w} {sprite.h}" shape-rendering="crispEdges">
        {#each spriteRects(sprite) as r (`${r.x},${r.y}`)}<rect x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} />{/each}
      </svg>
    </g>
  {/each}
</g>
