<!--
  Killer before the game (Killer-Draw): how it works and this game's rules, a card per player with the
  number they drew (or a "?" for the thrower), and the board with the numbers taken so far and what the
  last dart hit. The host deals the rest at random or starts once everyone has a number.
-->
<script lang="ts">
  import type { MatchControls } from '$lib/components/match/types'
  import type { Who } from '$lib/face'
  import type { Segment, UserAction } from '$lib/api'
  import type { KillerGame } from '$lib/api/game-ws'
  import { Shuffle } from '@lucide/svelte'
  import Avatar from '$lib/components/Avatar.svelte'
  import PlayerPill from '$lib/components/PlayerPill.svelte'
  import ControlBar from '$lib/components/ControlBar.svelte'
  import TurnStatusBar from '$lib/components/TurnStatusBar.svelte'
  import BoardOrKeypad from '$lib/components/match/BoardOrKeypad.svelte'
  import MatchFrame from '$lib/components/match/MatchFrame.svelte'
  import KillerBoardMarks from '$lib/components/killer/KillerBoardMarks.svelte'
  import { boardMarks, drawnLine, drawResult, howItWorks, rulesTable, toDraw } from '$lib/killer/view'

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
    who: Who[]
    darts: { segment: Segment; score: number; coords?: { x: number; y: number } }[]
    host?: boolean
    send?: (action: UserAction) => void
  } & MatchControls = $props()

  const cp = $derived(game.currentPlayer)
  const left = $derived(toDraw(game))
  const result = $derived(drawResult(game))
  const throwing = $derived(game.seats[cp].number === null)
  const upNext = $derived(game.seats.findIndex((s, i) => i !== cp && s.number === null))
  let openDart = $state<number | null>(null)
</script>

