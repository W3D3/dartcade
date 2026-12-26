<!-- Unique doubles: the 21 doubles (1 to 20, B the bullseye), lit once the side has scored on one. -->
<script lang="ts">
  import { DOUBLES } from '$shared/soccer'

  let { scored, side }: { scored: readonly string[]; side: number } = $props()
  const lit = (d: string) => scored.includes(d)
</script>

<ul class="grid grid-cols-21 gap-[3px]" aria-label="Doubles scored: {scored.length} of {DOUBLES.length}">
  {#each DOUBLES as d (d)}
    <li
      class="h-[18px] rounded-[4px] flex items-center justify-center text-caption font-semibold leading-none
             {lit(d)
        ? side === 0
          ? 'bg-accent text-accent-fg'
          : 'bg-ink-2 text-bg'
        : 'border border-dashed border-line-dashed text-text-dim'}"
      aria-label="{d === 'D25' ? 'Bullseye' : d}: {lit(d) ? 'scored' : 'open'}"
    >
      {d === 'D25' ? 'B' : d.slice(1)}
    </li>
  {/each}
</ul>
