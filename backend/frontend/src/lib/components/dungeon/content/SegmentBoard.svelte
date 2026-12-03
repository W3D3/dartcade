<!--
  The board as a run starts it: click a segment to pick its number, then the item that sits there
  (or none). Each number holds one item; the bull is 25.
-->
<script lang="ts">
  import DartBoard from '$lib/components/DartBoard.svelte'
  import type { Segment } from '$lib/api/game-ws'
  import type { SegmentsEditor } from '$lib/dungeon/content/segments.svelte'
  import { CARD, FIELD, H2 } from '$lib/dungeon/playground/ui'
  import { SEGS, segAngle } from '$shared/board.js'
  import { describeItem } from '$shared/dungeon/content/segmentItems.js'

  let { ed, selected = $bindable(20) }: { ed: SegmentsEditor; selected?: number } = $props()

  const placed = $derived(ed.boardItem(selected))
  const label = (n: number) => (n === 25 ? 'the bull' : String(n))
  const pos = (n: number, r = 0.8) => {
    const a = segAngle(SEGS.indexOf(n))
    return n === 25 ? { x: 0, y: 0 } : { x: Math.cos(a) * r, y: -Math.sin(a) * r }
  }
  const pick = ({ segment }: { segment: Segment }) => {
    if (segment.multiplier === 0) return
    selected = segment.number === 50 ? 25 : segment.number
  }
</script>

{#snippet marks(z: number)}
  {@const s = 1 / Math.sqrt(z)}
  {@const at = pos(selected, 0.92)}
  <circle
    cx={at.x}
    cy={at.y}
    r={0.07 * s}
    fill="none"
    stroke="var(--color-accent)"
    stroke-width={0.015 * s}
    data-testid="selected-number"
  />
  {#each ed.draft.board as p (p.number)}
    {@const c = pos(p.number)}
    <circle cx={c.x} cy={c.y} r={0.05 * s} fill="var(--color-accent)" stroke="var(--color-bg)" stroke-width={0.008 * s} />
    <text x={c.x} y={c.y + 0.016 * s} text-anchor="middle" font-size={0.055 * s} fill="var(--color-bg)" font-weight="700"
      >{ed.items[p.item].name[0]}</text
    >
  {/each}
{/snippet}

<section class={CARD} aria-label="Board">
  <h2 class={H2}>Board at the start of a run</h2>
  <div class="mx-auto w-full max-w-[420px]"><DartBoard onBoardClick={pick} overlay={marks} /></div>
  <div class="flex flex-col gap-2">
    <label class="flex flex-wrap items-center gap-2 text-sm"
      >Item on {label(selected)}
      <select
        class={FIELD}
        value={placed ?? ''}
        onchange={e => ed.setBoard(selected, e.currentTarget.value || null)}
        data-testid="board-item"
      >
        <option value="">None</option>
        {#each Object.entries(ed.items) as [id, item] (id)}<option value={id}>{item.name}</option>{/each}
      </select>
    </label>
    <p class="text-sm text-text-muted" data-testid="board-effect">
      {placed ? describeItem(ed.items[placed]) : `A dart on ${label(selected)} does its board score, nothing more.`}
    </p>
    {#if ed.draft.board.length > 0}
      <p class="text-xs text-text-muted">
        {ed.draft.board.map(p => `${ed.items[p.item].name} on ${label(p.number)}`).join(', ')}
      </p>
    {/if}
  </div>
</section>
