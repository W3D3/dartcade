<!--
  The Results tab: every slot of the last eight weeks, newest first, with its mission, how many played
  it, how many cleared and their average time; a card per slot below lg.
-->
<script lang="ts">
  import { createColumnHelper, renderSnippet, type SortingState } from '@tanstack/svelte-table'
  import { DataTable, type Features } from '$lib/components/ui/data-table/index.js'
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import { DIFFICULTY_LABEL, DIFFICULTY_TONE, fmtClock } from '$lib/missions/view'
  import { PERIOD_LABEL, SET_DIFFICULTIES, clearedLine, shortDate, type AdminSlot } from '$lib/admin/missionSets'

  let { slots }: { slots: AdminSlot[] } = $props()

  let sorting = $state<SortingState>([{ id: 'slot', desc: true }])
  const avg = (s: AdminSlot) => (s.avgTimeMs === null ? '—' : fmtClock(s.avgTimeMs))

  const helper = createColumnHelper<Features, AdminSlot>()
  const columns = helper.columns([
    // Newest first, and within a day the dailies Easy to Hard before the weekly ones
    helper.accessor(s => `${s.startsOn}:${s.period === 'daily' ? 1 : 0}:${2 - SET_DIFFICULTIES.indexOf(s.difficulty)}`, {
      id: 'slot',
      header: 'Slot',
      cell: info => renderSnippet(slotCell, info.row.original),
    }),
    helper.accessor(s => s.mission?.mission.name ?? '', { id: 'mission', header: 'Mission', cell: info => info.getValue() || '—' }),
    helper.accessor('players', { header: 'Players' }),
    helper.accessor(s => (s.players > 0 ? s.clears / s.players : -1), {
      id: 'cleared',
      header: 'Cleared',
      cell: info => clearedLine(info.row.original) ?? '—',
    }),
    helper.accessor(s => s.avgTimeMs ?? Infinity, { id: 'avg', header: 'Avg time', cell: info => avg(info.row.original) }),
  ])
</script>

{#snippet slotCell(s: AdminSlot)}
  <span class="flex items-center gap-2 whitespace-nowrap">
    <MissionPill label={DIFFICULTY_LABEL[s.difficulty]} tone={DIFFICULTY_TONE[s.difficulty]} />{PERIOD_LABEL[s.period]} · {shortDate(
      s.startsOn,
    )}
  </span>
{/snippet}

{#snippet narrowRow(s: AdminSlot)}
  <span class="flex w-full flex-col gap-1 p-3">
    {@render slotCell(s)}
    <span class="font-semibold">{s.mission?.mission.name ?? 'No mission'}</span>
    <span class="flex flex-wrap gap-x-3 text-small text-text-muted">
      <span>{s.players} players</span><span>{clearedLine(s) ?? 'nobody cleared yet'}</span><span>{avg(s)} avg</span>
    </span>
  </span>
{/snippet}

{#snippet emptyState()}
  No slots in the last eight weeks.
{/snippet}

<section class="flex flex-col gap-3" aria-labelledby="results-title">
  <div class="flex flex-wrap items-baseline justify-between gap-2">
    <h2 id="results-title" class="text-body-lg font-semibold">The last eight weeks</h2>
    <span class="text-small text-text-muted">{slots.length} slots</span>
  </div>
  <DataTable data={slots} {columns} bind:sorting {emptyState} {narrowRow} />
</section>
