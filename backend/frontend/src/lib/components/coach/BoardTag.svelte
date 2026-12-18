<script lang="ts">
  // A name tag on the coach board: a rounded box with the name, at `box` (BoardMarks' TAG sizes).
  import { TAG, type Box } from '$lib/coach/boardMarks'

  type Tone = 'plain' | 'selected' | 'miss'
  let { box, name, tone = 'plain' }: { box: Box; name: string; tone?: Tone } = $props()

  const STROKE = { plain: 'stroke-line-strong', selected: 'stroke-accent', miss: 'stroke-ice' } as const
  const FILL = { plain: 'fill-text', selected: 'fill-accent', miss: 'fill-ice' } as const
</script>

<g transform="translate({box.x} {box.y})" data-tag={tone}>
  <rect width={box.w} height={box.h} rx={TAG.radius} class="fill-bg {STROKE[tone]}" stroke-width={TAG.stroke} />
  <text
    x={box.w / 2}
    y={box.h / 2}
    text-anchor="middle"
    dominant-baseline="central"
    class={FILL[tone]}
    font-size={TAG.fontSize}
    font-family="Barlow Condensed, sans-serif"
    font-weight="700">{name}</text
  >
</g>
