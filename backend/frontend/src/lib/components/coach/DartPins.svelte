<script lang="ts">
  // A visit's darts over the coach board, in its viewBox: each dart a pin exactly where it landed
  // (hollow when it has no position and sits at its bed's centre; the selected one lime with a
  // pulsing ring) and a name tag at the first free spot beside it, joined by a thin line when the
  // tag had to move away. Pins never move, so a tight group overlaps and its tags tell it apart.
  import { GUIDE, PIN, type Box } from '$lib/coach/boardMarks'
  import { DEFAULT_LAYOUT, layoutTags, type LayoutConfig } from '$lib/coach/pinLayout'
  import BoardTag from './BoardTag.svelte'

  export type Pin = { id: number; name: string; x: number; y: number; hollow: boolean }
  let {
    pins,
    selected = null,
    avoid = [],
    config = DEFAULT_LAYOUT,
  }: {
    pins: Pin[]
    /** The `id` of the selected pin */
    selected?: number | null
    /** Boxes already drawn (miss labels) that no tag may cover */
    avoid?: Box[]
    config?: LayoutConfig
  } = $props()

  const laid = $derived.by(() => {
    const first = pins.findIndex(p => p.id === selected)
    const tags = layoutTags(pins, { avoid, first: first < 0 ? null : first, config })
    return pins.map((p, k) => ({ ...p, ...tags[k] }))
  })
</script>

<g aria-hidden="true" class="stroke-line-strong" stroke-width={GUIDE.stroke}>
  {#each laid as p (p.id)}{#if p.lead}<line x1={p.x} y1={p.y} x2={p.lead.x} y2={p.lead.y} />{/if}{/each}
</g>

{#each laid as p (p.id)}
  {@const sel = p.id === selected}
  {@const r = sel ? PIN.selectedRadius : PIN.radius}
  <circle
    cx={p.x}
    cy={p.y}
    {r}
    data-pin={p.id}
    class="{p.hollow ? 'fill-bg' : sel ? 'fill-accent' : 'fill-text'} {p.hollow ? (sel ? 'stroke-accent' : 'stroke-text') : 'stroke-bg'}"
    stroke-width={PIN.stroke}
  />
  {#if sel}<circle cx={p.x} cy={p.y} r={PIN.selectedRadius} fill="none" class="ping stroke-accent" stroke-width={PIN.stroke} />{/if}
{/each}
{#each laid as p (p.id)}
  <BoardTag box={p.tag} name={p.name} tone={p.id === selected ? 'selected' : 'plain'} />
{/each}

<style>
  .ping {
    transform-box: fill-box;
    transform-origin: center;
    animation: ping 1.6s ease-out infinite;
  }
  @keyframes ping {
    from {
      transform: scale(1);
      opacity: 0.9;
    }
    to {
      transform: scale(2.2);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ping {
      animation: none;
    }
  }
</style>
