<!--
  A page's header, the same on every page but Home and the full-screen ones (match, lobby, editors,
  sign-in): an optional breadcrumb, the big title, one plain line under it, and the page's actions on
  the right. Phones show the title in their top bar (Layout's PhoneHeader), so here only the line and
  the actions. A <header> of its own, or a <div> inside a header that holds more (a section nav).
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import { Breadcrumb, type BreadcrumbItem } from '$lib/components/ui/breadcrumb/index.js'

  let {
    title,
    sub,
    trail,
    actions,
    as = 'header',
  }: {
    title: string
    /** The line under the title: plain words, or markup (a count in bold). */
    sub: string | Snippet
    trail?: BreadcrumbItem[]
    /** Buttons or links for the page, right of the title (under it on phones). */
    actions?: Snippet
    as?: 'header' | 'div'
  } = $props()
</script>

<svelte:element this={as} class="flex shrink-0 flex-wrap items-end justify-between gap-x-6 gap-y-3">
  <div class="flex min-w-0 flex-col gap-1.5">
    {#if trail}<div class="hidden md:block"><Breadcrumb items={trail} /></div>{/if}
    <h1 class="hidden type-page-title md:block">{title}</h1>
    <p class="text-body text-text-muted">
      {#if typeof sub === 'string'}{sub}{:else}{@render sub()}{/if}
    </p>
  </div>
  {#if actions}<div class="flex flex-wrap items-center gap-2">{@render actions()}</div>{/if}
</svelte:element>
