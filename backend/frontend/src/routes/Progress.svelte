<script lang="ts">
  // Progress (Progress / Mobile-Progress boards): your level and XP, your day streak, your daily and
  // weekly challenges. The rewards track is its own page (Rewards); customising is on your profile.
  // Behind progression.enabled; without it the page says it isn't on.
  // Rules: shared/progression.ts, backend progression/.
  import { Skeleton } from '$lib/components/ui/skeleton'
  import ChallengesSection from '$lib/components/progress/ChallengesSection.svelte'
  import Layout from '$lib/components/Layout.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import ProgressTabs from '$lib/components/achievements/ProgressTabs.svelte'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import LevelCard from '$lib/components/progress/LevelCard.svelte'
  import type { LevelGain } from '$lib/progress/view'
  import StreakCard from '$lib/components/progress/StreakCard.svelte'
  import { me } from '$lib/lobby/sockets'
  import { get } from 'svelte/store'
  import { flag } from '$lib/flags'
  import { progress } from '$lib/progress/store'
  import SeasonStrip from '$lib/components/progress/SeasonStrip.svelte'
  import { seasonView, trackOf } from '$lib/progress/season'

  const progression = flag('progression.enabled')
  const seasons = flag('progression.seasons.enabled')
  const season = $derived($seasons && $progress ? $progress.season : null)
  // What you earn while the page is open (not the last game from before you came)
  const gained = me.xp
  const before = get(me.xp)
  const freshGain = $derived($gained && $gained !== before ? $gained : null)
  // The newest gain plays on the level card: a game's, or a claim's (flying in from its button)
  let gain = $state<LevelGain | null>(null)
  $effect(() => {
    if (freshGain) gain = { total: freshGain.total, xpBefore: freshGain.xpBefore, xpAfter: freshGain.xpAfter }
  })
  const onclaimed = (c: { total: number; xpAfter: number; from: DOMRect }) =>
    (gain = { total: c.total, xpBefore: c.xpAfter - c.total, xpAfter: c.xpAfter, from: c.from })
</script>

<Layout title="Progress">
  <main
    class="flex grow min-h-0 flex-col gap-4 md:gap-6 box-border min-w-0 overflow-y-auto px-4 pt-6 pb-5 md:px-[30px] md:py-7 xl:px-11 xl:py-10"
  >
    <PageHeader
      title="Progress"
      sub={season ? seasonView(season, new Date()).line : 'Your level, the XP you earn from playing, and today’s challenges.'}
    />
    <ProgressTabs />

    {#if !$progression}
      <p class="text-[15px] text-text-muted">Progress isn't on for your account yet.</p>
    {:else if $progress === null}
      <LoadingBlock label="Loading your progress">
        {#snippet skeleton()}
          <div class="flex flex-col gap-4 md:gap-6">
            <div class="grid gap-4 md:gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <Skeleton class="h-48 rounded-card" />
              <Skeleton class="h-48 rounded-card" />
            </div>
            <Skeleton class="h-80 rounded-card" />
          </div>
        {/snippet}
      </LoadingBlock>
    {:else}
      {#if season}<SeasonStrip {season} />{/if}
      <div class="grid gap-4 md:gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <LevelCard
          xp={$progress.xp}
          title={$progress.perks.equipped.title}
          track={trackOf($progress.season)}
          seasonal={season !== null}
          {gain}
        />
        <StreakCard streak={$progress.streak} />
      </div>
      <ChallengesSection {onclaimed} />
    {/if}
  </main>
</Layout>
