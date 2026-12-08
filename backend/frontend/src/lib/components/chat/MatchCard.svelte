<script lang="ts">
  // "Match shared" (Chat board): a finished game's result, from the sharer's side, opening its details.
  import { Trophy } from '@lucide/svelte'
  import { api, type GameSummary } from '$lib/api'
  import { matchCard } from '$lib/chat/view'
  import { hrefs } from '$lib/routes'
  import { gameTitle } from '$shared/gameNames'

  let { gameId, senderId, myId, when }: { gameId: string; senderId: string; myId: string; when: string } = $props()

  let game = $state<GameSummary | null>(null)
  let failed = $state(false)
  $effect(() => {
    api
      .GET('/api/games/{id}', { params: { path: { id: gameId } } })
      .then(({ data }) => {
        if (data) game = data.game
        else failed = true
      })
      .catch(() => (failed = true))
  })
  const card = $derived(game ? matchCard(game, senderId, myId, gameTitle(game.mode)) : null)
</script>

<a
  href={hrefs.history(gameId)}
  class="flex flex-col gap-2 py-3 px-[14px] w-full max-w-[320px] box-border rounded-[16px_16px_6px_16px] bg-surface-1 border border-line text-text no-underline hover:text-text hover:bg-surface-row"
>
  <span class="flex items-center gap-2 text-micro font-bold tracking-[.12em] uppercase text-text-muted">
    <Trophy size={14} strokeWidth={2} />Match shared<span class="ml-auto font-medium tracking-normal normal-case text-text-dim">{when}</span
    >
  </span>
  {#if card}
    <span class="grid grid-cols-[1fr_auto_1fr] items-center gap-[10px]">
      <span class="text-body font-semibold truncate">{card.left.name}</span>
      <span class="font-display font-bold text-card-title leading-none"
        ><span class={card.left.won ? 'text-accent' : ''}>{card.left.score}</span>{#if card.right}<span class="text-line-strong">
            –
          </span><span class={card.right.won ? 'text-accent' : ''}>{card.right.score}</span>{/if}</span
      >
      <span class="text-body font-semibold text-right truncate text-ink-2">{card.right?.name ?? ''}</span>
    </span>
    <span class="flex justify-between gap-2 text-caption text-text-dim"
      ><span class="truncate">{card.line}</span><span class="text-accent shrink-0">Details ›</span></span
    >
  {:else}
    <span class="text-small text-text-muted">{failed ? 'This game is no longer available.' : 'Loading…'}</span>
  {/if}
</a>
