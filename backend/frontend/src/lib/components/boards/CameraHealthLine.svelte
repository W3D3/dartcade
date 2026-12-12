<script lang="ts">
  import type { Board } from '$lib/api'
  import { fmtDate } from '$lib/boards'
  import { healthLine, worstVerdict } from '$shared/cameraHealth.js'

  let { health }: { health: NonNullable<Board['cameraHealth']> } = $props()

  const worst = $derived(worstVerdict(health.cameras))
  const tone = { ok: 'bg-accent', behind: 'bg-warn', moved: 'bg-warn', stopped: 'bg-live' } as const
  const details = $derived(
    [
      `${health.fps} fps`,
      health.calibratedAt && `calibrated ${fmtDate(health.calibratedAt)}`,
      health.detectorFailures > 0 && `detector failed ${health.detectorFailures}×`,
    ].filter(Boolean),
  )
</script>

<div class="flex flex-col gap-1" role="status">
  <span class="flex items-center gap-2 text-label text-text">
    <span class="size-[7px] rounded-full {tone[worst]}" aria-hidden="true"></span>
    {healthLine(health.cameras)}
  </span>
  <span class="text-small text-text-dim" title={health.detectorError ?? undefined}>{details.join(' · ')}</span>
</div>
