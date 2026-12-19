<script lang="ts">
  // One plain external link per configured provider: no widget, no script, no tracking.
  import { ExternalLink } from '@lucide/svelte'
  import type { components } from '$lib/api/schema'

  let { providers }: { providers: NonNullable<components['schemas']['AuthInfo']['support']>['providers'] } = $props()
</script>

<ul class="flex flex-col gap-2">
  {#each providers as p (p.id)}
    <li>
      <a
        href={p.url}
        target="_blank"
        rel="noopener noreferrer"
        class="flex items-center justify-between gap-3 rounded-md border border-line-3 px-4 py-3 no-underline hover:bg-surface-active"
      >
        <span class="flex min-w-0 flex-col">
          <span class="text-body font-semibold text-text">{p.label}</span>
          <span class="text-small text-text-muted">{p.description}</span>
        </span>
        <ExternalLink size={16} class="shrink-0 text-text-dim" />
      </a>
    </li>
  {/each}
</ul>
