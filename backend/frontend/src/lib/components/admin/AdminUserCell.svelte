<script lang="ts">
  // One account in the admin users list: the open/close of its activity row, the player as the profile
  // card shows them (framed picture, styled name, flag and average class), its labels (role, banned,
  // unverified) and the ban's line.
  import { ChevronDown, ChevronRight } from '@lucide/svelte'
  import FramedAvatar from '$lib/components/progress/FramedAvatar.svelte'
  import StyledName from '$lib/components/progress/StyledName.svelte'
  import PersonBadges from '$lib/components/PersonBadges.svelte'
  import { Badge } from '$lib/components/ui/badge/index.js'
  import { hrefs } from '$lib/routes'
  import { banLine } from '$lib/bans'
  import { userLabels, type AdminUser } from '$lib/admin/users'

  let { user, expanded, ontoggle }: { user: AdminUser; expanded: boolean; ontoggle: () => void } = $props()
</script>

<div class="flex min-w-0 items-center gap-2">
  <button
    type="button"
    class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-text-muted outline-none hover:text-text focus-visible:[outline:2px_solid_var(--color-accent)]"
    aria-expanded={expanded}
    aria-label="Activity of {user.name}"
    onclick={ontoggle}
  >
    {#if expanded}<ChevronDown size={16} aria-hidden="true" />{:else}<ChevronRight size={16} aria-hidden="true" />{/if}
  </button>
  <a href={hrefs.profile(user.id)} class="m-2 flex no-underline" aria-hidden="true" tabindex="-1">
    <FramedAvatar name={user.name} face={{ avatar: user.avatar, userId: user.id }} size={32} frame={user.equipped.frame} />
  </a>
  <div class="flex min-w-0 flex-col gap-1">
    <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <a href={hrefs.profile(user.id)} class="flex min-w-0 no-underline hover:underline">
        <StyledName name={user.name} look={user.equipped} class="text-[14px]" />
      </a>
      <PersonBadges country={user.country} average={user.average} />
      {#each userLabels(user) as l (l.label)}<Badge variant={l.variant}>{l.label}</Badge>{/each}
    </div>
    {#if user.ban}
      <span class="text-[13px] text-text"
        >{banLine(user.ban)}{#if user.ban.note}<span class="text-text-muted"> · {user.ban.note}</span>{/if}</span
      >
    {/if}
  </div>
</div>
