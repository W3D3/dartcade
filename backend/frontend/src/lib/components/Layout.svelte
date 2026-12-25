<script lang="ts">
  import type { Snippet } from 'svelte'
  import SideNav from './SideNav.svelte'
  import NavRail from './NavRail.svelte'
  import SessionBanner from './SessionBanner.svelte'
  import PhoneHeader from './PhoneHeader.svelte'
  import LobbyStrip from './LobbyStrip.svelte'
  import TabBar from './TabBar.svelte'
  import FriendsDrawer from './friends/FriendsDrawer.svelte'
  import InviteToast from './lobby/InviteToast.svelte'
  import UpdateNotice from './UpdateNotice.svelte'
  import LobbyIdleNotice from './LobbyIdleNotice.svelte'
  import SidebarToggle from './SidebarToggle.svelte'
  import MaintenanceBanner from './maintenance/MaintenanceBanner.svelte'
  import { friendsDrawerOpen } from '$lib/friends/drawer'
  import { sidebarCollapsed } from '$lib/sidebar'

  let { title, headerAction, children }: { title?: string; headerAction?: Snippet; children: Snippet } = $props()
</script>

<!-- --nav-w: the nav's width, for anything laid out beside it (the Friends drawer) -->
<div class="relative flex h-dvh bg-bg text-text overflow-hidden md:[--nav-w:88px] {$sidebarCollapsed ? '' : 'xl:[--nav-w:248px]'}">
  <div
    class="hidden md:block w-(--nav-w) shrink-0 overflow-hidden bg-surface-1 transition-[width] duration-200 ease-out motion-reduce:transition-none"
  >
    <SideNav />
    <NavRail />
  </div>
  <SidebarToggle />
  <div class="flex flex-col grow min-w-0 overflow-hidden">
    <MaintenanceBanner />
    {#if title}<PhoneHeader {title} action={headerAction} />{/if}
    <SessionBanner />
    {@render children()}
    <LobbyStrip />
    <TabBar />
  </div>
  {#if $friendsDrawerOpen}<FriendsDrawer />{/if}
</div>

<InviteToast />
<UpdateNotice />
<LobbyIdleNotice />
