<script lang="ts">
  // The map phase (Dungeon-Pixel-Map, -Map-Phone): the map, the party and its artifacts, and the vote:
  // each hero throws one dart at the left or the right half of the board. Without a board, a tap on a
  // side enters a dart on that half.
  import { ChevronLeft, ChevronRight } from '@lucide/svelte'
  import type { DungeonGame } from '$lib/api/game-ws'
  import type { MatchControls } from '$lib/components/match/types'
  import { eventOutcomeLines, fightRewardLines, fresh } from '$lib/dungeon/battle'
  import { ROOM_TONE, ROOMS, SIDE_DART, voteOf, type VoteSide } from '$lib/dungeon/view'
  import { isClassId } from '$shared/dungeon/content/classes'
  import ArtifactsPanel from './ArtifactsPanel.svelte'
  import DungeonMap from './DungeonMap.svelte'
  import PartyPanel from './PartyPanel.svelte'
  import { ROOM_TERM, termEntry } from '$lib/dungeon/glossary'
  import PixelSprite from './PixelSprite.svelte'
  import ControlBar from '$lib/components/ControlBar.svelte'
  import TurnStatusBar from '$lib/components/TurnStatusBar.svelte'
  import BoardOrKeypad from '$lib/components/match/BoardOrKeypad.svelte'
  import TurnOrder from './TurnOrder.svelte'
  import VoteMarkers from './VoteMarkers.svelte'
  import Tip from './Tip.svelte'

  let { game, names, ...controls }: Omit<MatchControls, 'layout'> & { game: DungeonGame; names: string[] } = $props()

  const LEGEND = ['fight', 'elite', 'shop', 'treasure', 'rest', 'event', 'boss'] as const
  const vote = $derived(voteOf(game))
  const canVote = $derived(!controls.viewOnly && controls.canThrow && !controls.locked)
  const thrower = $derived(names[game.currentPlayer])
  // What the room just left gave: a fight's gold, an event's outcome
  const reward = $derived(fresh(game.lastReward, game))
  const event = $derived(fresh(game.lastEvent, game))
  const cleared = $derived(game.floor === 0 ? 'Act 1 · The way in' : `Act 1 · Floor ${game.floor} cleared`)
  const voteFor = (side: VoteSide['side']) =>
    controls.onDart?.({ name: `S${SIDE_DART[side]}`, number: SIDE_DART[side], bed: 'SingleOuter', multiplier: 1 })
</script>

