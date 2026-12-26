<!--
  What scores, drawn under the darts (board units): with the ball the whole double ring and the
  bullseye in lime; without it the board's own bull target does the work, so nothing is drawn here.
-->
<script lang="ts">
  import { R } from '$shared/board'
</script>

<circle data-goal-ring r={(R.so + R.db) / 2} fill="none" stroke="var(--color-accent)" stroke-width={R.db - R.so} opacity="0.92" />
<circle r={R.bull50} fill="var(--color-accent)" stroke="var(--color-bg)" stroke-width="0.006" />
