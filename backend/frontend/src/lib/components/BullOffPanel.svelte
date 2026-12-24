<script lang="ts">
  import type { Who } from '$lib/face'
  import { isPhone, isPortrait } from '$lib/viewport'
  // Bull off for any game wrapped with withBullOff: one dart each, closest to
  // the centre throws first. Driven entirely by the snapshot's `bullOff` view.
  import Avatar from './Avatar.svelte'
  import DartBoard from './DartBoard.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import type { Segment, UserAction, BullOffView } from '$lib/api'
  import { initial as nameInitial, ordinal } from '$lib/fmt'
  import { ACTIVE_CARD } from '$lib/playerCard'

  type Throw = NonNullable<BullOffView['throws'][number]>

  let {
    players,
    who = [],
    bullOff,
    manual,
    viewOnly = false,
    canThrow = true,
    send,
  }: {
    players: { name: string }[]
    /** Per seat (the snapshot's seat order): its bot and picture. */
    who?: Who[]
    bullOff: BullOffView
    /** No board attached: darts are entered by clicking the board. */
    manual: boolean
    /** The big screen: the status only, no buttons. */
    viewOnly?: boolean
    /** Undo, Next, Skip and the board click are the thrower's seat actions: only its controller gets them. */
    canThrow?: boolean
    send: (action: UserAction) => void
  } = $props()

  const BOARD_MM = 170 // r = 1 in board units
  const FULL_VIEW_MM = 1.15 * BOARD_MM
  const BULLSEYE_MM = 6.35
  const OUTER_BULL_MM = 15.9

  const result = $derived(bullOff.result)
  const current = $derived(bullOff.currentPlayer)
  const currentThrow = $derived(bullOff.throws[current] ?? null)
  const name = (i: number) => players[i]?.name ?? `Player ${i + 1}`
  const initial = (i: number) => nameInitial(name(i))

  // Rows: this round's throwing order, or the ranking once decided
  const rows = $derived(result && !result.rethrow ? result.order : bullOff.sequence)

  // Closest dart so far — the one to beat
  const best = $derived.by(() => {
    let b: { mm: number; player: number } | null = null
    for (const [i, t] of bullOff.throws.entries()) {
      if (t?.mm != null && (!b || t.mm < b.mm)) b = { mm: t.mm, player: i }
    }
    return b
  })

  // Zoomed in: fit every dart so far
  const fitMm = $derived.by(() => {
    const hits = bullOff.throws.flatMap(t => (t?.mm != null ? [t.mm] : []))
    if (!hits.length) return FULL_VIEW_MM
    // Room around the farthest dart for its label inside the round board
    return Math.min(FULL_VIEW_MM, Math.max(35, Math.max(...hits) * 1.6))
  })
  // Show the whole board while someone still has to throw (so a manual dart
  // can land anywhere), zoom in once they have and on the result. The toggle
  // overrides that until the next player is up.
  const autoZoomIn = $derived(!!result || !!currentThrow)
  let zoomOverride = $state<boolean | null>(null)
  const turnKey = $derived(`${current}:${!!currentThrow}:${!!result}`)
  let lastTurn = ''
  $effect(() => {
    if (turnKey === lastTurn) return
    lastTurn = turnKey
    zoomOverride = null
  })
  const zoomedIn = $derived(zoomOverride ?? autoZoomIn)
  const canZoom = $derived(fitMm < FULL_VIEW_MM)
  const viewMm = $derived(zoomedIn ? fitMm : FULL_VIEW_MM)
  const zoom = $derived(FULL_VIEW_MM / viewMm)
  const rings = $derived(zoom > 1.5 ? Array.from({ length: Math.floor(viewMm / 10) }, (_, i) => (i + 1) * 10) : [])
  // Label only as many rings as fit side by side at this zoom (a label is ~0.21 board units wide)
  const ringLabelStep = $derived([10, 20, 50, 100].find(step => (step * zoom) / BOARD_MM >= 0.21) ?? 100)

  function markerPos(t: Throw, player: number) {
    // Darts without a camera angle (entered by hand) get a fixed spot per player
    const deg = t.thetaDeg ?? 90 + player * 67
    const r = (t.mm ?? 0) / BOARD_MM
    return { x: r * Math.cos((deg * Math.PI) / 180), y: -r * Math.sin((deg * Math.PI) / 180) }
  }

  const fmtMm = (t: Throw | null) => (!t ? '—' : t.mm === null ? 'Miss' : `${t.estimated ? '≈' : ''}${t.mm.toFixed(1)}`)
  const bedLabel = (t: Throw) =>
    t.mm === null ? 'Off the board' : t.mm <= BULLSEYE_MM ? 'Bullseye' : t.mm <= OUTER_BULL_MM ? 'Outer bull' : t.segment

  const RETHROW_REASON: Record<string, string> = {
    tie: 'The two closest darts are within 2 mm.',
    bullseye: 'More than one dart landed in the bullseye.',
    outer_bull: 'More than one dart landed in the outer bull.',
    no_bull: 'Nobody hit the bull.',
    all_missed: 'Nobody hit the board.',
  }
  // The rethrow goes in reverse order
  const rethrowOrder = $derived([...bullOff.sequence].reverse())

  // Start automatically a few seconds after a clear result. Keyed on the
  // result's content so unrelated snapshot updates don't restart the timer.
  const resultKey = $derived(result ? JSON.stringify(result) : '')
  let countdown = $state<number | null>(null)
  $effect(() => {
    if (!resultKey || result?.rethrow) {
      countdown = null
      return
    }
    countdown = 5
    const t = setInterval(() => {
      countdown = (countdown ?? 1) - 1
      if (countdown <= 0) {
        clearInterval(t)
        send({ type: 'bulloff_start' })
      }
    }, 1000)
    return () => clearInterval(t)
  })

  // The exact spot matters here, so manual darts carry their coordinates
  function onBoardClick(hit: { segment: Segment; coords: { x: number; y: number } }) {
    if (!currentThrow && !result) send({ type: 'add_dart', segment: hit.segment, coords: hit.coords })
  }

  // Two players face off either side of the board; more get a ranked list
  const duel = $derived(players.length === 2)
  const ranked = $derived(!!result && !result.rethrow)
  const rank = (p: number) => (result && !result.rethrow ? result.order.indexOf(p) : -1)
