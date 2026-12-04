<!-- What the form changes against the built-in content: each changed or new entry, before and after, plus any `extra` lines. -->
<script lang="ts">
  import { CARD, H2 } from '$lib/dungeon/playground/ui'

  let {
    changes,
    extra = [],
  }: {
    changes: { id: string; kind: 'changed' | 'added'; before: string | null; after: string }[]
    extra?: { label: string; text: string }[]
  } = $props()
</script>

<section class={CARD} aria-label="Changes from the built-in content">
  <h2 class={H2}>Changes from the built-in content</h2>
  {#if changes.length === 0 && extra.length === 0}
    <p class="text-sm text-text-muted">None: the form is the built-in content.</p>
  {:else}
    <ul class="flex flex-col gap-2 p-0 text-sm" data-testid="changes">
      {#each changes as c (c.id)}
        <li>
          <span class="font-semibold">{c.kind === 'added' ? 'New' : 'Changed'}</span>
          {#if c.before}<span class="text-text-muted line-through">{c.before}</span> →{/if}
          {c.after}
        </li>
      {/each}
      {#each extra as x (x.label)}<li><span class="font-semibold">{x.label}</span> {x.text}</li>{/each}
    </ul>
  {/if}
</section>
