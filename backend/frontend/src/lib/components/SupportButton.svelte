<script lang="ts">
  // "Support Dartcade" in the side nav (row) and the tablet rail (small, icon only); renders only
  // when a SUPPORT_*_URL provider is set (SUPPORT_PROVIDERS; GET /api/auth-info). Opens the Support page, not the provider.
  import { Heart } from '@lucide/svelte'
  import { authInfo } from '$lib/authInfo'
  import { hrefs } from '$lib/routes'

  let { variant = 'row' }: { variant?: 'row' | 'small' } = $props()
</script>

{#if $authInfo.support}
  <a
    href={hrefs.support()}
    aria-label="Support Dartcade"
    title="Support Dartcade"
    class="support-link flex items-center no-underline text-ink-2 font-medium transition-colors
      {variant === 'row' ? 'h-11 gap-3 px-3 rounded-sm text-label' : 'size-9 justify-center rounded-md'}"
  >
    <Heart class="support-heart" size={variant === 'row' ? 20 : 18} strokeWidth={1.8} />
    {#if variant === 'row'}Support Dartcade{/if}
  </a>
{/if}
