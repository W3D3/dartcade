<!-- A labelled field of the webhook editor with its hint and, when it doesn't hold up, why. -->
<script lang="ts">
  import type { Snippet } from 'svelte'

  let { label, id, error, hint, children }: { label: string; id: string; error?: string; hint?: string; children: Snippet } = $props()
</script>

<div class="flex flex-col gap-[6px] min-w-0">
  <label for={id} class="text-small font-semibold text-text-muted">{label}</label>
  {@render children()}
  {#if error}
    <p id="{id}-error" role="alert" class="text-small text-live-text">{error}</p>
  {:else if hint}
    <p id="{id}-hint" class="text-small text-text-dim">{hint}</p>
  {/if}
</div>
