<!--
  The Audit log tab: every change to the schedule and the default rewards, newest first: when, who,
  what, which slot and which mission; a card per change below lg.
-->
<script lang="ts">
  import { createColumnHelper } from '@tanstack/svelte-table'
  import { DataTable, type Features } from '$lib/components/ui/data-table/index.js'
  import { auditLine, stamp, type AuditEntry, type PoolEntry } from '$lib/admin/missionSets'

  let { entries, pool }: { entries: AuditEntry[]; pool: PoolEntry[] } = $props()

  type Row = { at: string; admin: string; action: string; target: string; mission: string }
  const rows = $derived<Row[]>(entries.map(e => ({ at: e.at, admin: e.admin ?? 'A deleted account', ...auditLine(e, pool) })))

  const helper = createColumnHelper<Features, Row>()
  const columns = helper.columns([
    helper.accessor('at', { header: 'When', enableSorting: false, cell: info => stamp(info.getValue()) }),
    helper.accessor('admin', { header: 'Admin', enableSorting: false }),
    helper.accessor('action', { header: 'Change', enableSorting: false }),
    helper.accessor('target', { header: 'Slot', enableSorting: false, cell: info => info.getValue() || '—' }),
    helper.accessor('mission', { header: 'Mission', enableSorting: false, cell: info => info.getValue() || '—' }),
  ])
</script>

{#snippet narrowRow(r: Row)}
  <span class="flex w-full flex-col gap-0.5 p-3">
    <span class="flex w-full items-baseline gap-2">
      <span class="min-w-0 flex-1 font-semibold">{r.admin} · {r.action}</span>
      <span class="flex-none text-caption text-text-dim">{stamp(r.at)}</span>
    </span>
    {#if r.target || r.mission}<span class="text-small text-text-muted">{[r.target, r.mission].filter(Boolean).join(' · ')}</span>{/if}
  </span>
{/snippet}

{#snippet emptyState()}
  Nothing changed yet.
{/snippet}

<section class="flex flex-col gap-3" aria-labelledby="audit-title">
  <h2 id="audit-title" class="text-body-lg font-semibold">Changes, newest first</h2>
  <DataTable data={rows} {columns} {emptyState} {narrowRow} />
</section>
