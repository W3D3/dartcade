<script lang="ts">
  // Horizontal bars of counts (bridge versions, Board Manager versions, levels, last seen): the name, a bar
  // as long as its share of the largest, the count. `accent` marks the one to be on, `warn` the ones to
  // leave. With `onpick`, each row is a button that filters the table to it (`selected` shows which).
  export type CountBar = { key: string; label: string; count: number; tone?: 'accent' | 'warn' }

  let {
    items,
    label,
    selected = '',
    onpick,
  }: { items: CountBar[]; label: string; selected?: string; onpick?: (key: string) => void } = $props()

  const max = $derived(Math.max(1, ...items.map(i => i.count)))
  const BAR = { accent: 'bg-accent', warn: 'bg-warn', none: 'bg-text-muted' } as const
</script>

{#snippet row(item: CountBar)}
  <span class="truncate text-left text-small {item.tone === 'warn' ? 'text-warn' : 'text-text'}">{item.label}</span>
  <span class="h-2 overflow-hidden rounded-full bg-surface-paused" aria-hidden="true">
    <span class="block h-full rounded-full {BAR[item.tone ?? 'none']}" style:width="{Math.max(2, Math.round((item.count / max) * 100))}%"
    ></span>
  </span>
  <span class="min-w-8 text-right text-small tabular-nums text-text">{item.count}</span>
{/snippet}

{#if items.length === 0}
  <p class="text-small text-text-muted">Nothing yet.</p>
{:else}
  <ul class="flex flex-col gap-1" aria-label={label}>
    {#each items as item (item.key)}
      <li>
        {#if onpick}
          <button
            type="button"
            class="grid w-full cursor-pointer grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-1.5 py-1 hover:bg-surface-paused focus-visible:outline-2 focus-visible:outline-accent {selected ===
            item.key
              ? 'bg-surface-paused'
              : ''}"
            aria-pressed={selected === item.key}
            aria-label="{item.label}: {item.count}"
            onclick={() => onpick(selected === item.key ? '' : item.key)}
          >
            {@render row(item)}
          </button>
        {:else}
          <div class="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3 px-1.5 py-1">{@render row(item)}</div>
        {/if}
      </li>
    {/each}
  </ul>
{/if}
