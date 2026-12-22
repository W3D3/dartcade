<script lang="ts">
  // A share of a whole as a ring (OS, detection, channel): one arc per item in the theme's chart colours, the
  // total in the middle, and a legend with each count and share whose items filter the table (`onpick`).
  let {
    items,
    label,
    selected = '',
    onpick,
  }: { items: { key: string; label: string; count: number }[]; label: string; selected?: string; onpick: (key: string) => void } = $props()

  // Tokens, in order; past five the last one repeats (the lists here are short)
  const COLORS = [
    'var(--color-accent)',
    'var(--color-accent-line-strong)',
    'var(--color-text-muted)',
    'var(--color-warn)',
    'var(--color-line-3)',
  ]
  const color = (i: number) => COLORS[Math.min(i, COLORS.length - 1)]
  const total = $derived(items.reduce((n, i) => n + i.count, 0))
  // The circle's circumference is 100, so an arc's length is its percentage
  const R = 100 / (2 * Math.PI)
  const arcs = $derived(
    items.map((item, i) => {
      const share = total ? (item.count / total) * 100 : 0
      const before = items.slice(0, i).reduce((n, x) => n + (total ? (x.count / total) * 100 : 0), 0)
      return { ...item, share, offset: 25 - before, color: color(i) }
    }),
  )
</script>

{#if total === 0}
  <p class="text-small text-text-muted">Nothing yet.</p>
{:else}
  <div class="flex flex-wrap items-center gap-5">
    <svg viewBox="0 0 42 42" class="size-32 shrink-0" role="img" aria-label="{label}: {arcs.map(a => `${a.label} ${a.count}`).join(', ')}">
      <circle cx="21" cy="21" r={R} fill="none" stroke="var(--color-surface-paused)" stroke-width="5" />
      {#each arcs as a (a.key)}
        <circle
          cx="21"
          cy="21"
          r={R}
          fill="none"
          stroke={a.color}
          stroke-width="5"
          stroke-dasharray="{a.share} {100 - a.share}"
          stroke-dashoffset={a.offset}
        />
      {/each}
      <text x="21" y="21" text-anchor="middle" dominant-baseline="central" font-size="9" class="fill-text font-display font-bold"
        >{total}</text
      >
    </svg>
    <ul class="flex min-w-0 flex-1 flex-col gap-1" aria-label={label}>
      {#each arcs as a (a.key)}
        <li>
          <button
            type="button"
            class="flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left text-small hover:bg-surface-paused focus-visible:outline-2 focus-visible:outline-accent {selected ===
            a.key
              ? 'bg-surface-paused'
              : ''}"
            aria-pressed={selected === a.key}
            onclick={() => onpick(selected === a.key ? '' : a.key)}
          >
            <span class="size-2.5 shrink-0 rounded-full" style:background={a.color} aria-hidden="true"></span>
            <span class="min-w-0 flex-1 truncate">{a.label}</span>
            <span class="tabular-nums text-text">{a.count}</span>
            <span class="w-10 text-right tabular-nums text-text-muted">{Math.round(a.share)}%</span>
          </button>
        </li>
      {/each}
    </ul>
  </div>
{/if}
