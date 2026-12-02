<!--
  Asks before the real-user-monitoring script loads (lib/consent.ts). Not modal: the page, and the privacy
  policy it links to, stay readable and usable; its height is kept free at the bottom of ScrollPage pages.
  Accept is the filled button, Decline sits next to it at the same size.
-->
<script lang="ts">
  import { onMount } from 'svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { hrefs } from '$lib/routes'
  import { decide, storedChoice } from '$lib/consent'

  const current = storedChoice()
  let section = $state<HTMLElement | null>(null)
  let height = $state(0)

  $effect(() => {
    document.documentElement.style.setProperty('--consent-h', `${height}px`)
  })

  onMount(() => {
    // Reopened from Cookie settings: focus moves here and goes back to the link afterwards. On a first
    // visit it opens on its own and leaves the focus where it is.
    const opener = current && document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (current) section?.focus()
    return () => {
      document.documentElement.style.removeProperty('--consent-h')
      opener?.focus()
    }
  })
</script>

<section
  bind:this={section}
  bind:clientHeight={height}
  aria-labelledby="consent-title"
  tabindex="-1"
  class="pointer-events-none fixed inset-x-0 bottom-0 z-250 p-4 outline-none"
>
  <div
    class="pointer-events-auto mx-auto flex max-w-[640px] flex-col gap-3 rounded-lg border border-line bg-surface-panel p-4 [box-shadow:0_10px_30px_rgba(0,0,0,0.5)]"
  >
    <h2 id="consent-title" class="font-display text-lead font-bold">Performance monitoring</h2>
    <p class="text-label font-normal leading-normal text-ink-2">
      With your consent we load a monitoring service that measures how fast pages load, which errors happen and what you click, tied to a
      random visitor ID stored in cookies. It helps us find and fix problems. Nothing is loaded unless you accept, and you can change your
      mind any time under Cookie settings. Details are in the
      <a href={hrefs.legal('privacy')}>privacy policy</a>.
    </p>
    {#if current}
      <p class="text-caption text-text-dim">You currently {current === 'accepted' ? 'allow' : 'decline'} it.</p>
    {/if}
    <div class="grid grid-cols-2 gap-3">
      <Button variant="outline" size="md" onclick={() => decide('declined')}>Decline</Button>
      <Button variant="accent" size="md" onclick={() => decide('accepted')}>Accept</Button>
    </div>
  </div>
</section>
