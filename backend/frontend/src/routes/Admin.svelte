<!-- Admin hub (`#/admin`): every admin tool as a card. Reached from the sidebar and the account menu, admins and moderators (a moderator sees the moderation tools). -->
<script lang="ts">
  import { push } from 'svelte-spa-router'
  import { ChevronRight } from '@lucide/svelte'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import { currentUser } from '$lib/auth'
  import { toolGroupsFor } from '$lib/admin/tools'

  // Not an admin or moderator: nothing to see here (signed-out users are sent to the login page by App)
  $effect(() => {
    if ($currentUser && !$currentUser.isModerator) void push('/')
  })
</script>

<Layout title="Admin">
  <PageMain>
    <PageHeader trail={[{ label: 'Admin' }]} title="Admin" sub="Tools for running this dartcade" />

    {#each toolGroupsFor($currentUser) as group (group.category)}
      <section class="flex flex-col gap-3">
        <h2 class="text-[11px] font-semibold label-caps text-text-muted">{group.category}</h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {#each group.tools as tool (tool.href)}
            {@const Icon = tool.icon}
            <a href="#{tool.href}" class="flex items-center gap-[14px] p-4 card no-underline text-text! hover:bg-surface-active">
              <span class="size-10 shrink-0 flex items-center justify-center rounded-md bg-surface-active text-accent">
                <Icon size={20} strokeWidth={1.8} />
              </span>
              <span class="flex flex-col gap-[2px] grow min-w-0">
                <span class="text-[17px] font-semibold">{tool.title}</span>
                <span class="text-[13px] text-text-muted truncate">{tool.desc}</span>
              </span>
              <ChevronRight size={18} class="text-text-muted shrink-0" />
            </a>
          {/each}
        </div>
      </section>
    {/each}
  </PageMain>
</Layout>