{#snippet marks()}<KillerBoardMarks marks={boardMarks(game)} ring={game.config.ring} />{/snippet}

{#snippet rules()}
  <section class="flex flex-col gap-3 rounded-popover border border-line-2 bg-surface-1 px-[22px] py-5">
    <span class="text-small label-caps text-text-muted">How it works</span>
    {#each howItWorks(game.config) as step, i (i)}
      <div class="flex items-start gap-3">
        <span
          class="flex size-[26px] flex-none items-center justify-center rounded-lg bg-surface-chip font-display text-body-lg font-bold text-accent"
          >{i + 1}</span
        >
        <span class="text-label leading-[1.45] text-ink-2"><b class="text-text">{step.title}</b> {step.text}</span>
      </div>
    {/each}
  </section>
  <section class="flex flex-col gap-[6px] rounded-popover border border-line-2 bg-surface-1 px-[22px] py-[18px]">
    <span class="text-small label-caps text-text-muted">This game</span>
    {#each rulesTable(game.config) as [k, v] (k)}
      <div class="flex justify-between gap-3 border-t border-surface-chip py-[6px] text-label">
        <span class="text-text-muted">{k}</span><span class="font-semibold">{v}</span>
      </div>
    {/each}
  </section>
{/snippet}

{#snippet cards(compact: boolean)}
  {#each game.seats as s, i (i)}
    {@const current = i === cp && throwing}
    {@const line = current
      ? result?.result === 'taken'
        ? `Hit ${result.number} · taken · throw again`
        : result?.result === 'miss'
          ? 'Missed · throw again'
          : null
      : s.number !== null
        ? drawnLine(game, i)
        : i === upNext
          ? 'Up next'
          : null}
    <section
      aria-label="{who[i].name}, {s.number === null ? (current ? 'throwing for a number' : 'no number yet') : `number ${s.number}`}"
      class="box-border grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-popover px-6 {compact
        ? 'min-h-[64px] py-2'
        : current
          ? 'min-h-[108px]'
          : 'min-h-[84px]'}
        {current
        ? 'border-2 border-accent bg-surface-active'
        : s.number === null
          ? 'border border-dashed border-line'
          : 'border border-line-2 bg-surface-1'}"
    >
      <div class="flex min-w-0 flex-col gap-2">
        <div class="flex min-w-0 items-center gap-[10px]">
          <Avatar name={who[i].name} face={who[i].face} tone={current ? 'accent' : 'default'} size={compact ? 32 : 40} />
          <span class="truncate text-player-name font-semibold {current ? 'text-text' : 'text-ink-2'}">{who[i].name}</span>
        </div>
        {#if current || line}
          <div class="flex flex-wrap items-center gap-2">
            {#if current}<PlayerPill kind="throwing" small />{/if}
            {#if line}<span class="text-label {current ? 'text-live-text' : 'text-text-faint'}">{line}</span>{/if}
          </div>
        {/if}
      </div>
      {#if current}
        <span
          class="box-border flex items-center justify-center rounded-popover border-2 border-dashed border-accent font-display font-bold text-text-faint {compact
            ? 'size-14 text-4xl'
            : 'size-24 text-6xl'}">?</span
        >
      {:else}
        <span
          class="font-display font-bold leading-[0.85] {compact ? 'text-5xl' : 'text-glyph'} {s.number === null
            ? 'text-line'
            : 'text-ink-3'}">{s.number ?? '—'}</span
        >
      {/if}
    </section>
  {/each}
{/snippet}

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

{#snippet actions()}
  {#if result}
    <div
      role="status"
      class="relative flex items-center justify-center rounded-card px-[18px] py-[10px] {result.result === 'got'
        ? 'border-[1.5px] border-accent bg-surface-active'
        : 'border-[1.5px] border-live bg-live-soft'}"
    >
      <span
        class="absolute left-5 top-1/2 -translate-y-1/2 text-label label-caps {result.result === 'got' ? 'text-accent' : 'text-live-text'}"
        >{who[cp].name} hit</span
      >
      <span class="font-display text-7xl font-bold leading-[0.85] {result.result === 'got' ? 'text-accent' : 'text-live'}"
        >{result.number}</span
      >
      <span
        class="absolute right-5 top-1/2 -translate-y-1/2 text-label label-caps {result.result === 'got' ? 'text-accent' : 'text-live-text'}"
        >{result.result === 'got' ? 'yours' : result.result === 'taken' ? 'taken' : 'no number'}</span
      >
    </div>
  {/if}
  <span class="text-center text-label text-text-muted"
    >Any free number counts: single, double or treble. White numbers on the board are taken.</span
  >
  {#if host && !viewOnly}
    <div class="flex gap-[10px]">
      <button
        type="button"
        disabled={left === 0}
        onclick={() => send({ type: 'killer_shuffle' })}
        class="flex h-14 flex-1 items-center justify-center gap-2 rounded-xl border border-line-strong font-semibold text-text disabled:opacity-40"
      >
        <Shuffle size={18} />Shuffle the rest
      </button>
      <button
        type="button"
        disabled={left > 0}
        onclick={() => send({ type: 'killer_start' })}
        class="h-14 flex-[1.3] rounded-xl bg-accent font-display text-player-name font-bold uppercase tracking-wordmark text-accent-fg disabled:bg-line disabled:text-line-strong"
      >
        {left > 0 ? `Start · ${left} to go` : 'Start'}
      </button>
    </div>
  {/if}
  {#if !keypad && !viewOnly}
    {#if turn}
      <TurnStatusBar status={turn} compact />
    {:else}
      <ControlBar compact {canUndo} label={next.label} prominent={next.prominent} enabled={next.enabled} {onUndo} {onNext} />
    {/if}
  {/if}
{/snippet}

{#snippet stacked()}
  <div class="flex max-h-[38%] shrink-0 flex-col gap-2 overflow-y-auto">{@render cards(true)}</div>
  {@render board()}
  {@render actions()}
{/snippet}

{#snippet wide()}
  <div class="flex w-[400px] shrink-0 flex-col gap-3 overflow-y-auto max-xl:hidden">{@render rules()}</div>
  <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto">{@render cards(false)}</div>
  <aside aria-label="Board" class="flex min-h-0 w-[400px] shrink-0 flex-col gap-3 xl:w-[480px]">
    {@render board()}
    <div class="mt-auto flex flex-col gap-[10px]">{@render actions()}</div>
  </aside>
{/snippet}

<MatchFrame {layout} phone={stacked} portrait={stacked} duel={wide} party={wide} />
