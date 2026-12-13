<script lang="ts">
  // "Match shared" (Chat board): a shared game's result from its sharer's side, or one of its legs
  // with the winner's numbers and darts, made when it was shared; opens the game's details (on that leg).
  import { Target, Trophy } from '@lucide/svelte'
  import type { ChatMessage } from '$lib/api'
  import { shareCard } from '$lib/chat/view'
  import MutedBoard from '$lib/components/details/MutedBoard.svelte'
  import { clampToView, toBoardPx } from '$lib/details/heatmap'
  import { hrefs } from '$lib/routes'

  let { data, sharedByMe, when }: { data: NonNullable<ChatMessage['data']>; sharedByMe: boolean; when: string } = $props()

  const preview = $derived(data.preview)
  const card = $derived(preview ? shareCard(preview, sharedByMe) : null)
  const gone = $derived(data.status === 'gone' || !data.gameId || !card)
  const dots = $derived(preview?.leg?.coords.map(c => clampToView(toBoardPx(c))) ?? [])
</script>

<svelte:element
  this={gone ? 'div' : 'a'}
  href={gone ? undefined : hrefs.history(data.gameId, data.leg)}
  class="flex flex-col gap-2 py-3 px-[14px] w-full max-w-[320px] box-border rounded-[16px_16px_6px_16px] bg-surface-1 border border-line text-text no-underline
   {gone ? '' : 'hover:text-text hover:bg-surface-row'}"
>
  <span class="flex items-center gap-2 text-micro font-bold tracking-[.12em] uppercase text-text-muted">
    {#if card?.leg}<Target size={14} strokeWidth={2} />Leg shared{:else}<Trophy size={14} strokeWidth={2} />Match shared{/if}<span
      class="ml-auto font-medium tracking-normal normal-case text-text-dim">{when}</span
    >
  </span>
  {#if card && !gone}
    <span class="grid grid-cols-[1fr_auto_1fr] items-center gap-[10px]">
      <span class="text-body font-semibold truncate">{card.left.name}</span>
      <span class="font-display font-bold text-card-title leading-none"
        ><span class={card.left.won ? 'text-accent' : ''}>{card.left.score}</span>{#if card.right}<span class="text-line-strong">
            –
          </span><span class={card.right.won ? 'text-accent' : ''}>{card.right.score}</span>{/if}</span
      >
      <span class="text-body font-semibold text-right truncate text-ink-2">{card.right?.name ?? ''}</span>
    </span>
    {#if card.leg}
      <span class="flex items-center gap-3">
        {#if dots.length > 0}
          <MutedBoard label="Where the leg's winning darts landed" class="size-20 shrink-0">
            {#each dots as d, i (i)}<circle
                cx={d.x}
                cy={d.y}
                r="9"
                fill="var(--color-accent)"
                stroke="var(--color-bg-deep)"
                stroke-width="3"
              />{/each}
          </MutedBoard>
        {/if}
        <span class="flex flex-col gap-[2px] min-w-0">
          <span class="text-label font-semibold">{card.leg.title}</span>
          <span class="text-caption text-text-muted">{card.leg.numbers}</span>
        </span>
      </span>
    {/if}
    <span class="flex justify-between gap-2 text-caption text-text-dim"
      ><span class="truncate">{card.line}</span><span class="text-accent shrink-0">Details ›</span></span
    >
    {#if data.status === 'invalidated'}<span class="text-caption text-warn">A moderator invalidated this game since.</span>{/if}
  {:else}
    <span class="text-small text-text-muted">This game is no longer available.</span>
  {/if}
</svelte:element>
