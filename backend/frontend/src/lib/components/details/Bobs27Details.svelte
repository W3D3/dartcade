<script lang="ts">
  // A finished Bob's 27 (Bobs27-Details): the standings (result, final score, doubles hit, best round,
  // longest run of rounds with a hit), then the hits on every double per player, coloured by hits and
  // ending where a player went out, beside the score race. Your line is lime; watching someone else's
  // game, the winner's.
  import type { GameDetail } from '$lib/api'
  import Avatar from '$lib/components/Avatar.svelte'
  import Bobs27ScoreChart, { type ScoreLine } from '$lib/components/bobs27/Bobs27ScoreChart.svelte'
  import { ordinal, plural } from '$lib/fmt'
  import type { DetailSide } from '$lib/details/page'
  import { bestRoundText, reached, streakText, summarize } from '$lib/bobs27/result'
  import { percent, scoreText, shortLabel } from '$lib/bobs27/view'

  let { detail, sides }: { detail: GameDetail; sides: DetailSide[] } = $props()
  const b = $derived(detail.detail.mode === 'bobs27' ? detail.detail : null)
  const targets = $derived(b?.targets ?? [])
  const rows = $derived(
    b
      ? sides
          .map(s => {
            const rounds = b.visits.filter(v => v.seat === s.index)
            const seat = b.seats[s.index]
            return { side: s, rounds, seat, summary: summarize(rounds, seat.out) }
          })
          .sort((x, y) => x.side.placement - y.side.placement)
      : [],
  )
  const lead = $derived(rows.find(r => r.side.me) ?? rows[0])
  const lines = $derived<ScoreLine[]>(
    [...rows]
      .sort((x, y) => (x === lead ? 1 : y === lead ? -1 : 0))
      .map(r => ({
        key: String(r.side.index),
        label: r.side.name,
        scores: r.rounds.map(v => v.score),
        tone: r === lead ? 'lead' : 'other',
      })),
  )
  const mine = $derived(rows.find(r => r.side.me))
  const missLine = $derived.by(() => {
    if (!mine) return ''
    const missed = mine.rounds.filter(v => v.hits === 0)
    const bull = missed.find(v => v.target === 25)
    return ` You missed ${missed.length} of ${mine.rounds.length}${bull ? `; the bull cost you ${-bull.delta}` : ''}.`
  })
  const result = (r: (typeof rows)[number]) =>
    r.seat.out === null ? `Finished all ${targets.length}` : `Out at ${reached(r.summary, targets)} · round ${r.seat.out}`
  const HEAT = ['bg-live-soft text-live-text', 'bg-[#3c4c1a] text-accent', 'bg-[#7a9a2c] text-text', 'bg-accent text-accent-fg']
  const COLS = 'grid-cols-[56px_180px_1.5fr_repeat(4,minmax(0,1fr))] xl:grid-cols-[72px_220px_1.5fr_repeat(4,minmax(0,1fr))]'
</script>

