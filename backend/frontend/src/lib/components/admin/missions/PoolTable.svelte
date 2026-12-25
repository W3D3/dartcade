<!--
  The Mission pool tab: every mission the schedule may use (official ones and everyone's saved, not
  hidden ones), with how it went so far and when it was last scheduled, searchable and filtered by
  difficulty. A row opens the mission in the builder; a card per mission below lg.
-->
<script lang="ts">
  import { createColumnHelper, renderSnippet, type SortingState } from '@tanstack/svelte-table'
  import { DataTable, type Features } from '$lib/components/ui/data-table/index.js'
  import { SearchInput } from '$lib/components/ui/input/index.js'
  import { Select } from '$lib/components/ui/select/index.js'
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import { DIFFICULTIES, DIFFICULTY_LABEL, DIFFICULTY_TONE, fmtClock } from '$lib/missions/view'
  import { SET_DIFFICULTIES, percent, usedLine, type PoolEntry } from '$lib/admin/missionSets'
  import { hrefs } from '$lib/routes'

  let { pool }: { pool: PoolEntry[] } = $props()

  let query = $state('')
  let difficulty = $state('')
  let sorting = $state<SortingState>([{ id: 'used', desc: true }])
  const shown = $derived(
    pool.filter(
      e =>
        (difficulty === '' || e.card.mission.difficulty === difficulty) &&
        e.card.mission.name.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  )
  const byLine = (e: PoolEntry) => (e.card.official ? 'Official' : (e.card.author?.name ?? 'A player'))
  const avg = (e: PoolEntry) => (e.avgTimeMs === null ? '—' : fmtClock(e.avgTimeMs))

  const helper = createColumnHelper<Features, PoolEntry>()
  const columns = helper.columns([
    helper.accessor(e => e.card.mission.name, { id: 'name', header: 'Mission', cell: info => renderSnippet(nameCell, info.row.original) }),
    helper.accessor(e => DIFFICULTIES.indexOf(e.card.mission.difficulty), {
      id: 'difficulty',
      header: 'Difficulty',
      cell: info => renderSnippet(difficultyCell, info.row.original),
    }),
    helper.accessor(e => e.dates.at(-1) ?? '', {
      id: 'used',
      header: 'Last scheduled',
      cell: info => usedLine(info.row.original, null).text,
    }),
    helper.accessor(e => e.clearRate ?? -1, { id: 'rate', header: 'Clear rate', cell: info => percent(info.row.original.clearRate) }),
    helper.accessor(e => e.avgTimeMs ?? Infinity, { id: 'avg', header: 'Avg time', cell: info => avg(info.row.original) }),
    helper.accessor('games', { header: 'Plays' }),
  ])
</script>

{#snippet nameCell(e: PoolEntry)}
  <span class="flex min-w-0 flex-col">
    <span class="font-semibold">{e.card.mission.name}</span>
    <span class="text-caption text-text-muted">{byLine(e)}</span>
  </span>
{/snippet}

{#snippet difficultyCell(e: PoolEntry)}
  <MissionPill label={DIFFICULTY_LABEL[e.card.mission.difficulty]} tone={DIFFICULTY_TONE[e.card.mission.difficulty]} />
{/snippet}

{#snippet narrowRow(e: PoolEntry)}
  <span class="flex w-full flex-col gap-1 p-3">
    <span class="flex w-full items-center gap-2">
      <span class="min-w-0 flex-1 font-semibold">{e.card.mission.name}</span>
      {@render difficultyCell(e)}
    </span>
    <span class="flex flex-wrap gap-x-3 gap-y-1 text-small text-text-muted">
      <span>{byLine(e)}</span>
      <span>{usedLine(e, null).text}</span>
      <span>{percent(e.clearRate)} cleared</span>
      <span>{avg(e)} avg</span>
      <span>{e.games} plays</span>
    </span>
  </span>
{/snippet}

{#snippet emptyState()}
  {pool.length === 0
    ? 'No mission is ready yet. Official missions and everyone’s saved ones show here.'
    : 'No mission matches these filters.'}
{/snippet}

<section class="flex flex-col gap-3" aria-labelledby="pool-title">
  <div class="flex flex-wrap items-baseline justify-between gap-2">
    <h2 id="pool-title" class="text-body-lg font-semibold">Missions ready to schedule</h2>
    <span class="text-small text-text-muted">{shown.length} of {pool.length}</span>
  </div>
  <div class="flex flex-wrap items-center gap-2">
    <SearchInput bind:value={query} label="Search missions" class="w-full sm:max-w-[260px]" />
    <Select
      label="Difficulty"
      value={difficulty}
      options={[{ value: '', label: 'Every difficulty' }, ...SET_DIFFICULTIES.map(d => ({ value: d, label: DIFFICULTY_LABEL[d] }))]}
      onchange={(v: string) => (difficulty = v)}
    />
  </div>
  <DataTable
    data={shown}
    {columns}
    bind:sorting
    {emptyState}
    {narrowRow}
    rowHref={(e: PoolEntry) => hrefs.missionEdit(e.card.id)}
    rowLabel={(e: PoolEntry) => `Open ${e.card.mission.name} in the builder`}
  />
</section>
