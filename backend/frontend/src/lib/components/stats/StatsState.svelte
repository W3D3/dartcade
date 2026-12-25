<script lang="ts">
  // What a stats view shows when it has no numbers: nothing played yet (with a way to play), or a
  // failed load (with a retry). While they load it is StatsSkeleton.
  import type { Snippet } from 'svelte'
  import { ChartColumn, CircleAlert } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button'
  import EmptyState from '$lib/components/lobby/EmptyState.svelte'

  let {
    kind,
    title,
    text,
    action,
    onretry,
  }: {
    kind: 'empty' | 'error'
    title?: string
    text?: string
    /** Under an empty state's text: what to do next. */
    action?: Snippet
    onretry?: () => void
  } = $props()
</script>

{#if kind === 'empty'}
  <EmptyState title={title ?? 'No stats yet'} text={text ?? 'Play a game and your numbers show up here.'} actions={action}>
    {#snippet icon()}<ChartColumn size={24} />{/snippet}
  </EmptyState>
{:else}
  <div role="alert" class="card flex max-w-[480px] flex-col items-start gap-3 px-5 py-[18px]">
    <span class="flex items-center gap-2 text-[15px] font-semibold text-danger-text"
      ><CircleAlert size={18} />{title ?? "Couldn't load your stats"}</span
    >
    <p class="text-[14px] text-text-muted">{text ?? 'Check your connection and try again.'}</p>
    {#if onretry}<Button variant="outline" class="h-9" onclick={onretry}>Try again</Button>{/if}
  </div>
{/if}
