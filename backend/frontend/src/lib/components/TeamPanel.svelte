<script lang="ts">
  import type { Who } from '$lib/face'
  // One team of a team game (X01): its players, the shared score, can finish, team and match
  // averages, darts, and the team's visits marked by who threw them. Match-Teams on the canvas.
  import type { Snippet } from 'svelte'
  import Chalkboard from './Chalkboard.svelte'
  import LegPips from './LegPips.svelte'
  import RollingNumber from './RollingNumber.svelte'
  import PagedStats from './PagedStats.svelte'
  import { finishLine, x01Pages, x01Roll, x01Darts } from '$lib/playerStats'
  import PlayerPill from './PlayerPill.svelte'
  import TeamMemberRow from './TeamMemberRow.svelte'
  import TeamRatingChip from './ranked/TeamRatingChip.svelte'
  import TeamClockChips from './ranked/TeamClockChips.svelte'
  import type { TeamRanked } from '$lib/ranked/teams'
  import type { X01TeamView } from '$lib/teams'
  import type { SeatLine } from '$lib/remote'
  import { playerCard } from '$lib/playerCard'

  let {
    team,
    seats,
    who,
    chalkboard,
    compact = false,
    ranked = null,
    overlay,
  }: {
    team: X01TeamView
    /** Per seat (the snapshot's seat order): its board line in a remote game, else null. */
    seats: (SeatLine | null)[]
    /** Per seat (the snapshot's seat order): its bot and picture. */
    who: Who[]
    chalkboard: boolean
    /** Phones (side by side) and narrow screens (stacked): smaller score that shrinks to fit the
     * panel's width, no chalkboard, and only the team avg and darts, not the match-wide stats. */
    compact?: boolean
    /** A ranked game: the team's rating, its players' ranks and its clocks. */
    ranked?: TeamRanked | null
    /** Covers the score and stats, below the players (the waiting card while a player of this team is away). */
    overlay?: Snippet
  } = $props()

  // The throwing team's route is in the slots and on the board
  const finish = $derived(team.active ? null : finishLine(team))
  const up = $derived(team.members.find(m => m.role === 'throwing') ?? team.members.find(m => m.role === 'up-next') ?? null)
  const status = $derived(up ? `${up.name} ${up.role === 'throwing' ? 'throwing' : 'up next'}` : team.won ? 'winner' : 'waiting')
  // Compact (phones, side by side): just the team avg and darts thrown, in a row too narrow for pages
  const stats = $derived([
    { label: 'Team avg', value: team.teamAvg, dim: false },
    { ...x01Darts(team), dim: false },
  ])
</script>

<section
  aria-label="{team.name}, {status}, {team.remaining} left"
  class="flex-1 min-w-0 min-h-0 box-border rounded-panel flex flex-col overflow-hidden @container
         {compact ? 'px-[14px] py-3 gap-2' : 'px-[26px] py-6 gap-[14px]'}
         {playerCard(team.active)}"
>
  <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
    <span
      class="inline-block max-w-full truncate h-[30px] px-3 box-border rounded-sm font-display font-bold text-[18px] tracking-wordmark uppercase
                 {team.active ? 'leading-[30px] bg-accent text-accent-fg' : 'leading-[26px] border-2 border-text text-text'}"
      >{ranked?.label ?? team.name}</span
    >
    {#if ranked?.rating != null}<TeamRatingChip rating={ranked.rating} />{/if}
    <span class="ml-auto flex items-center gap-3">
      {#if team.won}<PlayerPill kind="winner" small />{/if}
      {#if team.firstTo > 1 || !compact}<LegPips total={team.firstTo} won={team.legsWon} active={team.active} />{/if}
    </span>
  </div>

  <div class="flex flex-col gap-[6px]">
    {#each team.members as m (m.seat)}
      <TeamMemberRow member={m} seat={seats[m.seat] ?? null} who={who[m.seat]} rank={ranked?.ranks[m.seat] ?? null} {compact} />
    {/each}
  </div>

  {#if ranked && !compact}<TeamClockChips team={ranked} seat={team.members[0]?.seat ?? 0} up={team.active} />{/if}

  <div class="relative flex-1 min-h-0 flex flex-col {compact ? 'gap-2' : 'gap-[14px]'}">
    <span
      class="font-display font-bold leading-[0.8] tracking-score tabular-nums
                 {compact ? 'text-[min(22cqw,104px,9vh)]' : 'text-[min(220px,24vh)]'} {team.active ? 'text-text' : 'text-ink-3'}"
      ><RollingNumber {...x01Roll(team)} /></span
    >

    {#if !team.opened && !finish}
      <span class="text-[13px] label-caps text-text-muted">Needs to open</span>
    {:else if finish}
      <span class="flex items-baseline gap-[10px]">
        <span class="text-[12px] label-caps text-text-dim">{finish.label}</span>
        <span class="font-display font-bold leading-none text-ink-3 {compact ? 'text-[22px]' : 'text-[28px]'}">{finish.value}</span>
      </span>
    {/if}

    {#if compact}
      <div class="flex flex-wrap gap-x-[14px] gap-y-1">
        {#each stats as s (s.label)}
          <span class="flex flex-col gap-px">
            <span class="uppercase text-[10px] tracking-cta text-text-muted">{s.label}</span>
            <span
              class="font-display font-bold leading-none tabular-nums text-[22px] {s.dim
                ? 'text-text-muted'
                : team.active
                  ? 'text-text'
                  : 'text-ink-2'}">{s.value}</span
            >
          </span>
        {/each}
      </div>
    {:else}
      <PagedStats
        pages={x01Pages({ ...team, legAvg: team.teamAvg, avg: team.matchAvg })}
        active={team.active}
        class="[--stat-label:clamp(9px,3.3cqi,13px)] [--stat-value:clamp(26px,8cqi,44px)]"
      />
    {/if}

    {#if chalkboard}
      <Chalkboard
        visits={team.visits}
        marks={team.marks}
        current={team.current}
        currentMark={team.currentMark}
        active={team.active}
        label="Team chalkboard: who scored, and points left after each visit"
      />
    {/if}

    {#if overlay}
      <div class="absolute inset-0 rounded-lg bg-surface-panel/90 flex">{@render overlay()}</div>
    {/if}
  </div>
</section>
