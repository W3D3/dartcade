<script lang="ts">
  // Stands in for a Stats mode's numbers: shows which range they are for
  let { stats }: { stats: { range: string } } = $props()
</script>

<p data-testid="stats-body">{stats.range}</p>
