<script lang="ts">
  // The maintenance banner as drawn: the global banner (MaintenanceBanner) and the admin page's preview.
  import { Info, TriangleAlert, X } from '@lucide/svelte'
  import type { BannerState } from '$lib/maintenance'

  let { state, ondismiss }: { state: BannerState; ondismiss?: () => void } = $props()
  const warning = $derived(state.notice.tone === 'warning')
</script>

<!-- role=status is polite; the ticking countdown sits outside it so it isn't read out every 15 s -->
<div
  class="shrink-0 flex items-start gap-3 px-4 py-2 border-b text-small {warning
    ? 'bg-warn-soft border-warn-line text-warn'
    : 'bg-surface-1 border-line text-text'}"
  data-testid="maintenance-banner"
>
  <span class="mt-[2px] shrink-0 {warning ? '' : 'text-accent'}" aria-hidden="true">
    {#if warning}<TriangleAlert size={16} />{:else}<Info size={16} />{/if}
  </span>
  <div class="min-w-0 flex-1 flex flex-col gap-[2px]">
    <p role="status" class="font-semibold wrap-break-word">{state.notice.message}</p>
    {#if state.window || state.status}
      <p class={warning ? '' : 'text-text-muted'}>
        {#if state.window}{state.window}{/if}{#if state.window && state.status}<span> · </span>{/if}{#if state.status}<span
            class="font-semibold tabular-nums">{state.status}</span
          >{/if}
      </p>
    {/if}
  </div>
  {#if state.dismissible && ondismiss}
    <button
      type="button"
      onclick={ondismiss}
      aria-label="Dismiss the maintenance notice"
      class="shrink-0 -my-1 -mr-2 size-8 inline-flex items-center justify-center rounded-sm cursor-pointer hover:bg-surface-active"
    >
      <X size={16} />
    </button>
  {/if}
</div>
