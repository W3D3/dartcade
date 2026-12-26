<script lang="ts">
  // The admin users page's header: totals, new and active accounts as tiles, then how the number of
  // accounts grew over the picked range as a line and the new accounts per day, week or month as bars (a
  // bar opens the list of who signed up then).
  import { Skeleton } from '$lib/components/ui/skeleton'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import SegmentedControl from '$lib/components/stats/SegmentedControl.svelte'
  import StatCard from '$lib/components/admin/StatCard.svelte'
  import GrowthChart from '$lib/components/admin/GrowthChart.svelte'
  import ActivityBars from '$lib/components/admin/ActivityBars.svelte'
  import ActivityDrill from '$lib/components/admin/ActivityDrill.svelte'
  import { bucketize, bucketName, bucketRange, formatCount, percent, trend, type Bucket, type DrillQuery } from '$lib/admin/activity'
  import {
    loadUserStats,
    statsGranularity,
    statsRangeLabel,
    STATS_RANGES,
    totalsPerDay,
    type AdminUserStats,
    type StatsRange,
  } from '$lib/admin/userStats'

  let days = $state<StatsRange>(90)
  // The last answer and the range it was for: kept while another range loads, so the tiles stay put
  let loaded = $state<{ days: StatsRange; stats: AdminUserStats } | null>(null)
  let error = $state('')
  let drill = $state<{ title: string; query: DrillQuery } | null>(null)

  async function refresh(): Promise<void> {
    const asked = days
    const next = await loadUserStats(asked)
    // A slower answer for a range the user already left must not replace the new one
    if (asked !== days) return
    error = next ? '' : "Couldn't load the account numbers."
    if (next) loaded = { days: asked, stats: next }
  }
  $effect(() => {
    drill = null
    void refresh()
  })

  const granularity = $derived(statsGranularity(loaded?.days ?? days))
  const signupSeries = [{ key: 'signups', label: 'New users', fill: 'fill-accent', swatch: 'bg-accent' }]
  const vs = (now: number, before: number, span: string) => {
    const t = trend(now, before)
    return t ? { note: `${t.label} vs the ${span} before`, up: t.up } : {}
  }
</script>

<section class="flex flex-col gap-3 md:gap-4" aria-label="Accounts">
  {#if error}<ErrorText>{error}</ErrorText>{/if}
  {#if !loaded && !error}
    <LoadingBlock label="Loading the account numbers" onretry={() => void refresh()}>
      {#snippet skeleton()}
        <div class="flex flex-col gap-3 md:gap-4">
          <div class="grid grid-cols-2 lg:grid-cols-5 gap-3 md:gap-4">
            {#each [0, 1, 2, 3, 4] as i (i)}<Skeleton class="h-[103px] rounded-card" />{/each}
          </div>
          <Skeleton class="h-[690px] rounded-card" />
        </div>
      {/snippet}
    </LoadingBlock>
  {/if}
  {#if loaded}
    {@const s = loaded.stats}
    <div class="grid grid-cols-2 lg:grid-cols-5 gap-3 md:gap-4">
      <StatCard
        label="Accounts"
        value={formatCount(s.total)}
        note="{formatCount(s.verified)} verified{s.total ? ` · ${percent(s.verified / s.total)}` : ''}"
      />
      <StatCard label="New · 24 h" value={formatCount(s.signups.last24h)} {...vs(s.signups.last24h, s.signups.previous24h, 'day')} />
      <StatCard label="New · 7 d" value={formatCount(s.signups.last7d)} {...vs(s.signups.last7d, s.signups.previous7d, 'week')} />
      <StatCard label="New · 30 d" value={formatCount(s.signups.last30d)} {...vs(s.signups.last30d, s.signups.previous30d, '30 days')} />
      <StatCard
        label="Active · 7 d"
        value={formatCount(s.active.last7d)}
        note="{formatCount(s.active.last24h)} in 24 h · {formatCount(s.active.last30d)} in 30 d"
      />
    </div>

    <section class="card p-4 md:p-5 flex flex-col gap-4" aria-labelledby="users-growth">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="flex flex-col gap-0.5">
          <h2 id="users-growth" class="text-body-lg font-semibold">Accounts over time</h2>
          <p class="text-small text-text-muted">
            {formatCount(s.growth.perDay.reduce((a, b) => a + b, 0))} new in {statsRangeLabel(loaded.days).toLowerCase()} · from {formatCount(
              s.growth.before,
            )} to {formatCount(s.total)}
          </p>
        </div>
        <SegmentedControl
          label="Range"
          size="sm"
          items={STATS_RANGES.map(r => ({ id: String(r), label: statsRangeLabel(r) }))}
          value={String(days)}
          onchange={(r: string) => (days = STATS_RANGES.find(x => String(x) === r) ?? days)}
        />
      </div>
      <GrowthChart points={totalsPerDay(s.growth, s.generatedAt)} />
      <h3 class="text-label font-semibold">New users per {granularity}</h3>
      <ActivityBars
        buckets={bucketize(
          s.growth.perDay.map(n => ({ signups: n })),
          new Date(s.generatedAt),
          granularity,
        )}
        series={signupSeries}
        {granularity}
        yTitle="New users"
        unit="new users"
        label="New users per {granularity}, {statsRangeLabel(loaded.days).toLowerCase()}"
        onpick={(b: Bucket) => (drill = { title: bucketName(b, granularity), query: { metric: 'signups', ...bucketRange(b) } })}
      />
      {#if drill}
        <ActivityDrill title={drill.title} query={drill.query} onclose={() => (drill = null)} />
      {/if}
    </section>
  {/if}
</section>
