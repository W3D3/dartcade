<script lang="ts">
  // A list of bars with the name and number on a line above each (Stats-ATC.dc.html: where your
  // misses land; Stats-Killer.dc.html: whose lives you take): for names too long for BarList's column.
  import type { BarItem } from '$lib/stats/view'

  let { items, label }: { items: BarItem[]; label: string } = $props()
</script>

<ul class="flex flex-col gap-3" aria-label={label}>
  {#each items as r (r.key)}
    <li class="flex flex-col gap-1.5" title={r.detail}>
      <div class="flex items-baseline justify-between gap-3 text-label">
        <span class="text-ink-2">{r.name}</span><strong>{r.value}</strong>
      </div>
      <span class="h-2 overflow-hidden rounded-full bg-surface-paused" aria-hidden="true">
        <span
          class="block h-full rounded-full {r.bright ? 'bg-accent' : 'bg-accent-line-strong'}"
          style:width="{Math.max(2, Math.round(r.fill * 100))}%"
        ></span>
      </span>
    </li>
  {/each}
</ul>
