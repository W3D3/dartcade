<script lang="ts">
  // One number on an admin page's tile row: label, value and a note under it, green or red when it
  // compares with an earlier span (`up`).
  let { label, value, note, up }: { label: string; value: string; note?: string; up?: boolean } = $props()
</script>

<div class="card p-4 flex flex-col gap-1">
  <div class="text-small text-text-muted">{label}</div>
  <div class="text-section-title font-bold leading-none">{value}</div>
  {#if note}<div class="text-small {up === undefined ? 'text-text-muted' : up ? 'text-accent' : 'text-danger-text'}">{note}</div>{/if}
</div>
