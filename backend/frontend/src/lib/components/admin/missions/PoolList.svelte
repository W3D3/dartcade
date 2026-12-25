<!--
  The missions the schedule may use, beside the calendar (Admin-Missions artboard's Mission pool):
  search, a difficulty filter, and a row per mission with when it was last used, its difficulty and
  who made it. A row drags onto a calendar slot to schedule it there; the slot dialog's picker is the
  way that needs no mouse.
-->
<script lang="ts">
  import { Chip } from '$lib/components/ui/chip/index.js'
  import SearchInput from '$lib/components/ui/input/search-input.svelte'
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import { DIFFICULTY_LABEL, DIFFICULTY_TONE } from '$lib/missions/view'
  import { DRAG_MISSION, SET_DIFFICULTIES, usedLine, type PoolEntry, type SetDifficulty } from '$lib/admin/missionSets'
  import { plural } from '$shared/plural'

  let { pool }: { pool: PoolEntry[] } = $props()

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
  <p class="text-caption text-text-dim">Drag a mission onto a slot to schedule it.</p>
  <ul class="flex max-h-[420px] flex-col gap-1.5 overflow-y-auto">
    {#each shown as e (e.card.id)}
      {@const used = usedLine(e, null)}
      <li
        draggable="true"
        class="flex w-full cursor-grab items-center gap-3 rounded-xl border border-surface-paused bg-surface-1 px-3 py-2 hover:border-line-chip"
        ondragstart={ev => ev.dataTransfer?.setData(DRAG_MISSION, e.card.id)}
      >
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate text-label font-semibold">{e.card.mission.name}</span>
          <span class="truncate text-caption text-text-dim">{used.text} · {byLine(e)}</span>
        </span>
        <MissionPill label={DIFFICULTY_LABEL[e.card.mission.difficulty]} tone={DIFFICULTY_TONE[e.card.mission.difficulty]} />
      </li>
    {:else}
      <li class="rounded-xl border border-dashed border-line-dashed px-4 py-5 text-center text-small text-text-muted">
        No mission fits. Official missions and everyone’s saved ones show here.
      </li>
    {/each}
  </ul>
</section>
