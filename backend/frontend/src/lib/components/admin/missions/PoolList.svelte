<!--
  The missions the schedule may use (Admin-Missions artboard's Mission pool): search, a difficulty
  filter, and a row per mission with when it was last used ("too recent" for the selected slot), its
  difficulty, and who made it. A row drags onto the calendar; while a slot waits for a pick, a click
  schedules it there. `full` is the Mission pool tab's table with each mission's numbers.
-->
<script lang="ts">
  import { Chip } from '$lib/components/ui/chip/index.js'
  import SearchInput from '$lib/components/ui/input/search-input.svelte'
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import { DIFFICULTY_LABEL, DIFFICULTY_TONE, fmtClock } from '$lib/missions/view'
  import {
    DRAG_MISSION,
    SET_DIFFICULTIES,
    percent,
    usedLine,
    type PoolEntry,
    type SetDifficulty,
    type SlotKey,
  } from '$lib/admin/missionSets'
  import { plural } from '$shared/plural'

  let {
    pool,
    slot,
    picking,
    full = false,
    onpick,
  }: {
    pool: PoolEntry[]
    /** The selected slot: rows too recent for it are marked. */
    slot: SlotKey | null
    picking: boolean
    full?: boolean
    onpick: (missionId: string) => void
  } = $props()

  let query = $state('')
  let difficulty = $state<SetDifficulty | null>(null)
  const shown = $derived(
    pool.filter(
      e =>
        (difficulty === null || e.card.mission.difficulty === difficulty) &&
        e.card.mission.name.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  )
  const byLine = (e: PoolEntry) => (e.card.official ? 'official' : `community · ${plural(e.card.plays, 'play')}`)
</script>

<section class="flex flex-col gap-3 rounded-card border border-line bg-surface-panel p-[18px]" aria-label="Mission pool">
  <div class="flex items-center gap-2">
    <h2 class="type-cta font-bold leading-none">Mission pool</h2>
    <span class="text-caption text-text-dim">{pool.length} ready</span>
  </div>
  <SearchInput bind:value={query} label="Search missions" />
  <div class="flex flex-wrap gap-1.5" role="group" aria-label="Difficulty">
    <Chip variant="plain" selected={difficulty === null} onclick={() => (difficulty = null)}>All</Chip>
    {#each SET_DIFFICULTIES as d (d)}
      <Chip variant="plain" selected={difficulty === d} onclick={() => (difficulty = d)}>{DIFFICULTY_LABEL[d]}</Chip>
    {/each}
  </div>
  {#if picking}<p class="text-caption text-accent">Click a mission to schedule it in the selected slot.</p>{/if}
  <ul class="flex flex-col gap-1.5 {full ? '' : 'max-h-[420px] overflow-y-auto'}">
    {#each shown as e (e.card.id)}
      {@const used = usedLine(e, slot)}
      <li>
        <button
          type="button"
          draggable="true"
          class="flex w-full items-center gap-3 rounded-xl border border-surface-paused bg-surface-1 px-3 py-2 text-left
                 {picking ? 'cursor-pointer hover:border-accent-line-strong' : 'cursor-grab'} {used.tooRecent ? 'opacity-60' : ''}"
          ondragstart={ev => ev.dataTransfer?.setData(DRAG_MISSION, e.card.id)}
          onclick={() => picking && onpick(e.card.id)}
          aria-label="{e.card.mission.name}, {DIFFICULTY_LABEL[e.card.mission.difficulty]}, {used.text}"
        >
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-label font-semibold">{e.card.mission.name}</span>
            <span class="truncate text-caption {used.tooRecent ? 'text-live-text' : 'text-text-dim'}">{used.text} · {byLine(e)}</span>
          </span>
          {#if full}
            <span class="hidden w-20 flex-col items-end text-caption md:flex"
              ><span class="text-text-dim">Clear rate</span><span class="font-semibold">{percent(e.clearRate)}</span></span
            >
            <span class="hidden w-20 flex-col items-end text-caption md:flex"
              ><span class="text-text-dim">Avg time</span><span class="font-semibold"
                >{e.avgTimeMs === null ? '—' : fmtClock(e.avgTimeMs)}</span
              ></span
            >
            <span class="hidden w-16 flex-col items-end text-caption md:flex"
              ><span class="text-text-dim">Plays</span><span class="font-semibold">{e.games}</span></span
            >
          {/if}
          <MissionPill label={DIFFICULTY_LABEL[e.card.mission.difficulty]} tone={DIFFICULTY_TONE[e.card.mission.difficulty]} />
        </button>
      </li>
    {:else}
      <li class="rounded-xl border border-dashed border-line-dashed px-4 py-5 text-center text-small text-text-muted">
        No mission fits. Official missions and everyone’s saved ones show here.
      </li>
    {/each}
  </ul>
</section>
