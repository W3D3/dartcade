<script lang="ts">
  // What the board's bridge last reported about itself and its Board Manager (kept while it is offline),
  // and a Copy button for a bug report. Loaded once each time the Diagnostics card opens.
  import { api, type Board } from '$lib/api'
  import { Check, Copy } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { createCopy } from '$lib/clipboard.svelte'
  import { diagnosticsLines, diagnosticsText } from '$shared/boardDiagnostics.js'
  import type { components } from '$lib/api/schema'

  let { board }: { board: Board } = $props()

  let report = $state<components['schemas']['BoardDiagnostics'] | null>(null)
  const copy = createCopy()

  $effect(() => {
    const id = board.id
    let cancelled = false
    api
      .GET('/api/boards/{id}/diagnostics', { params: { path: { id } } })
      .then(({ data }) => {
        if (!cancelled) report = data ?? null
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  })

  const reported = $derived(report?.receivedAt ? new Date(report.receivedAt).toLocaleString() : null)
</script>

<div class="flex flex-col gap-3" data-testid="bridge-diagnostics">
  <div class="flex items-center justify-between gap-3">
    <span class="text-sm font-semibold text-text">Bridge and Board Manager</span>
    {#if report}
      <Button
        variant="outline"
        onclick={() => report && copy.copy(diagnosticsText(board.name, report.diagnostics ?? null, report.receivedAt, report.online))}
      >
        {#if copy.state === 'copied'}<Check size={16} aria-hidden="true" />Copied{:else}<Copy size={16} aria-hidden="true" />Copy
          diagnostics{/if}
      </Button>
    {/if}
  </div>
  {#if report?.diagnostics}
    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
      {#each diagnosticsLines(report.diagnostics) as [label, value] (label)}
        <dt class="text-text-muted whitespace-nowrap">{label}</dt>
        <dd class="text-text wrap-break-word min-w-0">{value}</dd>
      {/each}
      <dt class="text-text-muted whitespace-nowrap">Reported</dt>
      <dd class="text-text">{reported}{report.online ? '' : ' (offline now)'}</dd>
    </dl>
  {:else if report}
    <p class="text-sm leading-[1.45] text-text-muted">
      No report from this board's bridge yet: an older bridge sends none. Update the bridge to see it here.
    </p>
  {/if}
</div>
