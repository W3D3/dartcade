<script lang="ts">
  // The act's map (Dungeon-Pixel-Map): floor 1 at the bottom, the boss on top, round rooms joined by
  // paths that only go up. The path taken is gold, the ways up are dashed gold, rooms passed by fade.
  import type { DungeonGame } from '$lib/api/game-ws'
  import { Check } from '@lucide/svelte'
  import { mapLayout, ROOMS, ROOM_TONE, type MapNode } from '$lib/dungeon/view'
  import { isClassId } from '$shared/dungeon/content/classes'
  import { ROOM_TERM, termEntry } from '$lib/dungeon/glossary'
  import PixelSprite from './PixelSprite.svelte'
  import Tip from './Tip.svelte'

  let { game }: { game: DungeonGame } = $props()
  const layout = $derived(mapLayout(game))
  // Room for the boss's ring on top and the party's sprites under floor 1
  const pad = (v: number) => 7 + v * 86
  const tone = (n: MapNode) =>
    n.state === 'here'
      ? 'border-dg-gold bg-dg-raised text-dg-gold ring-4 ring-dg-gold/30'
      : n.state === 'next'
        ? 'border-dg-gold border-dashed bg-dg-panel text-dg-gold'
        : n.state === 'taken'
          ? 'border-dg-gold/60 bg-dg-panel text-dg-gold/70'
          : n.state === 'missed'
            ? 'border-dg-dashed border-dashed bg-dg-bg text-dg-dim opacity-50'
            : n.type === 'boss'
              ? 'border-dg-hp bg-dg-panel text-dg-hp'
              : 'border-dg-line bg-dg-panel text-dg-muted'
  const edgeTone = ([a, b]: [MapNode, MapNode]) =>
    (a.state === 'taken' || a.state === 'here') && (b.state === 'taken' || b.state === 'here')
      ? { stroke: 'var(--color-dg-gold)', dash: undefined, width: 6 }
      : a.state === 'here' && b.state === 'next'
        ? { stroke: 'var(--color-dg-gold)', dash: '8 8', width: 6 }
        : { stroke: 'var(--color-dg-dashed)', dash: '8 8', width: 4 }
  // A path leaves its room and arrives at the next one upright, as the artboard draws them
  const curve = ([a, b]: [MapNode, MapNode]) => {
    const [x1, y1, x2, y2] = [pad(a.x), pad(a.y), pad(b.x), pad(b.y)]
    const mid = (y1 + y2) / 2
    return `M${x1} ${y1}C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`
  }
</script>

<div class="relative size-full min-h-80 portrait:min-h-0" role="img" aria-label="Map: floor {game.floor} of {game.floors}">
  <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="absolute inset-0 size-full" aria-hidden="true">
    {#each layout.edges as e (`${e[0].floor}-${e[0].lane}-${e[1].lane}`)}
      {@const t = edgeTone(e)}
      <path
        d={curve(e)}
        fill="none"
        stroke={t.stroke}
        stroke-dasharray={t.dash}
        stroke-linecap="round"
        vector-effect="non-scaling-stroke"
        style:stroke-width="{t.width}px"
      />
    {/each}
  </svg>
  {#each Array.from({ length: game.floors }, (_, i) => i + 1) as f (f)}
    <span
      class="absolute left-0 -translate-y-1/2 font-display text-sm text-dg-dim"
      style:top="{pad(1 - (f - 1) / Math.max(1, game.floors - 1))}%">{f}</span
    >
  {/each}
  {#each layout.nodes as n (`${n.floor}-${n.lane}`)}
    {@const Icon = ROOMS[n.type].icon}
    {@const size =
      n.type === 'boss'
        ? 'size-14 md:size-[72px] portrait:size-10 portrait:md:size-12'
        : 'size-9 md:size-12 portrait:size-7 portrait:md:size-9'}
    <div class="absolute flex -translate-1/2 items-center gap-2" style:left="{pad(n.x)}%" style:top="{pad(n.y)}%">
      <Tip entry={{ ...termEntry(ROOM_TERM[n.type]), kicker: `Floor ${n.floor}` }} class="rounded-full">
        <span
          class="relative flex {size} items-center justify-center rounded-full border-2 {tone(n)}"
          data-room={n.type}
          data-state={n.state}
          ><Icon
            class="size-4 md:size-6"
            style="color: {n.state === 'ahead' || n.state === 'next' ? ROOM_TONE[n.type] : undefined}"
          />{#if n.state === 'taken'}<span
              class="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full bg-dg-gold text-dg-bg"
              ><Check class="size-3" strokeWidth={3} /></span
            >{/if}</span
        >
      </Tip>
      {#if n.state === 'here'}
        <span class="absolute right-full mr-1 flex items-end">
          {#each game.heroes.filter(h => h.hp > 0) as h (h.seat)}
            {#if h.classId && isClassId(h.classId)}<PixelSprite id={h.classId} scale={1.5} />{/if}
          {/each}
        </span>
        <span class="absolute left-full ml-1 whitespace-nowrap font-display text-sm font-bold uppercase text-dg-gold">You are here</span>
      {:else if n.state === 'next' || n.type === 'boss'}
        <span
          class="absolute left-full ml-1 whitespace-nowrap font-display text-sm font-bold uppercase {n.type === 'boss'
            ? 'text-dg-hp'
            : 'text-dg-gold'}">{ROOMS[n.type].label}</span
        >
      {/if}
    </div>
  {/each}
</div>
