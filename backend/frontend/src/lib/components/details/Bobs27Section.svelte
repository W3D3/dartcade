<script lang="ts">
  // Round by round (the details page): what each round did to each player's score (+ in lime, − in
  // red) with the score after it, a round not played (out, or the game ended early) empty.
  import type { GameDetail } from '$lib/api'
  import { deltaText, targetLabel } from '$lib/bobs27/view'

  let { detail }: { detail: GameDetail } = $props()
  const b = $derived(detail.detail.mode === 'bobs27' ? detail.detail : null)
  const nameOf = (seat: number) => detail.game.players.find(p => p.seat === seat)?.name ?? ''
  const cell = (seat: number, round: number) => b?.visits.find(v => v.seat === seat && v.round === round)
  const cols = $derived(`minmax(72px, 120px) repeat(${b?.targets.length ?? 0}, minmax(36px, 1fr))`)
</script>

{#if b}
  <section aria-label="Round by round" class="flex flex-col gap-4 min-w-0 box-border p-4 md:p-6 card">
    <h2 class="font-display font-bold text-2xl md:text-card-title leading-none uppercase">Round by round</h2>
    <div class="overflow-x-auto">
      <div class="grid gap-1 items-center min-w-[720px]" style:grid-template-columns={cols}>
        <span></span>
        {#each b.targets as t (t)}<span class="text-center text-caption text-text-dim">{targetLabel(t)}</span>{/each}
        {#each b.seats as _, seat (seat)}
          <span class="text-sm font-semibold truncate pr-2">{nameOf(seat)}</span>
          {#each b.targets as t, i (t)}
            {@const v = cell(seat, i + 1)}
            <span
              title="{targetLabel(t)}: {v ? `${deltaText(v.delta)}, ${v.hits} of ${v.darts}, ${v.score} after` : 'not played'}"
              class="h-10 flex flex-col items-center justify-center rounded-chip leading-none
                     {v ? 'bg-surface-chip' : 'border border-dashed border-line-dashed'}"
            >
              {#if v}
                <span class="text-small font-semibold {v.delta > 0 ? 'text-accent' : 'text-danger-text'}">{deltaText(v.delta)}</span>
                <span class="text-caption text-text-dim">{v.score}</span>
              {/if}
            </span>
          {/each}
        {/each}
      </div>
    </div>
  </section>
{/if}
