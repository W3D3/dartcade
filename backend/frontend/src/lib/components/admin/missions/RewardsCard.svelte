<!--
  The XP a clear pays by default and each period's set bonus (Admin-Missions artboard's Rewards card);
  a slot can override its own. Edit defaults turns the numbers into fields.
-->
<script lang="ts">
  import { Button } from '$lib/components/ui/button/index.js'
  import { Input } from '$lib/components/ui/input/index.js'
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import { DIFFICULTY_LABEL, DIFFICULTY_TONE } from '$lib/missions/view'
  import { SET_DIFFICULTIES, xpProblem, type RewardDefaults } from '$lib/admin/missionSets'

  let { rewards, onsave }: { rewards: RewardDefaults; onsave: (r: RewardDefaults) => Promise<boolean> } = $props()

  let draft = $state<RewardDefaults | null>(null)
  let saving = $state(false)
  const PERIODS = ['daily', 'weekly'] as const
  const KEYS = [...SET_DIFFICULTIES, 'bonus'] as const

  // An emptied number field binds null, so a value counts only as a number
  const bad = (v: unknown) => typeof v !== 'number' || xpProblem(v) !== null
  const invalid = $derived(draft !== null && PERIODS.some(p => KEYS.some(k => draft !== null && bad(draft[p][k]))))

  async function save() {
    if (!draft || invalid) return
    saving = true
    if (await onsave(draft)) draft = null
    saving = false
  }
</script>

<section class="flex flex-col gap-3 rounded-card border border-line bg-surface-panel p-[18px]" aria-label="Rewards">
  <div class="flex items-start gap-2">
    <div class="flex flex-col gap-0.5">
      <h2 class="type-cta font-bold leading-none">Rewards</h2>
      <span class="text-caption text-text-dim">Defaults for new slots · a slot can override</span>
    </div>
    {#if draft}
      <span class="ml-auto flex gap-1.5">
        <Button variant="outline" size="sm" disabled={saving} onclick={() => (draft = null)}>Cancel</Button>
        <Button variant="accent" size="sm" disabled={saving || invalid} onclick={() => void save()}>{saving ? 'Saving…' : 'Save'}</Button>
      </span>
    {:else}
      <Button variant="outline" size="sm" class="ml-auto" onclick={() => (draft = structuredClone($state.snapshot(rewards)))}
        >Edit defaults</Button
      >
    {/if}
  </div>
  {#if invalid}<p class="text-caption text-live-text" role="alert">Each reward is a whole number from 0 to 10,000.</p>{/if}
  {#each PERIODS as period (period)}
    <div class="flex flex-col gap-1.5">
      <span class="flex items-center justify-between text-small"
        ><span class="font-semibold">{period === 'daily' ? 'Daily' : 'Weekly'}</span><span class="text-caption text-text-dim"
          >XP per clear</span
        ></span
      >
      <div class="grid grid-cols-4 gap-1.5">
        {#each KEYS as key (key)}
          <div class="flex flex-col items-center gap-1 rounded-lg bg-surface-1 px-1 py-2">
            {#if key === 'bonus'}
              <MissionPill label="All 3" tone="neutral" />
            {:else}
              <MissionPill label={DIFFICULTY_LABEL[key]} tone={DIFFICULTY_TONE[key]} />
            {/if}
            {#if draft}
              <Input
                type="number"
                min={0}
                max={10000}
                aria-label="{period} {key} XP"
                aria-invalid={bad(draft[period][key]) ? 'true' : undefined}
                class="h-8 w-full px-1 text-center"
                bind:value={draft[period][key]}
              />
            {:else}
              <span class="font-display text-lead font-bold text-clock">+{rewards[period][key]}</span>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/each}
</section>
