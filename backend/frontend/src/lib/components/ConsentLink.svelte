<!-- Cookie settings: reopens the consent banner, so withdrawing is as easy as consenting. Only where it asks. -->
<script lang="ts">
  import { consentOpen, rumUrl } from '$lib/consent'

  let { class: className = '' }: { class?: string } = $props()
</script>

{#if rumUrl()}
  <button
    type="button"
    class="cursor-pointer border-0 bg-transparent p-0 underline-offset-2 hover:underline {className}"
    onclick={() => consentOpen.set(true)}>Cookie settings</button
  >
{/if}
