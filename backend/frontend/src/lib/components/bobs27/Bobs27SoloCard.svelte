<!--
  The thrower's card in a game of one (Bobs27-Solo): name and pill, the score with this visit, the
  target and what a hit is worth, then the round, doubles hit, the viewer's personal best and the most
  they can still finish on.
-->
<script lang="ts">
  import type { Who } from '$lib/face'
  import type { Bobs27Game } from '$lib/api/game-ws'
  import type { BestGame } from '$lib/bobs27/best'
  import Avatar from '$lib/components/Avatar.svelte'
  import PlayerPill from '$lib/components/PlayerPill.svelte'
  import { playerCard } from '$lib/playerCard'
  import { doublesOf, maxFromHere, mustHit, percent, scoreText, targetLabel, targetOf, valueOf } from '$lib/bobs27/view'

  let { game, who, best }: { game: Bobs27Game; who: Who; best: BestGame | null } = $props()

  const s = $derived(game.seats[0])
  const playing = $derived(game.phase === 'game')
  const target = $derived(targetOf(game))
  const gained = $derived(game.hits * valueOf(target))
  const danger = $derived(mustHit(game, 0))
  const d = $derived(doublesOf(game, 0))
  const bestThen = $derived(best?.scores[game.round - 1])
  const fmt = new Intl.NumberFormat('en')
</script>

{#snippet cell(label: string, value: string, sub: string, quiet: boolean)}
  <span class="flex flex-col gap-1 min-w-0">
    <span class="text-caption label-caps text-text-muted">{label}</span>
    <span class="font-display font-bold text-4xl leading-none whitespace-nowrap {quiet ? 'text-ink-2' : 'text-text'}">{value}</span>
    {#if sub}<span class="text-small text-text-dim">{sub}</span>{/if}
  </span>
{/snippet}

<section
  aria-label="{who.name}, {playing ? `throwing ${targetLabel(target)}` : 'done'}, score {scoreText(s.score)}"
  class="shrink-0 box-border px-[26px] py-[22px] rounded-panel flex items-center gap-7 {playerCard(playing, danger ? 'danger' : null)}"
>
  <div class="flex flex-col gap-3 w-[150px] xl:w-[170px] shrink-0 min-w-0">
    <div class="flex items-center gap-[10px] min-w-0">
      <Avatar name={who.name} face={who.face} tone="accent" class="size-10 text-lg" />
      <span class="text-player-name font-semibold truncate">{who.name}</span>
    </div>
    <span class="flex flex-wrap gap-[6px]">
      {#if playing}<PlayerPill kind="throwing" small />{/if}
      {#if danger}<PlayerPill kind="must-hit" small />{/if}
    </span>
  </div>
  <div class="flex flex-col gap-[2px]">
    <span class="text-caption label-caps text-text-muted">Score</span>
    <span class="font-display font-bold text-8xl xl:text-9xl leading-[.82] tracking-score {danger ? 'text-live-text' : ''}"
      >{scoreText(s.score)}</span
    >
    {#if gained > 0}<span class="text-sm text-accent">+{gained} this visit · was {scoreText(s.score - gained)}</span>{/if}
  </div>
  {#if playing}
    <div
      class="w-[150px] shrink-0 box-border pt-3 pb-[14px] rounded-panel border-2 bg-surface-1 flex flex-col items-center gap-1
             {danger ? 'border-live-text' : 'border-accent'}"
    >
      <span class="text-xs font-bold tracking-[.14em] text-text-muted">TARGET</span>
      <span class="font-display font-bold text-7xl leading-[.9] {danger ? 'text-live-text' : 'text-accent'}">{targetLabel(target)}</span>
      <span class="text-sm text-ink-2">worth <b class="text-text">{valueOf(target)}</b> a hit</span>
    </div>
  {/if}
  <div class="ml-auto grid grid-cols-[repeat(2,auto)] gap-x-7 gap-y-[18px]">
    {@render cell('Round', `${game.round} / ${game.targets.length}`, '', false)}
    {@render cell('Doubles hit', `${d.hits} / ${d.darts}`, percent(d.hits, d.darts), false)}
    {#if best}
      {@render cell(
        'Personal best',
        fmt.format(best.total),
        bestThen === undefined ? '' : `${scoreText(bestThen)} at ${targetLabel(target)} in that game`,
        true,
      )}
    {/if}
    {#if playing}{@render cell('Max from here', fmt.format(maxFromHere(game, 0)), 'every dart a hit', true)}{/if}
  </div>
</section>
