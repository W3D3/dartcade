<!-- The editor's Log tab: the webhook's last deliveries, newest first, with what came back. -->
<script lang="ts">
  import { onMount } from 'svelte'
  import { RefreshCw } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import { isEventKind, WEBHOOK_EVENTS } from '$shared/webhooks/events.js'
  import { ago, listDeliveries, type Delivery } from '$lib/webhooks/model'

  let { id }: { id: string } = $props()

  let rows: Delivery[] | null = $state(null)
  const load = async () => {
    rows = await listDeliveries(id)
  }
  onMount(load)

  const eventName = (e: string) => (isEventKind(e) ? WEBHOOK_EVENTS[e].label : e)
</script>

<div class="flex flex-col gap-3">
  <div class="flex items-center justify-between">
    <p class="text-small text-text-dim">The last 50 sends. Header values and the address’s secret parts show as •••.</p>
    <Button variant="quiet" size="icon-sm" aria-label="Reload the log" onclick={load}><RefreshCw size={16} /></Button>
  </div>
  {#if rows === null}
    <LoadingBlock label="Loading the log" rows={3} />
  {:else if rows.length === 0}
    <p class="text-body text-text-dim">Nothing sent yet. Send test, or play a game.</p>
  {:else}
    <ul class="p-0 flex flex-col" data-testid="webhook-log">
      {#each rows as d (d.id)}
        <li class="flex flex-col gap-1 py-2 border-b border-line-2 last:border-b-0">
          <div class="flex items-center gap-2 text-small">
            <span class="size-2 rounded-full {d.ok ? 'bg-accent' : 'bg-live'}" aria-hidden="true"></span>
            <span class="font-semibold">{d.ok ? d.status : (d.error ?? 'Failed')}</span>
            <span class="text-text-dim">{eventName(d.event)}{d.test ? ' · test' : ''}</span>
            <span class="ml-auto text-text-dim whitespace-nowrap"
              >{d.durationMs} ms ·
              <time datetime={d.at} title={new Date(d.at).toLocaleString()}>{ago(new Date(d.at).getTime())}</time></span
            >
          </div>
          {#if d.excerpt}<pre class="pl-4 font-mono text-caption/normal whitespace-pre-wrap break-all text-text-dim">{d.excerpt}</pre>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>
