<!--
  Pick the mission for one slot (in the slot dialog): a search over the pool's missions of the slot's
  difficulty (the server takes no other), each row with when it was last used and who made it. A
  mission used within 30 days of the slot can't be picked and says so; the slot's own is marked.
-->
<script lang="ts">
  import SearchInput from '$lib/components/ui/input/search-input.svelte'
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import { DIFFICULTY_LABEL } from '$lib/missions/view'
  import { percent, usedLine, type PoolEntry, type SlotKey } from '$lib/admin/missionSets'
  import { plural } from '$shared/plural'

  let {
    pool,
    slot,
    current,
    busy,
    onpick,
  }: {
    pool: PoolEntry[]
    slot: SlotKey
    /** The mission the slot has now, if any. */
    current: string | undefined
    busy: boolean
    onpick: (missionId: string) => void
  } = $props()

  let query = $state('')
  const fits = $derived(pool.filter(e => e.card.mission.difficulty === slot.difficulty))
  // The ones that can be picked first; the pool's own order within each
  const shown = $derived(
    fits
      .filter(e => e.card.mission.name.toLowerCase().includes(query.trim().toLowerCase()))
      .sort((a, b) => Number(usedLine(a, slot).tooRecent) - Number(usedLine(b, slot).tooRecent)),
  )
  const byLine = (e: PoolEntry) =>
    e.card.official ? 'Official' : `By ${e.card.author?.name ?? 'a player'} · ${plural(e.card.plays, 'play')}`
</script>

<div class="flex flex-col gap-3" role="group" aria-label="Pick a mission">
  <SearchInput bind:value={query} label="Search {DIFFICULTY_LABEL[slot.difficulty]} missions" />
  <ul class="flex max-h-[min(360px,40dvh)] flex-col gap-1.5 overflow-y-auto" aria-label="{DIFFICULTY_LABEL[slot.difficulty]} missions">
    {#each shown as e (e.card.id)}
      {@const used = usedLine(e, slot)}
      {@const isCurrent = e.card.id === current}
      <li>
        <button
          type="button"
          disabled={busy || used.tooRecent || isCurrent}
          aria-current={isCurrent ? 'true' : undefined}
          class="flex w-full items-center gap-3 rounded-xl border border-surface-paused bg-surface-1 px-3 py-2.5 text-left
                 hover:border-accent-line-strong focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:hover:border-surface-paused
                 {used.tooRecent ? 'opacity-60' : ''} {isCurrent ? 'border-accent-line-strong' : ''}"
          onclick={() => onpick(e.card.id)}
        >
          <span class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="text-label font-semibold">{e.card.mission.name}</span>
            <span class="text-caption {used.tooRecent ? 'text-live-text' : 'text-text-dim'}">{used.text} · {byLine(e)}</span>
          </span>
          <span class="flex flex-col items-end text-caption">
            <span class="text-text-dim">Cleared</span><span class="font-semibold">{percent(e.clearRate)}</span>
          </span>
          {#if isCurrent}<MissionPill label="In this slot" tone="accent" />{/if}
        </button>
      </li>
    {:else}
      <li class="rounded-xl border border-dashed border-line-dashed px-4 py-5 text-center text-small text-text-muted">
        {fits.length === 0
          ? `No ${DIFFICULTY_LABEL[slot.difficulty]} mission is ready. Official missions and everyone’s saved ones show here.`
          : 'No mission matches the search.'}
      </li>
    {/each}
  </ul>
</div>
