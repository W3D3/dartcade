<script lang="ts">
  // Dartcade Vision's mark: two rings and a dot on a dark tile
  let { size = 18 }: { size?: number } = $props()
</script>

<svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" class="shrink-0">
  <rect width="32" height="32" rx="7" class="fill-bg" />
  <g fill="none" stroke-width="1.9" class="stroke-accent">
    <circle cx="16" cy="16" r="9" />
    <circle cx="16" cy="16" r="4.6" />
  </g>
  <circle cx="16" cy="16" r="1.7" class="fill-accent" />
</svg>
