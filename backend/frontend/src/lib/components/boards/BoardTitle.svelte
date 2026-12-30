<script lang="ts">
  // The selected board's name in big letters, on your own board's panel and a shared one's
  let { name }: { name: string } = $props()
</script>

<h2 class="font-display font-bold text-[36px] md:text-[52px] leading-[0.95] tracking-hero uppercase truncate">{name}</h2>
