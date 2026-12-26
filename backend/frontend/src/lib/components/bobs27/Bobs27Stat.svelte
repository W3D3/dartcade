<!-- A small stat on a player card: caps label, the number, a quiet line under it. -->
<script lang="ts">
  import type { Stat } from '$lib/bobs27/view'

  let { stat, size = 'text-3xl' }: { stat: Stat; size?: string } = $props()
  const value = $derived({ accent: 'text-accent', danger: 'text-live-text', loss: 'text-live', plain: 'text-text' }[stat.tone])
</script>

<span class="flex flex-col gap-1 min-w-0">
  <span class="text-caption label-caps {stat.tone === 'danger' ? 'text-live-text' : 'text-text-muted'}">{stat.label}</span>
  <span class="font-display font-bold leading-none whitespace-nowrap {size} {value}">{stat.value}</span>
  <span class="text-small text-text-dim">{stat.sub}</span>
</span>
