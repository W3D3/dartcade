<!--
  What scores, drawn under the darts (board units): with the ball every double the thrower's side may
  still score, and the bullseye while it may, in lime. Without unique doubles that is the whole ring.
  Without the ball the board's own bull target does the work, so nothing is drawn here.
-->
<script lang="ts">
  import { HALF, R, SEGS, sectorPath, segAngle } from '$shared/board'

  let { open }: { open: readonly string[] } = $props()
  const at = (label: string) => segAngle(SEGS.indexOf(Number(label.slice(1))))
</script>

{#each open as label (label)}
  {#if label === 'D25'}
    <circle data-goal="D25" r={R.bull50} fill="var(--color-accent)" stroke="var(--color-bg)" stroke-width="0.006" />
  {:else}
    <path data-goal={label} d={sectorPath(R.so, R.db, at(label) + HALF, at(label) - HALF)} fill="var(--color-accent)" opacity="0.92" />
  {/if}
{/each}
