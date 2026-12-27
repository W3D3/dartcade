<script lang="ts">
  // Bomb Defusal on the details page: how it ended, then every wire with its rule, who cut it, how long
  // it took and its busts; the wire it went off on with what was left of it.
  import type { GameDetail } from '$lib/api'
  import { FINISH_LABEL, WIRE_INK } from '$lib/defuse/view'
  import { fmtClock } from '$lib/missions/view'
  import { extremes, wireTimes } from '$lib/defuse/result'
  import { RULE_OF } from '$shared/defuse'

  let { detail }: { detail: GameDetail } = $props()
  const d = $derived(detail.detail.mode === 'defuse' ? detail.detail : null)
  const name = (seat: number | null) => (seat === null ? '' : (detail.game.players.find(p => p.seat === seat)?.name ?? ''))
  const times = $derived(d ? wireTimes(d) : [])
  const mark = $derived(extremes(times, d?.wires ?? []))
  const darts = (wire: number) => d?.attempts.filter(a => a.wire === wire).reduce((n, a) => n + a.darts, 0) ?? 0
  const busts = (wire: number) => d?.attempts.filter(a => a.wire === wire && a.result === 'bust').length ?? 0
</script>

{#if d}
  <section aria-label="The wires" class="card box-border flex min-w-0 flex-col gap-4 p-4 md:p-6">
    <div class="flex items-baseline gap-3 flex-wrap">
      <h2 class="font-display text-2xl font-bold uppercase leading-none md:text-card-title">
        {d.outcome === 'defused' ? 'Defused' : d.outcome === 'boom' ? 'Boom' : 'Not finished'}
      </h2>
      <span class="text-label text-text-muted"
        >{d.outcome === 'defused'
          ? `${fmtClock(d.timeLeftMs ?? 0)} left of ${fmtClock(d.timeS * 1000)}`
          : `${fmtClock(d.timeS * 1000)} on the clock`} · {d.busts}
        {d.busts === 1 ? 'bust' : 'busts'} · {d.penaltyS} s a bust</span
      >
    </div>
    <ol class="flex flex-col p-0">
      {#each d.wires as w, i (i)}
        {@const finish = RULE_OF[w.colour].finish}
        <li class="grid grid-cols-[26px_48px_1fr_auto] items-center gap-3 border-t border-surface-chip py-3 first:border-t-0">
          <span
            class="size-[22px] rounded-full text-accent-fg flex items-center justify-center font-display font-bold text-small"
            style:background={WIRE_INK[w.colour].main}>{i + 1}</span
          >
          <span class="font-display text-2xl font-bold">{w.number}</span>
          <span class="flex min-w-0 flex-col">
            <span class="truncate text-body-lg font-semibold">{w.cutBy === null ? FINISH_LABEL[finish] : name(w.cutBy)}</span>
            <span class="truncate text-caption text-text-muted"
              >{w.cutBy === null ? '' : `${FINISH_LABEL[finish]} · `}{darts(i)}
              {darts(i) === 1 ? 'dart' : 'darts'} · {busts(i)}
              {busts(i) === 1 ? 'bust' : 'busts'}</span
            >
          </span>
          <span
            class="shrink-0 text-label {w.cutBy !== null
              ? `font-mono ${i === mark.fastest ? 'text-accent font-semibold' : i === mark.slowest ? 'text-live-text font-semibold' : 'text-text-muted'}`
              : d.boom?.wire === i
                ? 'text-live-text font-semibold'
                : 'text-text-dim'}"
            >{w.cutBy !== null
              ? fmtClock(times[i] ?? 0)
              : d.boom?.wire === i
                ? `Not cut · ${fmtClock(times[i] ?? 0)} · ${d.boom.left} left`
                : 'Not reached'}</span
          >
        </li>
      {/each}
    </ol>
  </section>
{/if}
