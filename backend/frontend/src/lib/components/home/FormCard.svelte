<script lang="ts">
  // Your form (Home board): your X01 numbers of your last 100 legs, however old, with how the
  // average moved against the legs before, and how many games you played in 30 days in all modes.
  import { flag } from '$lib/flags'
  import { ArrowDown, ArrowUp } from '@lucide/svelte'
  import Avatar from '$lib/components/Avatar.svelte'
  import AverageSpark from './AverageSpark.svelte'
  import HomeSection from './HomeSection.svelte'
  import { Skeleton } from '$lib/components/ui/skeleton'
  import { api } from '$lib/api'
  import { currentUser } from '$lib/auth'
  import { Loader } from '$lib/home/loader.svelte'
  import { formForm, fullStatsLink } from '$lib/home/view'

  const statsOn = flag('stats.enabled')
  const x01 = new Loader(() => api.GET('/api/home/form'))
  const stats = new Loader(() => api.GET('/api/games/stats', { params: { query: { days: 30 } } }))

  const form = $derived(x01.data ? formForm(x01.data, stats.data?.matches ?? null) : null)
  const tiles = $derived(
    form
      ? [
          { label: '3-dart avg', value: form.avg, note: null },
          { label: 'Checkout', value: form.checkout, note: 'of tries' },
          { label: 'Best checkout', value: form.bestCheckout, note: null },
          { label: 'Games', value: form.games, note: 'last 30 days' },
        ]
      : [],
  )
</script>

<HomeSection title="Your form" link={fullStatsLink($statsOn)} loading={x01.loading} error={x01.error}>
  {#snippet skeleton()}
    <div class="flex flex-col gap-3">
      <div class="flex items-center gap-3">
        <Skeleton class="size-10 shrink-0 rounded-full" />
        <span class="flex flex-col"
          ><Skeleton class="w-32 text-body">name</Skeleton><Skeleton class="w-48 text-small">covers</Skeleton></span
        >
      </div>
      <div class="grid grid-cols-2 gap-[10px] md:grid-cols-4">
        {#each [0, 1, 2, 3] as i (i)}<Skeleton class="h-[98px] rounded-md" />{/each}
      </div>
      <Skeleton class="h-[98px] w-full" />
    </div>
  {/snippet}
  {#if $currentUser}
    <div class="flex items-center gap-3">
      <Avatar name={$currentUser.name} face={{ userId: $currentUser.id, avatar: $currentUser.avatar }} size={40} tone="accent" />
      <span class="flex min-w-0 flex-col">
        <span class="truncate text-[15px] font-semibold">{$currentUser.name}</span>
        <span class="text-[13px] text-text-muted">{form?.covers ?? ''}</span>
      </span>
    </div>
  {/if}
  <div class="grid grid-cols-2 gap-[10px] md:grid-cols-4">
    {#each tiles as tile (tile.label)}
      <div class="flex min-w-0 flex-col gap-1 rounded-md border border-line bg-surface-1 px-3 py-[10px]">
        <span class="truncate text-[11px] label-caps text-text-muted">{tile.label}</span>
        <span class="flex items-baseline gap-2 whitespace-nowrap">
          <span class="font-display text-[34px] font-bold leading-none">{tile.value}</span>
          {#if tile.label === '3-dart avg' && form?.trend && form.trend.dir !== 'flat'}
            <span class="inline-flex items-center text-[12px] font-semibold {form.trend.dir === 'up' ? 'text-accent' : 'text-live-text'}">
              {#if form.trend.dir === 'up'}<ArrowUp size={12} aria-label="Up" />{:else}<ArrowDown size={12} aria-label="Down" />{/if}
              {form.trend.delta.toFixed(1)}
            </span>
          {/if}
        </span>
        {#if tile.note}<span class="text-[12px] text-text-dim">{tile.note}</span>{/if}
      </div>
    {/each}
  </div>
  <AverageSpark blocks={form?.blocks ?? []} />
</HomeSection>
