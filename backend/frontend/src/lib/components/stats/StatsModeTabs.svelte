<script lang="ts">
  // The game mode tabs over every Stats page (Stats-Cricket.dc.html nav "Game mode"): the modes the
  // server lists (those with a page that are on for the player) and how many games each had in the
  // period shown; the current one underlined. `note` replaces the current tab's count (X01's page
  // counts legs). Until the list arrives only the current tab shows, so a mode that is off never flashes in.
  import { api, type StatsPeriod, type StatsRange } from '$lib/api'
  import { createRequestGuard } from '$lib/requestGuard'
  import { modeHref, modeName, periodOf } from '$lib/stats/modes'
  import { isStatsMode, type StatsMode } from '$shared/statsModes'

  let { current, range, note }: { current: StatsMode; range: StatsRange; note?: string } = $props()

  const requests = createRequestGuard()
  let counts = $state<Map<StatsMode, number> | null>(null)
  async function load(query: { range: StatsPeriod }) {
    const token = requests.start()
    const { data } = await api.GET('/api/stats/modes', { params: { query } }).catch(() => ({ data: undefined }))
    if (requests.isCurrent(token) && data)
      counts = new Map(data.modes.flatMap(m => (isStatsMode(m.mode) ? [[m.mode, m.games] as const] : [])))
  }
  $effect(() => void load({ range: periodOf(range) }))
  const modes = $derived(counts ? [...counts.keys()] : [current])
  const countOf = (mode: StatsMode) => (mode === current && note !== undefined ? note : counts?.get(mode)?.toString())
</script>

<nav aria-label="Game mode" class="-mb-px flex min-w-0 gap-x-5 overflow-x-auto">
  {#each modes as mode (mode)}
    {@const on = mode === current}
    <a
      href={modeHref(mode, range)}
      aria-current={on ? 'page' : undefined}
      class="flex shrink-0 items-baseline gap-1.5 border-b-[3px] px-0.5 pb-2.5 font-display text-[24px] font-bold uppercase whitespace-nowrap {on
        ? 'border-accent text-text'
        : 'border-transparent text-text-muted hover:text-text'}"
      >{modeName(mode)}{#if countOf(mode)}<span class="font-sans text-label font-medium normal-case text-text-muted">{countOf(mode)}</span
        >{/if}</a
    >
  {/each}
</nav>
