<script lang="ts">
  // Terms · Privacy · Imprint, under the sign-in and register forms (see Main.dc.html / Register.dc.html).
  import { hrefs } from '$lib/routes'
  import ConsentLink from '$lib/components/ConsentLink.svelte'
  import { rumUrl } from '$lib/consent'
</script>

<p class="text-small text-ink-faint text-center">
  <a href={hrefs.legal('terms')} class="text-ink-faint no-underline hover:text-ink-faint">Terms</a> ·
  <a href={hrefs.legal('privacy')} class="text-ink-faint no-underline hover:text-ink-faint">Privacy</a> ·
  <a href={hrefs.legal('imprint')} class="text-ink-faint no-underline hover:text-ink-faint">Imprint</a>{#if rumUrl()}
    · <ConsentLink />{/if}
</p>