{#if b}
  <div class="flex flex-col gap-4 md:gap-5 min-w-0">
    <div class="overflow-x-auto card">
      <div role="table" aria-label="Standings" class="min-w-[880px]">
        <div role="row" class="grid {COLS} gap-3 items-center h-10 px-[22px] border-b border-line-2 text-caption label-caps text-text-dim">
          <span role="columnheader">Place</span><span role="columnheader">Player</span><span role="columnheader">Result</span><span
            role="columnheader">Final score</span
          ><span role="columnheader">Doubles hit</span><span role="columnheader">Best round</span><span role="columnheader"
            >Longest streak</span
          >
        </div>
        {#each rows as r (r.side.index)}
          {@const first = r.side.placement === 1}
          {@const cell = first ? 'text-accent font-bold' : r.side.me ? 'text-text font-semibold' : 'text-ink-2 font-medium'}
          <div
            role="row"
            class="grid {COLS} gap-3 items-center h-14 px-[22px] border-b border-line last:border-b-0 {r.side.me
              ? 'bg-surface-active'
              : ''}"
          >
            <span role="cell" class="font-display font-bold text-2xl {first ? 'text-accent' : 'text-ink-3'}"
              >{ordinal(r.side.placement)}</span
            >
            <span role="cell" class="flex items-center gap-[10px] min-w-0">
              <Avatar name={r.side.name} size={32} guest={r.side.guest} face={r.side} tone={r.side.me ? 'accent' : 'default'} />
              <span class="text-lg font-semibold truncate {r.side.me ? 'text-text' : 'text-ink-2'}">{r.side.name}</span>
              {#if r.side.me}<span class="text-caption text-text-dim">You</span>{/if}
            </span>
            <span role="cell" class="text-base {cell}">{r.side.forfeited ? 'Gave up' : result(r)}</span>
            <span role="cell" class="text-base {r.seat.total < 0 ? 'text-live-text font-medium' : cell}">{scoreText(r.seat.total)}</span>
            <span role="cell" class="text-base {cell}"
              >{percent(r.summary.hits, r.summary.darts)} · {r.summary.hits} of {r.summary.darts}</span
            >
            <span role="cell" class="text-base {cell}">{bestRoundText(r.summary, targets)}</span>
            <span role="cell" class="text-base {cell}">{streakText(r.summary)}</span>
          </div>
        {/each}
      </div>
    </div>

    <div class="flex flex-col 2xl:flex-row gap-4 md:gap-5 min-w-0">
      <section aria-label="Double by double" class="grow min-w-0 box-border px-6 py-5 card flex flex-col gap-[14px]">
        <div class="flex flex-col gap-[6px]">
          <h2 class="font-display font-bold text-3xl leading-none uppercase">Double by double</h2>
          <p class="text-sm text-text-muted">Hits per double.{missLine}</p>
        </div>
        <div class="overflow-x-auto">
          <div
            class="grid gap-[3px] items-center min-w-[560px]"
            style:grid-template-columns="96px repeat({targets.length}, minmax(0, 1fr))"
          >
            <span></span>
            {#each targets as t (t)}<span class="text-center font-mono text-xs text-text-dim">{shortLabel(t)}</span>{/each}
            {#each rows as r (r.side.index)}
              <span class="text-sm font-semibold truncate pr-2 {r === lead ? 'text-text' : 'text-ink-2'}">{r.side.name}</span>
              {#each targets as t, i (t)}
                {@const v = r.rounds.find(x => x.round === i + 1)}
                {#if v}
                  <span
                    title="{shortLabel(t) === 'B' ? 'Bull' : `D${t}`}: {plural(v.hits, 'hit')}"
                    class="h-9 rounded-chip flex items-center justify-center font-display font-bold text-lg {HEAT[v.hits]}">{v.hits}</span
                  >
                {:else if r.seat.out !== null && i === r.seat.out}
                  <span
                    class="h-9 box-border rounded-chip border-2 border-dashed border-live text-live-text flex items-center justify-center text-xs font-bold"
                    >OUT</span
                  >
                {:else}
                  <span class="h-9 box-border rounded-chip border border-dashed border-line"></span>
                {/if}
              {/each}
            {/each}
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-[14px] text-sm text-text-muted">
          <span>Hits</span>
          {#each ['0 · minus', '1', '2', '3'] as l, i (l)}
            <span class="flex items-center gap-[6px]"><span class="size-3 rounded-[3px] {HEAT[i]}"></span>{l}</span>
          {/each}
          <span class="flex items-center gap-[6px]"
            ><span class="size-3 box-border rounded-[3px] border-[1.5px] border-dashed border-live"></span>Out</span
          >
        </div>
      </section>
      <section aria-label="Score race" class="2xl:w-[600px] shrink-0 box-border px-6 py-5 card flex flex-col gap-[14px]">
        <div class="flex flex-col gap-[6px]">
          <h2 class="font-display font-bold text-3xl leading-none uppercase">Score race</h2>
          <p class="text-sm text-text-muted">
            Score after each double · {mine ? 'your line' : `${lead.side.name}’s line`} in lime{b.seats.some(s => s.out !== null)
              ? ' · below 0 = out'
              : ''}
          </p>
        </div>
        <Bobs27ScoreChart
          {targets}
          {lines}
          ends
          label="Score after each double for every player"
          tick={(t, i) => (i % 5 === 0 || t === 25 ? (t === 25 ? 'B' : `D${t}`) : '')}
          class="h-[300px] md:h-[360px]"
        />
      </section>
    </div>
  </div>
{/if}
