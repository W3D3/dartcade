<script lang="ts">
  // Killer on the details page: the placings, each with how that player went out, and who took whose lives.
  import type { GameDetail } from '$lib/api'
  import KillerTakenTable from '$lib/components/killer/KillerTakenTable.svelte'
  import { placingLine } from '$lib/killer/view'

  let { detail }: { detail: GameDetail } = $props()
  const k = $derived(detail.detail.mode === 'killer' ? detail.detail : null)
  const names = $derived(k ? k.seats.map((_, i) => detail.game.players.find(p => p.seat === i)?.name ?? '') : [])
  const seats = $derived(k ? k.seats.map(s => ({ ...s, out: s.lives === 0 })) : [])
  const order = $derived(seats.map((_, i) => i).sort((a, b) => seats[a].place - seats[b].place))
</script>

{#if k}
  <section aria-label="Placings" class="card box-border flex min-w-0 flex-col gap-4 p-4 md:p-6">
    <h2 class="font-display text-2xl font-bold uppercase leading-none md:text-card-title">Placings</h2>
    <ol class="flex flex-col p-0">
      {#each order as i (i)}
        <li class="flex items-center gap-3 border-t border-surface-chip py-3 first:border-t-0">
          <span class="w-6 font-display text-2xl font-bold {seats[i].place === 1 ? 'text-accent' : 'text-text-muted'}"
            >{seats[i].place}</span
          >
          <span class="w-8 font-display text-2xl font-bold text-ink-3">{seats[i].number ?? '—'}</span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-body-lg font-semibold">{names[i]}</span>
            <span class="truncate text-caption text-text-muted">{placingLine({ seats }, i, names)}</span>
          </span>
          <span class="shrink-0 text-label text-text-muted">{seats[i].livesTaken} taken</span>
        </li>
      {/each}
    </ol>
  </section>
  <KillerTakenTable who={names.map(name => ({ name, face: null }))} taken={k.seats.map(s => s.taken)} {order} />
{/if}
