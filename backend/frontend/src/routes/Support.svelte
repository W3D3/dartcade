<script lang="ts">
  // Support Dartcade (#/support): where the donation links live. Nothing here unlocks anything;
  // it is only reachable when the deployment sets a SUPPORT_*_URL.
  import Layout from '$lib/components/Layout.svelte'
  import PageHeader from '$lib/components/PageHeader.svelte'
  import SupportLinks from '$lib/components/support/SupportLinks.svelte'
  import { authInfo } from '$lib/authInfo'
  import { flag } from '$lib/flags'

  const info = $derived($authInfo.support)
  const badge = flag('support.badge.enabled')
</script>

<Layout title="Support">
  <main class="flex grow min-h-0 flex-col gap-5 box-border w-full max-w-[560px] min-w-0 overflow-y-auto p-4 md:px-8 xl:px-11 md:py-10">
    <PageHeader title="Support Dartcade" sub="Dartcade is free." />
    {#if info}
      <section class="flex flex-col gap-4 rounded-card border border-line bg-surface-panel p-4 md:p-5">
        <p class="text-body text-text">
          Dartcade is free. Nothing is behind a paywall. If you like it and want to chip in for hosting, here are a few ways. It is optional
          and changes nothing in the app.
        </p>
        {#if $badge}
          <p class="text-body text-text">
            As a thank-you, supporters get a Supporter badge they can wear next to their name, if they like.
          </p>
        {/if}
        <SupportLinks providers={info.providers} />
        <p class="text-small text-text-muted">
          The links open an external provider in a new tab. We do not receive your payment details. Thank you for playing, and for chipping
          in if you do.
        </p>
      </section>
    {:else}
      <p class="text-body text-text-muted">Dartcade does not take donations here.</p>
    {/if}
  </main>
</Layout>
