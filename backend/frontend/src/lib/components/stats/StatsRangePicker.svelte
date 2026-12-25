<script lang="ts">
  // The range a Stats page counts over, top right of its header (under its line on phones): X01's page
  // takes a number of legs or a period, every other mode's a period. Each choice is a link, so the
  // range lives in the URL; X01's other filters stay as they are.
  import { querystring } from 'svelte-spa-router'
  import SegmentedControl from './SegmentedControl.svelte'
  import type { StatsRange } from '$lib/api'
  import { paramUrl } from '$lib/urlState'
  import { PERIODS, modeHref } from '$lib/stats/modes'
  import { DAY_RANGES, LEG_RANGES } from '$lib/stats/view'
  import type { StatsMode } from '$shared/statsModes'

  let { mode, range }: { mode: StatsMode; range: StatsRange } = $props()

  const x01Href = (id: StatsRange) => '#' + paramUrl('/stats', $querystring, 'range', id === 'legs50' ? null : id)
</script>

{#if mode === 'x01'}
  <SegmentedControl label="Range by legs" value={range} items={LEG_RANGES.map(r => ({ ...r, href: x01Href(r.id) }))} />
  <SegmentedControl label="Range by time" value={range} items={DAY_RANGES.map(r => ({ ...r, href: x01Href(r.id) }))} />
{:else}
  <SegmentedControl label="Period" value={range} items={PERIODS.map(p => ({ ...p, href: modeHref(mode, p.id) }))} />
{/if}
