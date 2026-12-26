<!-- A football: a scored goal in the side's goal row, the ball chip, the strip's goal dots. -->
<script lang="ts">
  let { size = 18, class: className = '' }: { size?: number; class?: string } = $props()
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" class="shrink-0 {className}">
  <circle cx="12" cy="12" r="10" fill="currentColor" />
  <path d="M12 7.2l3.3 2.4-1.3 3.9h-4l-1.3-3.9z" fill="var(--color-bg)" />
  <path d="M12 2v5.2M15.3 9.6l4.8-1.8M14 13.5l3 4M10 13.5l-3 4M8.7 9.6L3.9 7.8" stroke="var(--color-bg)" stroke-width="1.3" fill="none" />
</svg>
