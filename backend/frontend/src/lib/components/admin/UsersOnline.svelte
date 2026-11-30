<script lang="ts">
  // The Activity page's Users online card: the number online now, the range's peak and when it was, the
  // average and peak per bucket as a line chart, and under it the numbers behind a clicked point. Reads
  // its own data for the page's range and granularity, again every 30 s while the tab is visible.
  import { onDestroy, onMount } from 'svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import OnlineChart from '$lib/components/admin/OnlineChart.svelte'
  import { X } from '@lucide/svelte'
  import { bucketName, formatCount, rangeLabel, type Granularity, type Range } from '$lib/admin/activity'
  import { avgText, loadOnline, peakLine, type AdminActivityOnline, type OnlineBucket } from '$lib/admin/activityOnline'

  let { days, granularity }: { days: Range; granularity: Granularity } = $props()

  let data = $state<AdminActivityOnline | null>(null)
  let error = $state('')
  let picked = $state<OnlineBucket | null>(null)

  async function refresh(): Promise<void> {
    const [askedDays, askedGranularity] = [days, granularity]
    const next = await loadOnline(askedDays, askedGranularity)
    // A slower answer for a range the user already left must not replace the new one
    if (askedDays !== days || askedGranularity !== granularity) return
    if (!next) {
      error = "Couldn't load the users online."
      return
    }
    error = ''
    data = next
  }
  $effect(() => {
    picked = null
    data = null
    void refresh()
  })

  const REFRESH_MS = 30_000
  let timer: ReturnType<typeof setInterval> | undefined
  const schedule = () => {
    clearInterval(timer)
    timer = document.hidden ? undefined : setInterval(() => void refresh(), REFRESH_MS)
  }
  const onVisibility = () => {
    if (!document.hidden) void refresh()
    schedule()
  }
  onMount(() => {
    schedule()
    document.addEventListener('visibilitychange', onVisibility)
  })
  onDestroy(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibility)
  })
</script>

<section class="card p-4 md:p-5 flex flex-col gap-4" aria-labelledby="act-online">
  <div class="flex flex-wrap items-start justify-between gap-3">
    <div class="flex flex-col gap-0.5">
      <h2 id="act-online" class="text-body-lg font-semibold">Users online</h2>
      <p class="text-small text-text-muted">accounts with the app open, per {granularity} · {rangeLabel(days).toLowerCase()}</p>
    </div>
    {#if data}
      <div class="flex flex-col gap-0.5 sm:items-end sm:text-right">
        <div class="text-section-title font-bold leading-none" aria-label="Online now">
          <span class="text-live-text">●</span>
          {formatCount(data.now)} <span class="text-small font-normal text-text-muted">online now</span>
        </div>
        {#if peakLine(data.peak)}<div class="text-small text-text-muted">{peakLine(data.peak)}</div>{/if}
      </div>
    {/if}
  </div>

  {#if error}<ErrorText>{error}</ErrorText>{/if}
  {#if !data && !error}<LoadingBlock rows={3} label="Loading the users online" onretry={() => void refresh()} />{/if}
  {#if data}
    {#if data.buckets.length === 0}
      <p class="text-label text-text-muted">Collecting data: samples start after the next deploy.</p>
    {:else}
      <OnlineChart buckets={data.buckets} {granularity} onpick={(b: OnlineBucket) => (picked = b)} />
      {#if picked}
        {@const title = bucketName({ start: new Date(picked.at) }, granularity)}
        <div
          class="rounded-card border border-line bg-surface-inset p-3 md:p-4 flex flex-col gap-2"
          role="region"
          aria-label="Drill-down: {title}"
        >
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-label font-semibold">{title}</h3>
            <button
              type="button"
              class="size-8 grid place-items-center text-text-muted hover:text-text"
              aria-label="Close"
              onclick={() => (picked = null)}
            >
              <X size={16} />
            </button>
          </div>
          <dl class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {#each [['Lowest', formatCount(picked.onlineMin)], ['Average', avgText(picked.onlineAvg)], ['Peak', formatCount(picked.onlineMax)], ['In a game · avg / peak', `${avgText(picked.inGameAvg)} / ${formatCount(picked.inGameMax)}`]] as [term, value] (term)}
              <div>
                <dt class="text-small text-text-muted">{term}</dt>
                <dd class="text-body-lg font-semibold">{value}</dd>
              </div>
            {/each}
          </dl>
          <p class="text-small text-text-muted">{formatCount(picked.samples)} samples, one a minute</p>
        </div>
      {/if}
    {/if}
  {/if}
</section>
