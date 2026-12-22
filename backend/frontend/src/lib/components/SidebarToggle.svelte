<script lang="ts">
  // Desktop only: folds the side nav to the tablet's icon rail and back. It sits on the nav's edge,
  // outside both navs, so it keeps focus while they swap.
  import { Tooltip } from 'bits-ui'
  import { ChevronsLeft, ChevronsRight } from '@lucide/svelte'
  import { sidebarCollapsed } from '$lib/sidebar'

  const label = $derived($sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar')
</script>

<Tooltip.Provider>
  <Tooltip.Root delayDuration={300}>
    <Tooltip.Trigger
      type="button"
      aria-label={label}
      aria-expanded={!$sidebarCollapsed}
      onclick={() => sidebarCollapsed.update(on => !on)}
      class="absolute top-[30px] left-[calc(var(--nav-w)-12px)] z-30 hidden xl:flex size-6 items-center justify-center rounded-full
             border border-line-3 bg-surface-1 text-text-muted cursor-pointer hover:text-text
             transition-[left] duration-200 ease-out motion-reduce:transition-none"
    >
      {#if $sidebarCollapsed}<ChevronsRight size={14} strokeWidth={2} />{:else}<ChevronsLeft size={14} strokeWidth={2} />{/if}
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content
        side="right"
        sideOffset={8}
        class="z-60 px-3 py-2 rounded-sm text-small text-text bg-[#1e211b] border border-line-3 shadow-tooltip">{label}</Tooltip.Content
      >
    </Tooltip.Portal>
  </Tooltip.Root>
</Tooltip.Provider>
