<script lang="ts">
  // One player in a list: avatar with a status ring, the name (opens their profile), badges, @handle
  // and the status line; `actions` on the right (the Friends list's Invite/Join/⋯, a board's Remove). A click
  // anywhere on the row opens the profile (ProfilePopover's `row`), so every action needs `relative`.
  import type { Snippet } from 'svelte'
  import type { Friend } from '$lib/api/lobby-ws'
  import ProfilePopover from '../progress/ProfilePopover.svelte'
  import Avatar from '$lib/components/Avatar.svelte'
  import PersonBadges from '$lib/components/PersonBadges.svelte'
  import { isPhone } from '$lib/viewport'
  import { statusLine } from '$lib/friends/view'
  import StatusRing from './StatusRing.svelte'

  let { friend, actions }: { friend: Friend; actions?: Snippet } = $props()
  const line = $derived(statusLine(friend))
  const TONE = { ink: 'text-ink-2', playing: 'text-live-text', muted: 'text-text-dim' }
</script>

<li
  class="relative flex items-center gap-3 md:gap-[14px] min-h-[58px] md:min-h-[68px] box-border pl-3 pr-1 md:pl-[14px] md:pr-2 rounded-lg bg-surface-panel border border-line"
>
  <span class="relative shrink-0 flex m-1">
    <Avatar name={friend.name} face={{ avatar: friend.avatar, userId: friend.id }} size={$isPhone ? 38 : 44} />
    <StatusRing kind={friend.status.kind} />
  </span>
  <span class="flex flex-col gap-[2px] md:gap-[3px] min-w-0 grow">
    <span class="flex items-center gap-2 min-w-0">
      <ProfilePopover row userId={friend.id} name={friend.name}>
        <span class="text-[15px] md:text-[16px] font-semibold truncate">{friend.name}</span>
      </ProfilePopover>
      <PersonBadges country={friend.country} average={friend.average} />
      <span class="hidden md:inline font-mono text-[12px] text-text-dim truncate">{`@${friend.name}`}</span>
    </span>
    <span class="text-[12px] md:text-[13px] truncate {TONE[line.tone]}">{line.text}</span>
  </span>
  {@render actions?.()}
</li>
