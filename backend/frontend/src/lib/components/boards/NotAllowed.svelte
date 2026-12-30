<script lang="ts">
  // A control the viewer may not use, kept in place but off: hovering, focusing or tapping it says why
  // (`reason`). `children` gets the trigger's props to spread on its button, which stays focusable
  // (aria-disabled, never `disabled`, so the tooltip still gets its pointer and focus events).
  import { Tooltip } from 'bits-ui'
  import type { Snippet } from 'svelte'

  let { reason, children }: { reason: string; children: Snippet<[Record<string, unknown>]> } = $props()
</script>

<Tooltip.Provider>
  <Tooltip.Root delayDuration={200}>
    <Tooltip.Trigger>
      {#snippet child({ props }: { props: Record<string, unknown> })}
        {@render children({
          ...props,
          'aria-disabled': 'true',
          onclick: (e: MouseEvent) => e.preventDefault(),
        })}
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content
        side="top"
        sideOffset={8}
        collisionPadding={8}
        class="z-60 w-[220px] px-3 py-2 rounded-sm text-small leading-[1.45] text-text
               bg-[#1e211b] border border-line-3 shadow-tooltip pointer-events-none whitespace-normal"
      >
        {reason}
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
</Tooltip.Provider>
