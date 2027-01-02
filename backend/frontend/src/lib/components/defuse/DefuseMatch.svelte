<!--
  The Bomb Defusal match screen (Defuse-Solo, -Coop, -Cut, -Bust, -Phone). Side by side: the bomb and
  its legend, and beside it the thrower (solo: their best or how the bomb stands; co-op: everyone,
  who's throwing and how many wires each cut), the live wire, the board, this visit and the slots.
  Portrait: the bomb on top. Phones: the line, the bomb, the live wire, the board and the slots.
  The countdown is the server's: this screen counts down to its deadline and, at 0, asks the server
  (`defuse_clock`), which decides.
-->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import type { MatchControls } from '$lib/components/match/types'
  import type { Who } from '$lib/face'
  import type { Segment, UserAction } from '$lib/api'
  import type { DefuseGame } from '$lib/api/game-ws'
  import Avatar from '$lib/components/Avatar.svelte'
  import ControlBar from '$lib/components/ControlBar.svelte'
  import DartSlots from '$lib/components/DartSlots.svelte'
  import TurnStatusBar from '$lib/components/TurnStatusBar.svelte'
  import BoardOrKeypad from '$lib/components/match/BoardOrKeypad.svelte'
  import MatchFrame from '$lib/components/match/MatchFrame.svelte'
  import DefuseBomb from './DefuseBomb.svelte'
  import DefuseLiveWire from './DefuseLiveWire.svelte'
  import { bestStat } from '$lib/p121/best'
  import { defuseSlots } from '$lib/dartSlots'
  import {
    CLOCK_RETRY_MS,
    DIFFICULTY_LABEL,
    TIER_LABEL,
    countdownBeep,
    leavesBefore,
    msLeft,
    nextOffset,
    timeCall,
    visitEnd,
    wireFx,
    WIRE_FX_MS,
    type WireFx,
  } from '$lib/defuse/view'
  import { defuseClockCall, type Call } from '$lib/caller/calls'
  import { fmtClock } from '$lib/missions/view'
  import TierMark from './TierMark.svelte'
  import { tick } from '$lib/now'
  import { createSounds } from '$lib/sounds'
  import type { GameSettings } from '$lib/gameSettings'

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
    send = () => {},
    say = () => {},
    player = false,
    settings,
  }: {
    game: DefuseGame
    who: Who[]
    darts: { segment: Segment; score: number; coords?: { x: number; y: number } }[]
    send?: (action: UserAction) => void
    /** Says the clock's warnings at 30 and 10 s. */
    say?: (call: Call) => void
    /** The viewer plays in this game: their screen tells the server when the countdown reaches 0. */
    player?: boolean
    settings: Pick<GameSettings, 'soundBust' | 'effectsVolume'>
  } & MatchControls = $props()

  // Below this height the side layout's right column (players, live wire, board, slots, controls) doesn't fit
  // at full size, so the live wire card shrinks and the hint goes, leaving the board the room
  let vh = $state(900)
  const short = $derived(vh < 800)
  // A phone this low takes the slots' short form, so they still fit under the entry
  const tight = $derived(vh < 700)
  const cp = $derived(game.currentPlayer)
  const playing = $derived(game.phase === 'game')
  const coop = $derived(game.order.length > 1)
  // The countdown runs on the server's clock: this device's may be off by seconds (a Pi without a clock chip)
  let seen: number | null | undefined
  let offset = $state(0)
  $effect(() => {
    const serverNow = game.serverNow
    offset = nextOffset(
      seen,
      serverNow,
      Date.now(),
      untrack(() => offset),
    )
    seen = serverNow
  })
  const ms = $derived(msLeft(game, $tick + offset))
  // A beep a second in the last 20, on the same corrected clock as the display (never on a finished game)
  const sounds = createSounds(() => settings.effectsVolume)
  let lastBeep: number | null = null
  $effect(() => {
    const s = countdownBeep(ms, lastBeep, playing && game.deadline !== null)
    if (s === null) return
    lastBeep = s
    if (settings.soundBust) sounds.beep(s <= 5)
  })
  // The caller's "thirty seconds" and "ten seconds", on the same clock
  let lastMs: number | null = null
  $effect(() => {
    const s = timeCall(lastMs, ms, playing && game.deadline !== null)
    lastMs = ms
    if (s !== null && !viewOnly) say(defuseClockCall(s))
  })
  // A new dart jiggles the wires, a cut springs its wire apart: the bomb is keyed on each dart so its animations start over
  let fx = $state<WireFx | null>(null)
  let fxSeq = $state(0)
  let fxPrev: DefuseGame | null = null
  let fxTimer: ReturnType<typeof setTimeout> | undefined
  $effect(() => {
    const next = wireFx(fxPrev, game)
    fxPrev = game
    if (!next) return
    untrack(() => fxSeq++)
    fx = next
    clearTimeout(fxTimer)
    fxTimer = setTimeout(() => (fx = null), WIRE_FX_MS)
  })
  onDestroy(() => clearTimeout(fxTimer))
  const bust = $derived(game.visit.at(-1)?.result === 'bust')
  const ended = $derived(visitEnd(game))
  const lastCut = $derived(game.visit.findLast(v => v.result === 'cut') ?? null)
  const slots = $derived(
    defuseSlots({ darts, visit: game.visit, before: leavesBefore(game), live: game.live, route: game.route, locked: game.visitLocked }),
  )
  const cutsBy = $derived(game.order.map(seat => game.wires.filter(w => w.cutBy === seat).length))
  const cutBy = $derived(coop ? game.wires.map(w => (w.cutBy === null ? null : (who[w.cutBy]?.name ?? null))) : [])
  let openDart = $state<number | null>(null)

  // The viewer's fastest defuse of this preset, for a game of one
  const best = $derived(
    game.cfg.difficulty === 'custom' || coop || viewOnly ? null : bestStat('defuse', `${game.cfg.difficulty}TimeLeftMs`),
  )
  $effect(() => {
    void best?.refresh()
  })

  // The countdown reached 0 here: the server reads its own time. This device may run ahead of the
  // server, which then finds time left: ask again until a snapshot says the bomb went off
  const expired = $derived(player && !viewOnly && playing && game.deadline !== null && ms === 0)
  $effect(() => {
    if (!expired) return
    const ask = () => send({ type: 'defuse_clock' })
    ask()
    const id = setInterval(ask, CLOCK_RETRY_MS)
    return () => clearInterval(id)
  })
