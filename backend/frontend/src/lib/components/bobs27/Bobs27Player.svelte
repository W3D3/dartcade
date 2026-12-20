<!--
  One player on the match screen in any layout: a duel panel, a party row, or the phone's thrower card
  and compact row. Each shows the score and the round-by-round strip; a player who went below zero is
  out, and the thrower whose miss would put them out is warned.
-->
<script lang="ts">
  import type { Who } from '$lib/face'
  import type { Bobs27Game } from '$lib/api/game-ws'
  import Avatar from '$lib/components/Avatar.svelte'
  import PanelShell from '$lib/components/PanelShell.svelte'
  import PhoneCardShell from '$lib/components/PhoneCardShell.svelte'
  import RowShell from '$lib/components/RowShell.svelte'
  import Bobs27Rounds from '$lib/components/bobs27/Bobs27Rounds.svelte'
  import { playerCard } from '$lib/playerCard'
  import { plural } from '$lib/fmt'
  import { atRisk, outLabel } from '$lib/bobs27/view'

  let {
    game,
    seat,
    who,
    active,
    upNext,
    variant,
  }: { game: Bobs27Game; seat: number; who: Who; active: boolean; upNext: boolean; variant: 'panel' | 'row' | 'phone' } = $props()

  const s = $derived(game.seats[seat])
  const out = $derived(s.out === null ? null : outLabel(s.out, game.targets))
  const danger = $derived(atRisk(game, seat))
  const sideLine = $derived(out ?? (danger ? 'Miss = out' : null))
  const pill = $derived(out ? 'out' : active ? 'throwing' : upNext ? 'up-next' : null)
  const label = $derived(`${who.name}, ${out ?? (active ? 'throwing' : upNext ? 'up next' : 'waiting')}, ${plural(s.score, 'point')}`)
</script>

{#snippet total(size: string)}
  <span class="flex items-baseline gap-2">
    <span
      class="font-display font-bold leading-none {size} {out ? 'text-text-dim' : danger ? 'text-danger-text' : active ? 'text-accent' : ''}"
      >{s.score}</span
    >
    <span class="text-small label-caps {danger ? 'text-danger-text font-bold' : 'text-text-muted'}">{sideLine ?? 'points'}</span>
  </span>
{/snippet}

{#if variant === 'panel'}
  <PanelShell {who} {active} {pill} pillLabel={out ? 'Out' : undefined} tone={out ? 'out' : null} {label} class="min-w-[220px]">
    {@render total('text-6xl xl:text-7xl')}
    <Bobs27Rounds {game} {seat} current={active} />
  </PanelShell>
{:else if variant === 'row'}
  <RowShell
    {who}
    {active}
    {pill}
    pillLabel={out ? 'Out' : undefined}
    tone={out ? 'out' : null}
    {label}
    class="py-4 grid-cols-[minmax(0,160px)_auto_minmax(0,1fr)] xl:grid-cols-[200px_140px_minmax(0,1fr)]"
  >
    {@render total('text-4xl xl:text-5xl')}
    <Bobs27Rounds {game} {seat} current={active} compact />
  </RowShell>
{:else if active}
  <PhoneCardShell {who} {label} {pill} seat={null} class="gap-[10px]">
    {#snippet aside()}<span class="ml-auto font-display font-bold text-3xl leading-none {danger ? 'text-danger-text' : 'text-accent'}"
        >{s.score}</span
      >{/snippet}
    <Bobs27Rounds {game} {seat} current compact />
  </PhoneCardShell>
{:else}
  <section
    aria-label={label}
    class="shrink-0 h-[58px] box-border px-[14px] rounded-lg flex items-center gap-[10px] {playerCard(false, out ? 'out' : null)}"
  >
    <Avatar name={who.name} face={who.face} size={32} />
    <span class="flex flex-col gap-[2px] min-w-0">
      <span class="text-sm font-semibold text-ink-2 truncate">{who.name}</span>
      <span class="text-caption text-text-dim truncate">{out ?? (upNext ? 'Up next' : '')}</span>
    </span>
    <span class="ml-auto font-display font-bold text-2xl leading-none shrink-0">{s.score}</span>
  </section>
{/if}
