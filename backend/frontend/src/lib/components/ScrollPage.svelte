<script lang="ts">
  // The root of a page outside Layout (sign-in, the legal pages, an invite link). The body is
  // overflow hidden and the signed-in shell scrolls inside itself, so such a page has to scroll
  // inside its own root or a page taller than the screen can't be scrolled.
  import type { Snippet } from 'svelte'
  import MaintenanceBanner from './maintenance/MaintenanceBanner.svelte'
  import MaintenanceChip from './maintenance/MaintenanceChip.svelte'

  let { class: className = '', children }: { class?: string; children: Snippet } = $props()
</script>

<!-- The spacer, not padding on the box, keeps the consent banner (--consent-h while it shows) off the end of the page: padding would shrink the page's own height -->
<div class="h-dvh overflow-y-auto">
  <MaintenanceBanner />
  <div class="fixed top-2 right-2 z-50"><MaintenanceChip /></div>
  <div class="min-h-full {className}">{@render children()}</div>
  <div aria-hidden="true" class="h-(--consent-h)"></div>
</div>
