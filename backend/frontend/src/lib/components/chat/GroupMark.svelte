<script lang="ts">
  // A group's picture (Chat-Group board): up to three of its other members' avatars, stacked.
  import Avatar from '$lib/components/Avatar.svelte'
  import type { UserRef } from '$lib/api'

  let { members, myId, size = 46 }: { members: readonly UserRef[]; myId: string; size?: number } = $props()

  const shown = $derived(
    members
      .filter(m => m.id !== myId)
      .concat(members.filter(m => m.id === myId))
      .slice(0, 3),
  )
  const one = $derived(Math.round(size * 0.6))
  // Where each face sits in the square, as the board draws them
  const SPOTS = [
    [0, 0],
    [0.39, 0.09],
    [0.2, 0.39],
  ] as const
</script>

<span aria-hidden="true" class="relative shrink-0" style:width="{size}px" style:height="{size}px">
  {#each shown as m, i (m.id)}
    <span
      class="absolute flex rounded-full shadow-[0_0_0_2px_var(--color-bg)]"
      style:left="{Math.round(SPOTS[i][0] * size)}px"
      style:top="{Math.round(SPOTS[i][1] * size)}px"
    >
      <Avatar name={m.name} face={{ avatar: m.avatar, userId: m.id }} size={one} />
    </span>
  {/each}
</span>
