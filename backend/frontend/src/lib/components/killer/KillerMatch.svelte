<!--
  The Killer match screen (Killer-Party, Killer-Phone). The board marks what the thrower can hit (lime),
  their own ring when it costs a life (red) and the players who are out (grey); under it the open visit's
  lives taken, its darts with what each did, and the dart worth throwing next. Two players: a panel either
  side. Three or more: stacked rows beside the board. Portrait: the rows on top. Phones: everyone else
  in compact rows, the thrower's card, the board, the visit and the controls. Before the game, the draw
  for numbers (Killer-Draw).
-->
<script lang="ts">
  import type { MatchControls } from '$lib/components/match/types'
  import type { Who } from '$lib/face'
  import type { Segment, UserAction } from '$lib/api'
  import type { KillerGame } from '$lib/api/game-ws'
  import ControlBar from '$lib/components/ControlBar.svelte'
  import TurnStatusBar from '$lib/components/TurnStatusBar.svelte'
  import BoardOrKeypad from '$lib/components/match/BoardOrKeypad.svelte'
  import MatchFrame from '$lib/components/match/MatchFrame.svelte'
  import DartSlots from '$lib/components/DartSlots.svelte'
  import KillerBoardMarks from '$lib/components/killer/KillerBoardMarks.svelte'
  import KillerDraw from '$lib/components/killer/KillerDraw.svelte'
  import KillerPlayer from '$lib/components/killer/KillerPlayer.svelte'
  import { killerSlots } from '$lib/dartSlots'
  import { plural } from '$lib/fmt'
  import { boardMarks, effectText, justLost, suggestion, visitTaken } from '$lib/killer/view'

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
    host = false,
    send = () => {},
  }: {
    game: KillerGame
    /** Per seat: its name, bot and picture. */
    who: Who[]
    /** The open visit's darts, drawn where they landed. */
    darts: { segment: Segment; score: number; coords?: { x: number; y: number } }[]
    /** The host deals the rest and starts the game after the draw. */
    host?: boolean
    send?: (action: UserAction) => void
  } & MatchControls = $props()

  const cp = $derived(game.currentPlayer)
  const playing = $derived(game.phase === 'game')
  const names = $derived(who.map(w => w.name))
  const slots = $derived(
    killerSlots({
      darts,
      effects: game.darts.map(d => ({ text: effectText(d.effect, names), hit: d.effect.kind !== 'none' })),
      locked: game.visitLocked,
      suggest: suggestion(game, names),
    }),
  )
  const taken = $derived(visitTaken(game.darts, cp))
  const me = $derived(game.seats[cp])
  let openDart = $state<number | null>(null)
  const seatProps = (i: number) => ({
    game,
    seat: i,
    who: who[i],
    names,
    active: i === cp && playing,
    upNext: i === game.nextPlayer && i !== cp,
    justLost: justLost(game, game.darts, i),
  })
</script>

{#snippet marks()}<KillerBoardMarks marks={boardMarks(game)} ring={game.config.ring} />{/snippet}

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
    board={{ overlay: marks }}
    bind:openDart
    class="min-h-[160px] min-w-0"
    keypadClass="min-w-0"
  />
{/snippet}

{#snippet legend()}
  {#if playing && !keypad}
    <div class="flex flex-wrap justify-center gap-x-4 gap-y-1 text-caption text-text-muted" aria-hidden="true">
      <span class="flex items-center gap-[6px]"><span class="size-[10px] rounded-full bg-accent"></span>{names[cp]} can hit</span>
      {#if me.killer && game.config.ownHit === 'lose'}
        <span class="flex items-center gap-[6px]"><span class="size-[10px] rounded-full bg-live"></span>Own number · −1</span>
      {/if}
      {#if game.seats.some(s => s.out)}
        <span class="flex items-center gap-[6px]"><span class="size-[10px] rounded-full bg-ink-3"></span>Out</span>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet visit()}
  <div
    role="status"
    aria-label="This visit: {plural(taken, 'life', 'lives')} taken"
    class="relative flex items-center justify-center rounded-card px-[18px] py-2 {taken > 0
      ? 'border-[1.5px] border-live bg-live-soft'
      : 'border border-line-2 bg-surface-1'}"
  >
    <span class="absolute left-5 top-1/2 -translate-y-1/2 text-small label-caps {taken > 0 ? 'text-live-text' : 'text-text-muted'}"
      >This visit</span
    >
    <span class="font-display text-6xl font-bold leading-[0.85] {taken > 0 ? 'text-live' : 'text-text-faint'}">{taken}</span>
    <span class="absolute right-5 top-1/2 -translate-y-1/2 text-small label-caps {taken > 0 ? 'text-live-text' : 'text-text-muted'}"
      >{taken === 1 ? 'life' : 'lives'} taken</span
    >
  </div>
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

{#snippet center()}
  {@render board()}
  {@render legend()}
  {@render visit()}
  <DartSlots {slots} {onCorrect} bind:openDart />
  {@render controls(false)}
{/snippet}

{#snippet phoneLayout()}
  <div class="flex max-h-[34%] shrink-0 flex-col gap-2 overflow-y-auto">
    {#each game.seats as _, i (i)}
      {#if i !== cp || !playing}<KillerPlayer {...seatProps(i)} variant="phone" />{/if}
    {/each}
  </div>
  {#if playing}<KillerPlayer {...seatProps(cp)} variant="phone" />{/if}
  {@render board()}
  {@render visit()}
  <div class="shrink-0"><DartSlots {slots} {onCorrect} bind:openDart showPopover={!keypad} /></div>
  {@render controls(true)}
{/snippet}

{#snippet portraitLayout()}
  <div class="flex max-h-[45%] shrink-0 flex-col gap-3 overflow-y-auto">
    {#each game.seats as _, i (i)}<KillerPlayer {...seatProps(i)} variant="row" />{/each}
  </div>
  {@render visit()}
  <DartSlots {slots} {onCorrect} bind:openDart />
  {@render controls(false)}
  {@render board()}
{/snippet}

{#snippet duelLayout()}
  <KillerPlayer {...seatProps(0)} variant="panel" />
  <div class="flex min-h-0 min-w-0 flex-[0_1_706px] flex-col gap-3">{@render center()}</div>
  <KillerPlayer {...seatProps(1)} variant="panel" />
{/snippet}

{#snippet partyLayout()}
  <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto">
    {#each game.seats as _, i (i)}<KillerPlayer {...seatProps(i)} variant="row" />{/each}
  </div>
  <aside aria-label="Board" class="flex min-h-0 w-[400px] shrink-0 flex-col gap-3 xl:w-[480px]">{@render center()}</aside>
{/snippet}

{#if game.phase === 'draw'}
  <KillerDraw
    {game}
    {who}
    {darts}
    {layout}
    {canThrow}
    {locked}
    {canUndo}
    {next}
    {onUndo}
    {onNext}
    {onBoardClick}
    {onCorrect}
    {onDartMove}
    {keypad}
    {onDart}
    {viewOnly}
    {turn}
    {host}
    {send}
  />
{:else}
  <MatchFrame {layout} phone={phoneLayout} portrait={portraitLayout} duel={duelLayout} party={partyLayout} />
{/if}
