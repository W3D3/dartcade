<!--
  Bob's 27 on a phone (Bobs27-Phone): the thrower's card (score, this visit, the three darts, the
  target) or another player's slim row (score and one line: what their round did, must hit, out).
-->
<script lang="ts">
  import type { Who } from '$lib/face'
  import type { Bobs27Game } from '$lib/api/game-ws'
  import Avatar from '$lib/components/Avatar.svelte'
  import PlayerPill from '$lib/components/PlayerPill.svelte'
  import Bobs27Pips from './Bobs27Pips.svelte'
  import { playerCard } from '$lib/playerCard'
  import { mustHit, roundPips, scoreText, seatLine, targetLabel, targetOf, valueOf } from '$lib/bobs27/view'

  let { game, seat, who, active }: { game: Bobs27Game; seat: number; who: Who; active: boolean } = $props()

  const s = $derived(game.seats[seat])
  const out = $derived(s.out !== null)
  const danger = $derived(mustHit(game, seat))
  const target = $derived(targetOf(game))
  const gained = $derived(game.hits * valueOf(target))
  const label = $derived(`${who.name}, ${out ? 'out' : active ? 'throwing' : 'waiting'}, score ${scoreText(s.score)}`)
</script>

{#if active}
  <section
    aria-label={label}
    class="shrink-0 box-border px-[14px] pt-3 pb-[14px] rounded-panel flex flex-col gap-2 {playerCard(true, null)}"
  >
    <div class="flex items-center gap-2 min-w-0">
      <Avatar name={who.name} face={who.face} tone="accent" size={30} />
      <span class="text-base font-semibold truncate">{who.name}</span>
      <PlayerPill kind={danger ? 'must-hit' : 'throwing'} small />
    </div>
    <div class="flex items-end gap-[14px]">
      <span class="font-display font-bold text-8xl leading-[.8] tracking-score {danger ? 'text-live-text' : ''}">{scoreText(s.score)}</span>
      <div class="flex flex-col gap-[6px] pb-1">
        <span class="text-caption {gained > 0 ? 'text-accent' : 'text-text-dim'}">+{gained} this visit</span>
        <Bobs27Pips pips={roundPips(game, seat)} />
      </div>
      <div class="ml-auto flex flex-col items-center px-3 py-[6px] rounded-lg border-2 {danger ? 'border-live-text' : 'border-accent'}">
        <span class="text-caption font-bold tracking-[.12em] text-text-muted">TARGET</span>
        <span class="type-checkout font-bold leading-[.9] {danger ? 'text-live-text' : 'text-accent'}">{targetLabel(target)}</span>
      </div>
    </div>
  </section>
{:else}
  <section
    aria-label={label}
    class="shrink-0 h-[50px] box-border px-3 rounded-lg flex items-center gap-[10px] {playerCard(
      false,
      out ? 'out' : danger ? 'danger' : null,
    )}
           {out ? 'opacity-55' : ''}"
  >
    <Avatar name={who.name} face={who.face} size={28} />
    <span class="flex flex-col gap-px min-w-0">
      <span class="text-label font-semibold text-ink-2 truncate {out ? 'line-through' : ''}">{who.name}</span>
      <span class="text-xs truncate {danger ? 'text-live-text' : out ? 'text-text-dim' : 'text-ink-2'}">{seatLine(game, seat)}</span>
    </span>
    <span
      class="ml-auto font-display font-bold text-card-title leading-[.9] shrink-0 {out
        ? 'text-line-strong'
        : danger
          ? 'text-live-text'
          : 'text-ink-3'}">{scoreText(s.score)}</span
    >
  </section>
{/if}
