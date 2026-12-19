<script lang="ts">
  // The badge a player wears next to their name (perk kind `badge`): today only Supporter, a thank-you
  // for a donation. Tinted in the card's accent, like the banner; nothing for `badge.none`.
  import { Heart } from '@lucide/svelte'
  import { SUPPORTER_PERK } from '$shared/progression.js'

  let { badge, accent, size = 'sm' }: { badge: string; accent: string; size?: 'sm' | 'md' } = $props()
</script>

{#if badge === SUPPORTER_PERK}
  <span
    class="inline-flex flex-none items-center gap-1 rounded-md border font-display font-bold uppercase leading-none tracking-wordmark whitespace-nowrap {size ===
    'md'
      ? 'h-[22px] px-2 text-pill'
      : 'h-5 px-[6px] text-caption'}"
    style="color: {accent}; border-color: color-mix(in srgb, {accent} 40%, transparent); background: color-mix(in srgb, {accent} 12%, transparent)"
    title="Supports Dartcade with a donation"><Heart size={size === 'md' ? 12 : 11} fill="currentColor" aria-hidden="true" />Supporter</span
  >
{/if}
