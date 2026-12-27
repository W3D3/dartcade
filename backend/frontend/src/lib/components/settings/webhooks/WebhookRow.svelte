<!-- One webhook on the Webhooks list: its name, trigger in words, where it's sent from, its state, the
     switch and the menu (Edit, Duplicate, Delete). -->
<script lang="ts">
  import { DropdownMenu } from 'bits-ui'
  import { Ellipsis, Globe, House } from '@lucide/svelte'
  import { Switch } from '$lib/components/ui/switch'
  import { buttonVariants } from '$lib/components/ui/button/index.js'
  import { cn } from '$lib/utils.js'
  import { stateLine, summary, type Webhook, type WebhookBoard } from '$lib/webhooks/model'

  let {
    webhook,
    board,
    ontoggle,
    onedit,
    onduplicate,
    ondelete,
  }: {
    webhook: Webhook
    board: WebhookBoard | null
    ontoggle: (on: boolean) => void
    onedit: () => void
    onduplicate: () => void
    ondelete: () => void
  } = $props()

  const state = $derived(stateLine(webhook, board))
  const ITEM = 'flex h-10 cursor-pointer items-center rounded-sm px-[10px] text-label outline-none data-highlighted:bg-surface-paused'
</script>

<li class="flex items-center gap-3 py-3 border-b border-line-2 last:border-b-0">
  <button
    type="button"
    class="flex flex-col gap-1 flex-1 min-w-0 text-left cursor-pointer bg-transparent border-0 p-0 text-text"
    onclick={onedit}
  >
    <span class="text-body font-semibold truncate">{webhook.name}</span>
    <span class="text-small text-text-dim truncate">{summary(webhook)}</span>
    <span class="flex flex-wrap items-center gap-x-3 gap-y-1 text-small">
      <span class="inline-flex items-center gap-1 text-text-muted">
        {#if webhook.target === 'remote'}<Globe size={14} aria-hidden="true" />Remote{:else}<House size={14} aria-hidden="true" />Local · {board?.name ??
            'no board'}{/if}
      </span>
      <span
        class={state.tone === 'bad' ? 'text-live-text' : state.tone === 'ok' ? 'text-accent' : 'text-text-dim'}
        data-testid="webhook-state">{state.text}</span
      >
    </span>
  </button>
  <Switch checked={webhook.enabled} onCheckedChange={ontoggle} aria-label="Send {webhook.name}" />
  <DropdownMenu.Root>
    <DropdownMenu.Trigger class={cn(buttonVariants({ variant: 'quiet', size: 'icon-sm' }))} aria-label="More for {webhook.name}"
      ><Ellipsis size={16} /></DropdownMenu.Trigger
    >
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align="end"
        sideOffset={6}
        class="z-60 flex min-w-[160px] flex-col gap-[2px] rounded-xl border border-line-popover bg-surface-hover p-[6px] [box-shadow:0_18px_44px_rgba(0,0,0,0.55)] outline-none"
      >
        <DropdownMenu.Item class={ITEM} onSelect={onedit}>Edit</DropdownMenu.Item>
        <DropdownMenu.Item class={ITEM} onSelect={onduplicate}>Duplicate</DropdownMenu.Item>
        <DropdownMenu.Separator class="my-1 h-px bg-line-2" />
        <DropdownMenu.Item class="{ITEM} text-danger-text" onSelect={ondelete}>Delete</DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
</li>
