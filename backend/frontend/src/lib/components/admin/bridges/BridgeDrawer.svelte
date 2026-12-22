<script lang="ts">
  // One bridge in full, read only: what it is and runs, its update, and its last diagnostics with the
  // Boards page's lines and Copy. No Update button: updating a bridge is its owner's, on the Boards page.
  import { Check, Copy } from '@lucide/svelte'
  import { Modal } from '$lib/components/ui/modal/index.js'
  import { Button } from '$lib/components/ui/button/index.js'
  import { createCopy } from '$lib/clipboard.svelte'
  import { hrefs } from '$lib/routes'
  import { CLOCK_SKEW_WARN_S, clockText, diagnosticsLines, diagnosticsText } from '$shared/boardDiagnostics.js'
  import { CAMERA_LABELS, channelLabel, osLabel, osKey, seenText, sourceKey, sourceLabel, type AdminBridge } from '$lib/admin/bridges'

  let { bridge, now, onclose }: { bridge: AdminBridge; now: Date; onclose: () => void } = $props()

  const copy = createCopy()
  const at = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—')
  const rows = $derived.by(() => {
    const b = bridge
    const rows: [string, string][] = [
      ['Status', b.online ? 'Online' : `Offline, last seen ${seenText(b, now)}${b.seenAt ? ` (${at(b.seenAt)})` : ''}`],
      ['Version', b.version ?? 'Unknown'],
      ['Update', b.update ? `${b.update} available${b.online && !b.updatable ? " (it can't update itself)" : ''}` : 'Up to date'],
      ['Channel', channelLabel(b.channel)],
      ['Protocol level', b.level === null ? 'Unknown' : String(b.level)],
      ['Detection', sourceLabel(sourceKey(b))],
      ['Machine', osLabel(osKey(b)) + (b.runMode ? `, ${b.runMode}` : '') + (b.container ? ' in a container' : '')],
    ]
    if (b.camera) rows.push(['Cameras', CAMERA_LABELS[b.camera]])
    const u = b.updateStatus
    if (u) rows.push(['Last update', `${u.version}: ${u.phase}${u.error ? ` (${u.error})` : ''}`])
    rows.push(['Paired', at(b.createdAt)])
    return rows
  })
  const skew = $derived(bridge.clockSkewS)
</script>

<Modal {onclose} title={bridge.name} subtitle="Bridge of {bridge.owner.name}" widthClass="max-w-2xl" dismissOnBackdrop>
  <div class="flex flex-col gap-5" data-testid="bridge-drawer">
    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
      <dt class="text-text-muted whitespace-nowrap">Owner</dt>
      <dd><a href={hrefs.profile(bridge.owner.id)}>{bridge.owner.name}</a></dd>
      {#each rows as [label, value] (label)}
        <dt class="text-text-muted whitespace-nowrap">{label}</dt>
        <dd class="min-w-0 wrap-break-word text-text">{value}</dd>
      {/each}
    </dl>

    <section class="flex flex-col gap-3" aria-labelledby="bridge-diag-title">
      <div class="flex items-center justify-between gap-3">
        <h3 id="bridge-diag-title" class="text-sm font-semibold">Last diagnostics</h3>
        {#if bridge.diagnostics}
          <Button
            variant="outline"
            onclick={() => copy.copy(diagnosticsText(bridge.name, bridge.diagnostics, bridge.diagnosticsAt, bridge.online))}
          >
            {#if copy.state === 'copied'}<Check size={16} aria-hidden="true" />Copied{:else}<Copy size={16} aria-hidden="true" />Copy
              diagnostics{/if}
          </Button>
        {/if}
      </div>
      {#if skew !== null && Math.abs(skew) > CLOCK_SKEW_WARN_S}
        <p class="text-sm text-warn" role="status">Its clock is {clockText(skew)}.</p>
      {/if}
      {#if bridge.diagnostics}
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {#each diagnosticsLines(bridge.diagnostics, bridge.diagnosticsAt ? new Date(bridge.diagnosticsAt) : null) as [label, value] (label)}
            <dt class="text-text-muted whitespace-nowrap">{label}</dt>
            <dd class="min-w-0 wrap-break-word text-text">{value}</dd>
          {/each}
          <dt class="text-text-muted whitespace-nowrap">Reported</dt>
          <dd class="text-text">{at(bridge.diagnosticsAt)}</dd>
        </dl>
      {:else}
        <p class="text-sm text-text-muted">No diagnostics from this bridge: it never connected, or it is older than 0.20 and sends none.</p>
      {/if}
    </section>
  </div>
</Modal>