{#snippet sideCard(s: VoteSide, compact: boolean)}
  {@const Icon = ROOMS[s.room.type].icon}
  <button
    type="button"
    disabled={!canVote}
    data-side={s.side}
    class="flex min-w-0 flex-1 flex-col gap-2 rounded-xl border-2 p-3 text-left {s.leading
      ? 'border-dg-gold bg-dg-gold/10'
      : 'border-dg-line bg-dg-panel'} {s.side === 'right' ? 'items-end text-right' : ''}"
    onclick={() => voteFor(s.side)}
  >
    <span class="flex items-center gap-1 font-display text-sm font-bold uppercase text-dg-gold">
      {#if s.side === 'left'}<ChevronLeft class="size-4" />Left{compact ? '' : ' half'}{:else}Right{compact ? '' : ' half'}<ChevronRight
          class="size-4"
        />{/if}
    </span>
    <span class="flex items-center gap-2 font-display text-2xl font-bold uppercase"><Icon class="size-6" />{ROOMS[s.room.type].label}</span>
    {#if !compact}<span class="text-sm text-dg-muted">{ROOMS[s.room.type].description}</span>{/if}
    <span class="mt-auto flex flex-col gap-1">
      {#if !compact && s.voters.length > 0}
        <span class="font-display text-xs font-bold uppercase text-dg-muted"
          >{s.leading ? 'Leading · ' : ''}{s.voters.length} {s.voters.length === 1 ? 'vote' : 'votes'}</span
        >
      {/if}
      <span class="flex flex-wrap gap-1">
        {#each s.voters as seat (seat)}
          {@const h = game.heroes[seat]}
          <span class="flex items-center gap-1 text-sm" title={names[seat]}>
            {#if h.classId && isClassId(h.classId)}<PixelSprite id={h.classId} scale={1.5} />{/if}{compact ? '' : names[seat]}
          </span>
        {/each}
      </span>
    </span>
  </button>
{/snippet}

{#snippet axis()}
  <line x1="0" y1="-1.15" x2="0" y2="1.15" stroke="var(--color-dg-gold)" stroke-width="0.012" stroke-dasharray="0.04 0.03" />
  <VoteMarkers {game} {names} />
{/snippet}

<main
  class="flex min-h-0 grow flex-col gap-3 overflow-y-auto bg-dg-bg p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-dg-text md:p-5 portrait:gap-2 portrait:overflow-hidden portrait:p-2 lg:landscape:flex-row lg:landscape:overflow-hidden"
  data-testid="dungeon-map"
>
  <div class="flex flex-col gap-2 md:hidden portrait:flex">
    <PartyPanel {game} {names} compact />
    <ArtifactsPanel {game} {names} compact />
  </div>
  <section
    class="flex min-h-[420px] min-w-0 flex-col max-lg:flex-none portrait:min-h-0 portrait:flex-1 lg:min-h-0 lg:flex-1 gap-2 rounded-xl border border-dg-line bg-dg-panel p-3 md:p-4 portrait:gap-1 portrait:p-2"
  >
    <span class="font-display text-sm font-bold uppercase text-dg-muted">{cleared}</span>
    <h2 class="font-display text-2xl font-bold uppercase text-dg-gold md:text-3xl portrait:text-xl">Choose your path</h2>
    {#if reward}
      <p class="text-dg-gold" data-testid="reward">+{reward.gold} gold from the fight</p>
      {#each fightRewardLines(reward, game.itemNames) as line (line)}<p class="text-dg-gold" data-testid="reward-extra">{line}</p>{/each}
    {/if}
    {#if event}
      <ul class="text-sm" data-testid="event-outcome">
        {#each eventOutcomeLines(event, names, game.itemNames) as line, i (i)}<li>{line}</li>{/each}
      </ul>
    {/if}
    <div
      class="min-h-[560px] flex-1 rounded-lg border border-dg-line bg-dg-bg p-4 pl-6 md:min-h-0 portrait:min-h-0 portrait:p-2 portrait:pl-5"
    >
      <DungeonMap {game} />
    </div>
    <ul class="flex flex-wrap gap-x-4 gap-y-1 p-0 text-sm text-dg-muted portrait:[@media(max-height:899px)]:hidden" aria-label="Room types">
      {#each LEGEND as type (type)}
        {@const Icon = ROOMS[type].icon}
        <li>
          <Tip entry={termEntry(ROOM_TERM[type])} class="gap-1.5"
            ><Icon class="size-3.5" style="color: {ROOM_TONE[type]}" />{ROOMS[type].label}</Tip
          >
        </li>
      {/each}
    </ul>
  </section>

  <!-- From lg up the vote fills the column and its board takes the height left (up to its column's width);
       on a short screen the party and its artifacts give way, scrolling inside their panels -->
  <div class="flex shrink-0 flex-col gap-3 portrait:gap-2 lg:landscape:min-h-0 lg:landscape:w-[640px]">
    <div
      class="hidden gap-3 md:grid md:grid-cols-2 portrait:hidden lg:landscape:max-h-[25%] lg:landscape:min-h-0 lg:landscape:overflow-y-auto portrait:max-h-[20dvh] portrait:overflow-y-auto"
    >
      <PartyPanel {game} {names} />
      <ArtifactsPanel {game} {names} />
    </div>
    <section
      class="flex shrink-0 flex-col gap-3 rounded-xl border border-dg-line bg-dg-panel p-3 portrait:gap-1.5 portrait:p-2 lg:landscape:min-h-0 lg:landscape:flex-1"
      aria-label="Vote"
    >
      <div class="flex items-baseline justify-between gap-2">
        <h3 class="font-display text-lg font-bold uppercase text-dg-gold"><Tip entry={termEntry('vote')}>Vote · where next?</Tip></h3>
        <span class="text-sm text-dg-muted">{vote.voted} of {vote.voters} threw · <span class="text-dg-text">{thrower} throws</span></span>
      </div>
      <div class="flex gap-3 md:hidden">
        {#each vote.sides as s (s.side)}{@render sideCard(s, true)}{/each}
      </div>
      {#if !controls.viewOnly && controls.next.enabled}
        <!-- Phones have no board here (Dungeon-Pixel-Map-Phone): a tap on a side is the dart, then the next one throws -->
        <button
          type="button"
          class="rounded-xl py-2 font-display text-lg font-bold uppercase md:hidden {controls.next.prominent
            ? 'bg-dg-gold text-dg-bg'
            : 'border border-dg-line'}"
          onclick={controls.onNext}>{controls.next.label}</button
        >
      {/if}
      <div class="hidden items-stretch gap-3 md:flex lg:landscape:min-h-0 lg:landscape:flex-1">
        {#each vote.sides.filter(s => s.side === 'left') as s (s.side)}{@render sideCard(s, false)}{/each}
        <!-- One dart per hero: it shows as the hero's class icon on the board (no dart slots), then Undo and Next to hand over -->
        <div class="flex w-72 shrink-0 flex-col gap-2.5 lg:landscape:min-h-0">
          <BoardOrKeypad
            {...controls}
            keypad={false}
            onDart={controls.onDart ?? (() => {})}
            darts={[]}
            board={{ overlay: axis }}
            class="aspect-square lg:min-h-0"
          />
          {#if !controls.viewOnly}
            {#if controls.turn}
              <TurnStatusBar status={controls.turn} />
            {:else}
              <ControlBar
                canUndo={controls.canUndo}
                compact
                label={controls.next.label}
                prominent={controls.next.prominent}
                enabled={controls.next.enabled}
                onUndo={controls.onUndo}
                onNext={controls.onNext}
              />
            {/if}
          {/if}
        </div>
        {#each vote.sides.filter(s => s.side === 'right') as s (s.side)}{@render sideCard(s, false)}{/each}
      </div>
      <TurnOrder {game} {names} hint={false} />
      <p class="text-sm text-dg-muted portrait:[@media(max-height:899px)]:sr-only">
        Throw one dart at the left or the right half of the board. Most darts win; a tie is decided at random. Closest to the bull throws
        first in the next room.
      </p>
    </section>
  </div>
</main>
