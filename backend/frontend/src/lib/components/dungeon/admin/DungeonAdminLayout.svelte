<!--
  The Dungeons & Darts admin page's frame: the stable header (breadcrumb back to the hub, title) and the tab bar over the open tab. A tab's
  code loads when it opens, and leaving an editor tab with unsaved changes asks first. The tabs are the table in lib/admin/dungeon/tabs.ts.
-->
<script lang="ts">
  import { push, replace, querystring } from 'svelte-spa-router'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import * as Tabs from '$lib/components/ui/tabs/index.js'
  import { dungeonTrail } from '$lib/admin/breadcrumbs'
  import { DUNGEON_TABS, findTab, legacyTarget, tabHref } from '$lib/admin/dungeon/tabs'
  import { confirmLeave, hasUnsaved } from '$lib/admin/dungeon/guard.svelte'

  /** The address's tab id; none is the Overview. */
  let { tab }: { tab?: string } = $props()

  // An address from before the tabs, or an unknown tab: send it to its tab
  const redirect = $derived(legacyTarget(tab, $querystring ?? ''))
  $effect(() => {
    if (redirect) void replace(redirect)
  })

  const active = $derived(findTab(tab) ?? DUNGEON_TABS[0])

  function go(id: string) {
    if (id !== active.id && confirmLeave()) void push(tabHref(id))
  }
</script>

<svelte:window
  onbeforeunload={(e: BeforeUnloadEvent) => {
    if (hasUnsaved()) e.preventDefault()
  }}
/>

<PageHeader
  trail={dungeonTrail()}
  title="Dungeons & Darts"
  sub="Internal tools for the game: content, art, animations, sounds and testing"
/>

<Tabs.Root bind:value={() => active.id, go} class="flex shrink-0 flex-col gap-4">
  <Tabs.List
    aria-label="Dungeons & Darts tools"
    class="sticky top-0 z-10 -mx-4 flex gap-1 overflow-x-auto border-b border-line-2 bg-bg px-4 md:mx-0 md:px-0"
  >
    {#each DUNGEON_TABS as t (t.id)}
      <Tabs.Trigger value={t.id} variant="line"
        ><span class="inline-flex items-center gap-2"><t.icon size={16} />{t.title}</span></Tabs.Trigger
      >
    {/each}
  </Tabs.List>

  {#if !redirect}
    {#key active.id}
      <Tabs.Content value={active.id} class="flex flex-col gap-4">
        {#await active.load()}
          <p class="text-sm text-text-muted">Loading…</p>
        {:then m}
          <m.default />
        {:catch}
          <p class="text-sm text-danger-text" role="alert">Couldn't load this tab. Reload the page to try again.</p>
        {/await}
      </Tabs.Content>
    {/key}
  {/if}
</Tabs.Root>