</script>

{#snippet marks(z: number)}
  <!-- 10 mm distance rings -->
  {#each rings as mm (mm)}
    <circle
      r={mm / BOARD_MM}
      fill="none"
      stroke="var(--color-text)"
      stroke-opacity="0.22"
      stroke-width={1.2 / z / 170}
      stroke-dasharray="{4 / z / 170} {4 / z / 170}"
    />
    {#if mm % ringLabelStep === 0}
      <text
        x={(mm + 0.6) / BOARD_MM}
        y={-1 / z / 170}
        fill="var(--color-text)"
        fill-opacity="0.55"
        font-size={10 / z / 170}
        font-family="JetBrains Mono, monospace">{mm} mm</text
      >
    {/if}
  {/each}

  <!-- The ring to beat -->
  {#if best && !result}
    <circle
      r={best.mm / BOARD_MM}
      fill="var(--color-accent)"
      fill-opacity="0.10"
      stroke="var(--color-accent)"
      stroke-width={2 / z / 170}
      stroke-dasharray="{6 / z / 170} {4 / z / 170}"
    />
  {/if}

  <!-- Darts with their distance -->
  {#each bullOff.throws as t, i (i)}
    {#if t && t.mm !== null}
      {@const p = markerPos(t, i)}
      {@const lead = best?.player === i}
      {@const color = lead ? 'var(--color-accent)' : 'var(--color-text)'}
      <!-- Labels point away from the centre, or inwards for darts near the edge of the view -->
      {@const nearEdge = t.mm / viewMm > 0.4}
      {@const left = nearEdge ? p.x >= 0 : p.x < 0}
      <line x1="0" y1="0" x2={p.x} y2={p.y} stroke={color} stroke-width={1.5 / z / 170} />
      <circle cx={p.x} cy={p.y} r={7 / z / 170} fill={color} stroke="var(--color-bg)" stroke-width={2.5 / z / 170} />
      <text
        x={p.x + (left ? -12 : 12) / z / 170}
        y={p.y}
        dy="0.35em"
        text-anchor={left ? 'end' : 'start'}
        fill={color}
        font-size={13 / z / 170}
        font-weight="700"
        font-family="Instrument Sans, sans-serif"
        paint-order="stroke"
        stroke="var(--color-bg)"
        stroke-width={4 / z / 170}
        stroke-linejoin="round"
      >
        {initial(i)} · {fmtMm(t)} mm
      </text>
    {/if}
  {/each}
{/snippet}

{#snippet boardAndStatus()}
  <!-- The board takes the height left in the column (capped by its width);
       status and buttons sit below it at the bottom -->
  <div class="flex-1 min-h-0 w-full @container-size flex items-center justify-center">
    <div class="relative aspect-square" style="width: min(100cqw, 100cqh)">
      <DartBoard {zoom} overlay={marks} onBoardClick={manual && canThrow && !result && !currentThrow ? onBoardClick : undefined} />
      {#if canZoom && !viewOnly}
        <Button variant="outline" class="absolute top-0 right-0 bg-surface-2" onclick={() => (zoomOverride = !zoomedIn)}>
          {zoomedIn ? 'Zoom out' : 'Zoom in'}
        </Button>
      {/if}
    </div>
  </div>

  {#if result?.rethrow}
    <div role="status" class="flex flex-col gap-2 px-5 py-4 rounded-card bg-surface-2 border border-line-2">
      <span class="font-display font-bold text-[28px] uppercase leading-none text-accent">Throw again</span>
      <span class="text-[15px] text-text">{RETHROW_REASON[result.reason ?? 'tie']}</span>
      <span class="text-[14px] text-text-muted">
        Reverse order: {rethrowOrder.map(name).join(', ')}
      </span>
    </div>
    {#if !viewOnly}
      <Button variant="primary" class="w-full" onclick={() => send({ type: 'bulloff_rethrow' })}>Throw again</Button>
    {/if}
  {:else if result}
    <div role="status" class="flex items-center justify-between gap-3 px-5 py-4 rounded-card bg-surface-2 border border-line-2">
      <span class="flex flex-col gap-1 min-w-0">
        <span class="text-[12px] label-caps text-text-muted">{name(result.order[0])} throws first</span>
        <span class="text-[14px] text-text truncate">Order: {result.order.map(name).join(', ')}</span>
      </span>
      {#if countdown !== null}
        <span class="font-display font-bold text-[40px] leading-none tabular-nums">0:0{countdown}</span>
      {/if}
    </div>
    {#if !viewOnly}
      <div class="flex gap-3">
        <Button variant="outline" class="h-[54px]" onclick={() => send({ type: 'bulloff_rethrow' })}>Throw again</Button>
        <Button variant="primary" class="grow" onclick={() => send({ type: 'bulloff_start' })}>Start now</Button>
      </div>
    {/if}
  {:else}
    <div role="status" class="flex items-center justify-between gap-4 px-5 py-3 rounded-card bg-surface-2 border border-line-2">
      <span class="flex flex-col gap-[2px] min-w-0">
        <span class="text-[12px] label-caps text-text-muted">To beat</span>
        <span class="text-[13px] text-text-dim truncate">{best ? `set by ${name(best.player)}` : 'No dart on the board yet'}</span>
      </span>
      <span class="flex items-baseline gap-1 font-display font-bold leading-none text-accent shrink-0">
        <span class="text-[40px] sm:text-[56px]">{best ? fmtMm(bullOff.throws[best.player]) : '—'}</span>
        {#if best}<span class="text-[20px]">mm</span>{/if}
      </span>
    </div>

    <div class="flex items-center gap-3">
      {#if !viewOnly && canThrow}<Button variant="outline" disabled={!currentThrow} onclick={() => send({ type: 'undo_dart' })}>Undo</Button
        >{/if}
      {#if manual}
        <span class="grow text-center text-[14px] text-text-muted">
          {currentThrow ? `${name(current)} has thrown` : `Click where ${name(current)}'s dart landed`}
        </span>
        {#if !viewOnly && canThrow}<Button variant="outline" disabled={!currentThrow} onclick={() => send({ type: 'takeout' })}>Next</Button
          >{/if}
      {:else}
        <span class="grow text-center text-[14px] text-text-muted">
          {currentThrow ? 'Pull the dart to continue' : `${name(current)}: one dart at the bull`}
        </span>
      {/if}
      {#if !viewOnly && canThrow}<Button variant="ghost" onclick={() => send({ type: 'bulloff_skip' })}>Skip</Button>{/if}
    </div>
  {/if}
{/snippet}

{#snippet duelCard(p: number, compact = false)}
  {@const t = bullOff.throws[p]}
  {@const throwing = !result && p === current}
  {@const pos = rank(p)}
  {@const lead = throwing || pos === 0}
  <section
    aria-label={name(p)}
    class="flex-1 min-w-0 box-border rounded-panel flex flex-col @container {compact ? 'p-5 gap-3' : 'p-7 gap-6'}
           {lead ? ACTIVE_CARD : 'bg-surface-2 border border-line-2'}"
  >
    <div class="flex items-center gap-3">
      <Avatar name={name(p)} face={who.at(p)?.face ?? null} tone={throwing ? 'accent' : 'quiet'} size={40} />
      <span class="text-[22px] font-semibold truncate {lead ? 'text-text' : 'text-text-muted'}">{name(p)}</span>
      <span
        class="ml-auto h-6 px-[10px] inline-flex items-center rounded-full text-[11px] font-bold tracking-cta uppercase whitespace-nowrap
                   {throwing || pos === 0 ? 'bg-accent text-accent-fg' : 'border border-line-3 text-text-dim'}"
      >
        {#if pos >= 0}Throws {ordinal(pos + 1)}{:else if throwing}Throwing{:else if t}Thrown{:else}Waiting{/if}
      </span>
    </div>
    <span class="flex items-baseline gap-[10px] font-display font-bold min-w-0">
      <span
        class="{compact ? 'text-[min(104px,22cqw)]' : 'text-[min(150px,24cqw)]'} leading-[0.8] tracking-score
                   {!t ? 'text-line-3' : pos === 0 && t.mm != null ? 'text-accent' : 'text-text'}">{fmtMm(t)}</span
      >
      {#if t?.mm != null}<span class="text-[min(48px,9cqw)] text-text-muted">mm</span>{/if}
    </span>
    {#if t}<span class="text-[15px] text-text-muted -mt-2">{bedLabel(t)}</span>{/if}
  </section>
{/snippet}

{#if duel && $isPortrait && !$isPhone}
  <!-- Portrait (a monitor or tablet turned upright): the two players side by side on top, the board fills the rest -->
  <div class="grow min-h-0 box-border p-5 flex flex-col gap-4">
    <div class="shrink-0 flex gap-4">
      {@render duelCard(0, true)}
      {@render duelCard(1, true)}
    </div>
    <aside class="flex-1 min-h-0 flex flex-col gap-3" aria-label="Board">
      {@render boardAndStatus()}
    </aside>
  </div>
{:else if duel && !$isPhone}
  <div class="grow min-h-0 box-border p-[20px_24px] flex gap-6">
    {@render duelCard(0)}
    <aside class="w-[min(40%,560px)] shrink-0 flex flex-col gap-3" aria-label="Board">
      {@render boardAndStatus()}
    </aside>
    {@render duelCard(1)}
  </div>
{:else}
  <div class="grow min-h-0 box-border flex flex-col {$isPortrait ? 'p-5 gap-4' : 'p-4 md:p-[20px_24px] md:flex-row gap-3 md:gap-6'}">
    <!-- Players (phones: above the board, scrolling if many) -->
    <section
      class="shrink-0 max-h-[40%] overflow-y-auto min-w-0 flex flex-col gap-3
             {$isPortrait ? '' : 'md:max-h-none md:overflow-visible md:shrink md:flex-1'}"
      aria-label="Bull off players"
    >
      <div class="flex items-baseline justify-between">
        <h2 class="font-display font-bold text-[30px] uppercase leading-none">
          {result && !result.rethrow ? 'Result' : 'One dart each'}
        </h2>
        <span class="text-[14px] text-text-muted">Closest to the centre throws first</span>
      </div>

      {#each rows as p, pos (p)}
        {@const t = bullOff.throws[p]}
        {@const throwing = !result && p === current}
        {@const highlight = throwing || (ranked && pos === 0)}
        <div
          class="grid grid-cols-[minmax(40px,auto)_minmax(0,1fr)_auto_auto] sm:grid-cols-[56px_minmax(0,1fr)_auto_auto] items-center gap-2 sm:gap-4 box-border px-3 sm:px-5 py-4 rounded-card
                  {highlight ? ACTIVE_CARD : 'bg-surface-2 border border-line-2'}"
        >
          {#if ranked}
            <span class="font-display font-bold text-[34px] leading-none {pos === 0 ? 'text-accent' : 'text-text-dim'}"
              >{ordinal(pos + 1)}</span
            >
          {:else}
            <Avatar name={name(p)} face={who.at(p)?.face ?? null} tone={throwing ? 'accent' : 'quiet'} class="size-10  text-[16px]" />
          {/if}

          <div class="flex flex-col gap-1 min-w-0">
            <span class="text-[19px] font-semibold truncate">{name(p)}</span>
            <span class="text-[13px] text-text-muted">
              {#if t}{bedLabel(t)}{:else if throwing}Throwing now{:else}Waiting{/if}
            </span>
          </div>

          <span
            class="flex items-baseline gap-1 font-display font-bold leading-none
                     {highlight && t?.mm != null ? 'text-accent' : t ? 'text-text' : 'text-line-3'}"
          >
            <span class="text-[36px] sm:text-[56px]">{fmtMm(t)}</span>
            {#if t?.mm != null}<span class="text-[16px] sm:text-[20px] text-text-muted">mm</span>{/if}
          </span>

          {#if ranked}
            <span
              class="h-8 px-2 sm:px-3 inline-flex items-center rounded-full text-[12px] font-bold tracking-cta uppercase whitespace-nowrap
                       {pos === 0 ? 'bg-accent text-accent-fg' : 'border border-line-3 text-text-muted'}"
            >
              Throws {ordinal(pos + 1)}
            </span>
          {:else}
            <span
              class="h-7 px-2 sm:px-3 inline-flex items-center rounded-full text-[11px] font-bold tracking-cta uppercase whitespace-nowrap
                       {throwing ? 'bg-accent text-accent-fg' : t ? 'border border-line-3 text-text-dim' : 'text-text-dim'}"
            >
              {throwing ? 'Throwing' : t ? 'Thrown' : 'Up next'}
            </span>
          {/if}
        </div>
      {/each}

      <ul class="m-0 mt-auto pl-[18px] flex flex-col gap-1 text-[14px] leading-[1.45] text-text-muted">
        <li>Closest to the centre starts; everyone else follows by distance.</li>
        <li>Two in the same bull, or the closest two within 2 mm: everyone throws again, in reverse order.</li>
        <li>A dart off the board counts as the farthest.</li>
      </ul>
    </section>

    <!-- Board + status -->
    <aside
      class="flex-1 min-h-[220px] flex flex-col gap-3
             {$isPortrait ? '' : 'md:min-h-0 md:flex-none md:w-[min(46%,560px)] md:shrink-0'}"
      aria-label="Board"
    >
      {@render boardAndStatus()}
    </aside>
  </div>
{/if}
