<script lang="ts">
  // Pick friends for a group (Chat-Group-New board): search, then a row with a tick per friend.
  import Avatar from '$lib/components/Avatar.svelte'
  import { Checkbox } from '$lib/components/ui/checkbox/index.js'
  import { filterFriends } from '$lib/friends/view'
  import { me } from '$lib/lobby/sockets'

  let {
    selected = $bindable([]),
    exclude = [],
    max,
  }: {
    selected?: string[]
    /** Already in the group: not offered. */
    exclude?: readonly string[]
    /** How many may be picked. */
    max: number
  } = $props()

  let q = $state('')
  const friends = $derived(($me?.friends?.friends ?? []).filter(f => !exclude.includes(f.id)))
  const shown = $derived(filterFriends(friends, q))

  function toggle(id: string, on: boolean) {
    selected = on ? [...selected, id] : selected.filter(s => s !== id)
  }
</script>

<input
  bind:value={q}
  type="search"
  placeholder="Search friends"
  aria-label="Search friends"
  class="h-10 box-border px-3 rounded-md border border-line-chip bg-surface-1 text-text text-label placeholder:text-text-faint"
/>
<div class="flex flex-col gap-[2px] max-h-[312px] overflow-y-auto scrollbar-themed">
  {#each shown as f (f.id)}
    {@const on = selected.includes(f.id)}
    <label class="flex items-center gap-3 min-h-[52px] px-[10px] rounded-md cursor-pointer {on ? 'bg-surface-row' : ''}">
      <Avatar name={f.name} face={{ avatar: f.avatar, userId: f.id }} size={32} />
      <span class="grow text-body font-semibold truncate">{f.name}</span>
      <Checkbox
        checked={on}
        disabled={!on && selected.length >= max}
        aria-label="Add {f.name}"
        onCheckedChange={(v: boolean) => toggle(f.id, v)}
      />
    </label>
  {:else}
    <p class="px-[10px] py-3 text-label text-text-muted">
      {friends.length === 0 ? 'No friends to add.' : 'No friend with that name.'}
    </p>
  {/each}
</div>
