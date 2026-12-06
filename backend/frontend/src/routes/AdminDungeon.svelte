<!--
  Dungeons & Darts admin (#/admin/dungeon/<tab>, admins): one page for every tool of the game, a tab each (lib/admin/dungeon/tabs.ts).
-->
<script lang="ts">
  import { push } from 'svelte-spa-router'
  import { currentUser } from '$lib/auth'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import DungeonAdminLayout from '$lib/components/dungeon/admin/DungeonAdminLayout.svelte'

  let { params }: { params?: { tab?: string } } = $props()

  // Not an admin: nothing to see here (signed-out users are sent to the login page by App)
  $effect(() => {
    if ($currentUser && !$currentUser.isAdmin) void push('/')
  })
</script>

<Layout title="Dungeons &amp; Darts">
  {#if $currentUser?.isAdmin}
    <PageMain>
      <DungeonAdminLayout tab={params?.tab} />
    </PageMain>
  {/if}
</Layout>
