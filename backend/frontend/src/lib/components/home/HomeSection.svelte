<script lang="ts">
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  // One of Home's panels: a title, an optional link to the full page, and the section's content.
  // While `loading` it shows its `skeleton` (the content's shape), and a refusal in red; the content shows once there is data.
  import type { Snippet } from 'svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'

  let {
    title,
    link,
    loading = false,
    error = '',
    class: className = '',
    skeleton,
    children,
  }: {
    title: string
    link?: { label: string; href: string }
    loading?: boolean
    error?: string
    class?: string
    skeleton?: Snippet
    children: Snippet
  } = $props()
</script>

<section
  aria-label={title}
  class="box-border flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface-panel p-4 md:p-5 {className}"
>
  <div class="flex items-center justify-between gap-3">
    <h2 class="font-display text-[22px] font-bold uppercase leading-none tracking-section">{title}</h2>
    {#if link}<a href={link.href} class="text-[13px] font-semibold text-accent no-underline">{link.label}</a>{/if}
  </div>
  {#if error}
    <ErrorText>{error}</ErrorText>
  {:else if loading}
    <LoadingBlock class="min-h-0" label="Loading {title}" {skeleton} />
  {:else}
    {@render children()}
  {/if}
</section>
