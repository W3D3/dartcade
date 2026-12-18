<script lang="ts">
  // A visit on the board (Coach-Leg's selected visit, the sandbox): the details' muted board, the
  // better aim's bed in blue with its likely misses labelled, and each dart as a pin with its
  // name. A dart without a position sits hollow at its bed's centre; the selected one is lime
  // with a pulsing ring. A faint line joins each dart that missed to the nearest point of its target's bed.
  // Pins stay where the darts landed, even on top of each other; each name tag takes a free spot (DartPins).
  import type { CoachNote, ReviewDart } from '$shared/coach'
  import { aimBed, aimPoint, edgeLineEnd, missTags } from '$lib/coach/board'
  import { BOARD_VIEW_HALF, clampToView, toBoardPx } from '$lib/details/heatmap'
  import { GUIDE, tagBoxAt, tagWidth } from '$lib/coach/boardMarks'
  import { bedPath } from '$lib/details/boardGeometry'
  import MutedBoard from '$lib/components/details/MutedBoard.svelte'
  import BoardTag from './BoardTag.svelte'
  import DartPins from './DartPins.svelte'

  let {
    darts,
    note = null,
    onpoint,
  }: {
    darts: ReviewDart[]
    /** The note the visit explains (its `explained`): its dart selected, its better aim and that aim's likely misses drawn */
    note?: CoachNote | null
    /** A click's board point, in board units */
    onpoint?: (p: { x: number; y: number }) => void
  } = $props()

  const selected = $derived(note?.dart ?? null)
  const better = $derived(note ? { aimId: note.betterAimId, label: note.better } : null)
  const misses = $derived(note ? missTags(note) : [])

  const pins = $derived(
    darts.flatMap((d, id) => {
      const at = d.coords ?? (d.bedAimId === null ? null : aimPoint(d.bedAimId))
      return at ? [{ id, name: d.name, hollow: !d.coords, ...clampToView(toBoardPx(at)) }] : []
    }),
  )
  const lines = $derived(
    pins.flatMap(p => {
      const to = edgeLineEnd(darts[p.id])
      return to ? [{ id: p.id, x1: p.x, y1: p.y, ...toBoardPx(to) }] : []
    }),
  )
  // Centred on the miss, kept inside the board's box (a tag can carry what the miss leaves: "S8 · 8 = D4")
  const missBoxes = $derived(
    misses.map(m => {
      const p = toBoardPx(m)
      const w = tagWidth(m.label)
      return { name: m.label, box: tagBoxAt(m.label, Math.min(Math.max(p.x - w / 2, -BOARD_VIEW_HALF), BOARD_VIEW_HALF - w), p.y) }
    }),
  )
  const bed = $derived(better ? aimBed(better.aimId) : null)
  const label = $derived(
    `${darts.map(d => d.name).join(', ') || 'No darts'}${better ? `; ${better.label} highlighted as the better target` : ''}`,
  )
</script>

<MutedBoard {label} {onpoint} class="block w-full max-w-[420px] aspect-square mx-auto">
  {#if bed}<path d={bedPath(bed)} fill-rule="evenodd" class="fill-ice stroke-text" stroke-width="2" />{/if}

  {#each missBoxes as m, i (i)}<BoardTag box={m.box} name={m.name} tone="miss" />{/each}

  <g
    aria-hidden="true"
    class="stroke-text"
    stroke-width={GUIDE.stroke}
    stroke-dasharray={GUIDE.dash}
    stroke-linecap="round"
    opacity={GUIDE.opacity}
  >
    {#each lines as l (l.id)}<line x1={l.x1} y1={l.y1} x2={l.x} y2={l.y} />{/each}
  </g>

  <DartPins {pins} {selected} avoid={missBoxes.map(m => m.box)} />
</MutedBoard>
