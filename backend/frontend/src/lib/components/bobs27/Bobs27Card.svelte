<!--
  One player in the party rows (three or more) or a duel panel (two): name and pills, the score, this
  double's three darts, what their round did and their doubles hit. One miss from out, the card turns
  red and says what the miss would do; out, it fades with where it ended.
-->
<script lang="ts">
  import type { Who } from '$lib/face'
  import type { Bobs27Game } from '$lib/api/game-ws'
  import Avatar from '$lib/components/Avatar.svelte'
  import PlayerPill from '$lib/components/PlayerPill.svelte'
  import Bobs27Pips from './Bobs27Pips.svelte'
  import Bobs27Stat from './Bobs27Stat.svelte'
  import { nameTone, playerCard } from '$lib/playerCard'
  import { mustHit, outLine, riskStat, roundPips, scoreText, targetLabel, targetOf, visitStat } from '$lib/bobs27/view'

  let {
    game,
    seat,
    who,
    active,
    upNext,
    variant,
  }: { game: Bobs27Game; seat: number; who: Who; active: boolean; upNext: boolean; variant: 'row' | 'panel' } = $props()

  const s = $derived(game.seats[seat])
  const out = $derived(s.out !== null)
  const danger = $derived(mustHit(game, seat))
  const tone = $derived(out ? 'out' : danger && !active ? 'danger' : null)
  const visit = $derived(visitStat(game, seat))
  const label = $derived(`${who.name}, ${out ? 'out' : active ? 'throwing' : upNext ? 'up next' : 'waiting'}, score ${scoreText(s.score)}`)
  const scoreTone = $derived(out ? 'text-line-strong' : danger ? 'text-live-text' : active ? 'text-text' : 'text-ink-3')
  const scoreSize = $derived(variant === 'row' ? (active ? 'text-7xl xl:text-hero' : 'text-6xl xl:text-glyph') : 'text-6xl xl:text-hero')
</script>

{#snippet pills()}
  <span class="flex flex-wrap gap-[6px]">
    {#if out}<PlayerPill kind="up-next" small label="Out · {targetLabel(game.targets[(s.out ?? 1) - 1])}" />{/if}
    {#if active}<PlayerPill kind="throwing" small />{/if}
    {#if danger}<PlayerPill kind="must-hit" small />{/if}
    {#if upNext && !out}<PlayerPill kind="up-next" small />{/if}
  </span>
{/snippet}

<section
  aria-label={label}
  class="min-w-0 min-h-0 box-border rounded-panel {playerCard(active, tone)} {out ? 'opacity-55' : ''}
         {variant === 'row'
    ? `grid grid-cols-[150px_130px_100px_minmax(0,1fr)] xl:grid-cols-[190px_170px_120px_minmax(0,1fr)] gap-[18px] items-center ${active ? 'grow-[1.35] px-6 py-[18px]' : 'grow px-6 py-[14px]'}`
    : 'flex-1 flex flex-col gap-4 p-[18px] xl:p-7'}"
>
  <div class="flex flex-col gap-[10px] min-w-0">
    <div class="flex items-center gap-[10px] min-w-0">
      <Avatar name={who.name} face={who.face} tone={active ? 'accent' : 'default'} class="size-10 text-lg" />
      <span class="text-player-name font-semibold truncate {nameTone(active, out ? 'out' : null)}">{who.name}</span>
    </div>
    {@render pills()}
  </div>
  <span class="font-display font-bold leading-[.85] tracking-score {scoreSize} {scoreTone}">{scoreText(s.score)}</span>
  {#if out}
    {#if variant === 'row'}<span></span>{/if}
    <span class="text-sm text-text-dim">{outLine(game, seat)}</span>
  {:else}
    <span class="flex flex-col gap-[6px]">
      <span class="text-caption label-caps text-text-muted">{targetLabel(targetOf(game))}</span>
      <Bobs27Pips pips={roundPips(game, seat)} size={active ? 'size-4' : 'size-[14px]'} lit={active ? 'bg-accent' : 'bg-ink-3'} />
    </span>
    <div class="grid grid-cols-2 gap-4 min-w-0">
      {#if visit}<Bobs27Stat stat={visit} size={active ? 'text-3xl' : 'text-2xl'} />{:else}<span></span>{/if}
      <Bobs27Stat stat={riskStat(game, seat, who.name)} size={active ? 'text-3xl' : 'text-2xl'} />
    </div>
  {/if}
</section>