</script>

{#snippet board(cls = 'min-h-[160px] min-w-0')}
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
    board={{ checkoutTargets: playing ? (game.route ?? []) : [] }}
    bind:openDart
    class={cls}
    keypadClass="min-w-0"
  />
{/snippet}

{#snippet bomb(cls: string)}
  <div class="relative min-h-0 flex justify-center {cls}">
    {#key fxSeq}
      <DefuseBomb {game} {ms} {cutBy} {fx} idle={ended !== null || lastCut !== null} class="w-full" />
    {/key}
    {#if bust && game.cfg.penaltyS > 0}
      <span
        role="status"
        class="defuse-jump absolute left-1/2 top-[3%] -translate-x-1/2 px-3 h-8 inline-flex items-center rounded-full bg-live-soft text-live-text font-bold text-body"
        >−{game.cfg.penaltyS} s</span
      >
    {/if}
  </div>
{/snippet}

{#snippet legend()}
  <div class="flex flex-wrap justify-center gap-x-[18px] gap-y-1 text-small text-text-muted">
    <span class="flex items-center gap-[6px]"><span class="w-[18px] h-[6px] rounded-sm bg-accent"></span>Live wire</span>
    <span class="flex items-center gap-[6px]"><span class="w-[18px] h-[6px] rounded-sm bg-line-strong"></span>Cut</span>
    {#each ['grey', 'blue', 'yellow'] as const as c (c)}
      <span class="flex items-center gap-[6px]"><TierMark colour={c} />{TIER_LABEL[c]}</span>
    {/each}
  </div>
{/snippet}

<!-- Solo: the thrower with their best (or how the bomb stands); co-op: everyone and what they cut -->
{#snippet players()}
  {#if coop}
    <div class="flex gap-2">
      {#each game.order as seat, k (seat)}
        {@const up = seat === cp && playing}
        <div
          class="flex-1 min-w-0 flex items-center gap-[10px] px-3 py-[10px] rounded-xl {up
            ? 'bg-surface-active border-2 border-accent'
            : 'bg-surface-panel border border-line'}"
        >
          <!-- Four seats leave no room for faces beside THROWING -->
          {#if game.order.length < 4}
            <Avatar name={who[seat]?.name ?? ''} face={who[seat]?.face ?? null} tone={up ? 'accent' : 'quiet'} size={30} />
          {/if}
          <span class="flex flex-col min-w-0">
            <span class="text-body font-semibold truncate {up ? 'text-text' : 'text-ink-2'}">{who[seat]?.name}</span>
            {#if up}<span class="text-caption font-bold label-caps text-accent truncate">throwing</span>
            {:else}<span class="text-caption text-text-muted truncate">cut {cutsBy[k]}</span>{/if}
          </span>
        </div>
      {/each}
    </div>
  {:else}
    <div class="flex items-center gap-3 px-[14px] py-[10px] rounded-card bg-surface-panel border border-line">
      <Avatar name={who[0]?.name ?? ''} face={who[0]?.face ?? null} tone="accent" size={34} />
      <span class="flex flex-col min-w-0">
        <span class="text-body-lg font-semibold truncate">{who[0]?.name}</span>
        <span class="text-small text-text-muted">Solo · {DIFFICULTY_LABEL[game.cfg.difficulty]}</span>
      </span>
      <span class="ml-auto flex flex-col items-end">
        {#if bust || game.busts > 0}
          <span class="text-caption label-caps text-text-muted">Busts</span>
          <span class="font-display font-bold text-2xl text-live-text">{game.busts}</span>
        {:else if lastCut || !$best}
          <span class="text-caption label-caps text-text-muted">Wires cut</span>
          <span class="font-display font-bold text-2xl">{game.wires.filter(w => w.cut).length} / {game.wires.length}</span>
        {:else}
          <span class="text-caption label-caps text-text-muted">Best · {DIFFICULTY_LABEL[game.cfg.difficulty]}</span>
          <span class="font-display font-bold text-2xl">{fmtClock($best.value)} left</span>
        {/if}
      </span>
    </div>
  {/if}
{/snippet}

<!-- What this visit did: CUT (and which wire), BUST or NO OUTSHOT, while its darts are in -->
{#snippet banner()}
  {#if ended || lastCut}
    <div
      role="status"
      class="relative flex items-center justify-center px-[18px] py-[10px] rounded-card bg-surface-panel border border-line"
    >
      <span class="absolute left-5 top-1/2 -translate-y-1/2 text-body label-caps text-text-muted">This visit</span>
      <!-- NO OUTSHOT at glyph size would run over "This visit" -->
      <span class="{ended === 'No outshot' ? 'type-page-title' : 'type-glyph'} {ended ? 'text-live-text' : 'text-accent'}"
        >{(ended ?? 'Cut').toUpperCase()}</span
      >
      {#if !ended && lastCut}<span class="absolute right-5 top-1/2 -translate-y-1/2 text-body label-caps text-text-muted"
          >wire {lastCut.wire + 1}</span
        >{/if}
    </div>
  {/if}
{/snippet}

{#snippet controls(compact: boolean, tight: boolean)}
  {#if !keypad && !viewOnly}
    {#if turn}
      <TurnStatusBar status={turn} {compact} />
    {:else}
      <div class="flex items-center gap-[10px]">
        <ControlBar {compact} {canUndo} label={next.label} prominent={next.prominent} enabled={next.enabled} {onUndo} {onNext} />
      </div>
      {#if !compact && !tight}<p class="text-small text-text-dim">Corrections never give time back</p>{/if}
    {/if}
  {/if}
{/snippet}

{#snippet visit(compact: boolean, tight = false)}
  {#if !compact}{@render banner()}{/if}
  <div class="shrink-0"><DartSlots {slots} {onCorrect} bind:openDart showPopover={!keypad || !compact} short={tight} /></div>
  {@render controls(compact, tight)}
{/snippet}

{#snippet sideLayout()}
  <div class="grow min-w-0 min-h-0 flex flex-col gap-3 items-center justify-center">
    {@render bomb('w-full max-h-[calc(100%-32px)]')}
    {@render legend()}
  </div>
  <aside
    aria-label="Live wire and board"
    class="w-[440px] xl:w-[500px] shrink-0 min-h-0 flex flex-col {short ? 'gap-[10px]' : 'gap-[14px]'}"
  >
    {@render players()}
    <DefuseLiveWire {game} compact={short} />
    {@render board('grow min-h-[160px] min-w-0')}
    <div class="mt-auto flex flex-col gap-[10px]">{@render visit(false, short)}</div>
  </aside>
{/snippet}

{#snippet portraitLayout()}
  {@render bomb('shrink-0 max-h-[30%]')}
  {@render players()}
  <DefuseLiveWire {game} />
  {@render visit(false)}
  {@render board('grow min-h-[160px] min-w-0')}
{/snippet}

{#snippet phoneLayout()}
  <!-- Solo: the header says it all, and the live wire card which wire this is -->
  {#if coop}<p class="text-small text-text-muted">Co-op · {who[cp]?.name} throwing</p>{/if}
  <!-- The bomb takes the height the rest leaves, so the clock, the entry and the slots fit the screen -->
  {@render bomb('shrink min-h-[96px]')}
  <DefuseLiveWire {game} row />
  {@render board('mt-auto min-h-[160px] min-w-0')}
  {@render visit(true, tight)}
{/snippet}

<svelte:window bind:innerHeight={vh} />

<MatchFrame
  {layout}
  phone={phoneLayout}
  portrait={portraitLayout}
  solo={sideLayout}
  duel={sideLayout}
  party={sideLayout}
  side={{ party: 'px-7 pt-5 pb-[22px] flex gap-6', solo: 'px-7 pt-5 pb-[22px] flex gap-6', duel: 'px-7 pt-5 pb-[22px] flex gap-6' }}
/>

<style>
  @keyframes defuse-jump {
    0% {
      transform: translate(-50%, 0);
      opacity: 1;
    }
    100% {
      transform: translate(-50%, -18px);
      opacity: 0;
    }
  }
  .defuse-jump {
    animation: defuse-jump 1.6s ease-out forwards;
  }
  @media (prefers-reduced-motion: reduce) {
    .defuse-jump {
      animation: none;
    }
  }
</style>
