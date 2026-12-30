<!--
  The Dart Soccer match screen (Soccer-Duel, Soccer-BallWon, Soccer-Defend, Soccer-Phone). Beside the
  board the two sides as stacked rows, the thrower's on top, and the match so far under them. The board
  lights what counts for the thrower: the bull while their side needs the ball, every double and the
  bullseye once it has it; under it the open turn, its darts and the controls. Portrait: the rows on
  top. Phones: the scoreboard, the board, the turn, the slots and the controls.
-->
<script lang="ts">
  import type { MatchControls } from '$lib/components/match/types'
  import type { Who } from '$lib/face'
  import type { Segment } from '$lib/api'
  import type { SoccerGame } from '$lib/api/game-ws'
  import ControlBar from '$lib/components/ControlBar.svelte'
  import TurnStatusBar from '$lib/components/TurnStatusBar.svelte'
  import BoardOrKeypad from '$lib/components/match/BoardOrKeypad.svelte'
  import MatchFrame from '$lib/components/match/MatchFrame.svelte'
  import DartSlots from '$lib/components/DartSlots.svelte'
  import SoccerSide from '$lib/components/soccer/SoccerSide.svelte'
  import SoccerStrip from '$lib/components/soccer/SoccerStrip.svelte'
  import SoccerTurnBar from '$lib/components/soccer/SoccerTurnBar.svelte'
  import SoccerScoreboard from '$lib/components/soccer/SoccerScoreboard.svelte'
  import SoccerGoalRing from '$lib/components/soccer/SoccerGoalRing.svelte'
  import { soccerSlots } from '$lib/dartSlots'
  import { sideSeats } from '$lib/soccer/view'
  import { DOUBLES, heldBall } from '$shared/soccer'

  let {
    game,
    who,
    darts,
    layout,
    canThrow,
    locked,
    canUndo,
    next,
    onUndo,
    onNext,
    onBoardClick,
    onCorrect,
    onDartMove,
    keypad = false,
    onDart = () => {},
    viewOnly = false,
    turn = null,
  }: {
    game: SoccerGame
    /** Per seat: its name, bot and picture. */
    who: Who[]
    /** The open visit's darts, drawn where they landed. */
    darts: { segment: Segment; score: number; coords?: { x: number; y: number } }[]
  } & MatchControls = $props()

  const cp = $derived(game.currentPlayer)
  const playing = $derived(game.phase === 'game')
  const thrower = $derived(game.teamOf[cp])
  // game.ball already counts this turn's darts
  const ballNow = $derived(game.ball === thrower)
  const seats = $derived(sideSeats(game.teamOf))
  // A side is its team in a team game (named, no picture), else its one player
  const sideWho = (side: number): Who => {
    const team = game.teams?.[side]
    if (team) return { name: team.name, face: null }
    return who[seats[side][0]]
  }
  const sides = $derived<[Who, Who]>([sideWho(0), sideWho(1)])
  // The thrower's side first, as the artboards stack them
  const order = $derived(thrower === 1 ? [1, 0] : [0, 1])
  const nextSide = $derived(game.nextPlayer === null ? null : game.teamOf[game.nextPlayer])
  const slots = $derived(
    soccerSlots({
      darts,
      outcomes: game.darts.map(d => d.outcome),
      withBall: heldBall(
        game.darts.map(d => d.outcome),
        ballNow,
      ),
      hasBall: ballNow,
      unique: game.cfg.unique,
      locked: !playing,
    }),
  )
  // The doubles the thrower's side may still score: all of them unless doubles must be unique
  const open = $derived(game.cfg.unique ? DOUBLES.filter(d => !game.scored[thrower].includes(d)) : DOUBLES)
  let openDart = $state<number | null>(null)
  const sideProps = (side: number) => ({
    game,
    side,
    who: sides[side],
    active: side === thrower && playing,
    upNext: side === nextSide && side !== thrower,
  })
</script>

{#snippet board()}
  <BoardOrKeypad
    {keypad}
    {darts}
    {canThrow}
    {locked}
    {canUndo}
    {next}
    {onUndo}
    {onNext}
    {onBoardClick}
    {onDart}
    {onCorrect}
    {onDartMove}
    board={{ target: playing && !ballNow ? 25 : null, dim: playing, underlay: playing && ballNow ? goalRing : undefined }}
    bind:openDart
    class="min-h-[160px] min-w-0"
    keypadClass="min-w-0"
  />
{/snippet}

{#snippet goalRing()}<SoccerGoalRing {open} />{/snippet}

{#snippet caption()}
  {#if playing && !keypad}
    <span class="shrink-0 self-center flex items-center gap-[6px] text-caption text-text-muted">
      <span class="w-3 h-[5px] rounded-bar bg-accent"></span>{ballNow
        ? game.cfg.unique
          ? 'A double or bullseye not scored yet = goal'
          : 'Any double or bullseye = goal'
        : 'Bull or bullseye wins the ball'}
    </span>
  {/if}
{/snippet}

{#snippet controls(compact: boolean)}
  {#if !keypad && !viewOnly}
    {#if turn}
      <TurnStatusBar status={turn} {compact} />
    {:else}
      <ControlBar {compact} {canUndo} label={next.label} prominent={next.prominent} enabled={next.enabled} {onUndo} {onNext} />
    {/if}
  {/if}
{/snippet}

{#snippet aside()}
  {@render board()}
  {@render caption()}
  <SoccerTurnBar {game} />
  <DartSlots {slots} {onCorrect} bind:openDart />
  {@render controls(false)}
{/snippet}

{#snippet rows()}
  <div class="flex-1 min-h-0 grid grid-rows-[1.25fr_1fr] gap-[14px]">
    {#each order as side (side)}<SoccerSide {...sideProps(side)} />{/each}
  </div>
  <SoccerStrip turns={game.turns} names={[sides[0].name, sides[1].name]} />
{/snippet}

{#snippet phoneLayout()}
  <SoccerScoreboard {game} who={sides} />
  <div class="mt-auto"></div>
  {@render board()}
  {@render caption()}
  <SoccerTurnBar {game} compact />
  <div class="shrink-0"><DartSlots {slots} {onCorrect} bind:openDart showPopover={!keypad} /></div>
  {@render controls(true)}
{/snippet}

{#snippet portraitLayout()}
  <div class="shrink-0 max-h-[45%] min-h-0 flex flex-col gap-3">{@render rows()}</div>
  <SoccerTurnBar {game} />
  <DartSlots {slots} {onCorrect} bind:openDart />
  {@render controls(false)}
  {@render board()}
{/snippet}

{#snippet sideBySide()}
  <div class="flex-1 min-w-0 min-h-0 flex flex-col gap-[14px]">{@render rows()}</div>
  <aside aria-label="Board and turn" class="w-[400px] xl:w-[560px] shrink-0 min-h-0 flex flex-col gap-3">{@render aside()}</aside>
{/snippet}

<MatchFrame {layout} phone={phoneLayout} portrait={portraitLayout} duel={sideBySide} party={sideBySide} />
