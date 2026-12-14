<script lang="ts">
  // The storage bar of the user's uploads (voice packs and win sounds share one limit): Settings' Caller
  // shows the total, Sounds the total and what each kind takes.
  import { formatMB, storageUse, type VoiceLibrary } from '$lib/caller/voices.js'

  let { usage, breakdown = false }: { usage: VoiceLibrary['usage']; breakdown?: boolean } = $props()

  const storage = $derived(storageUse(usage))
</script>

<div role="group" aria-label="Storage for your uploads" class="flex flex-col gap-2">
  <div class="flex justify-between items-baseline gap-[10px]">
    <span class="text-[14px] md:text-[15px] text-text">Uploads use <strong>{storage.used}</strong> of {storage.limit} MB</span>
    <span class="text-[12px] text-text-dim whitespace-nowrap">{storage.left} MB free</span>
  </div>
  <span
    role="meter"
    aria-label="Upload storage used"
    aria-valuemin={0}
    aria-valuemax={usage.limitBytes}
    aria-valuenow={Math.min(usage.bytes, usage.limitBytes)}
    aria-valuetext="{storage.used} of {storage.limit} MB"
    class="relative block h-2 rounded-[4px] bg-line overflow-hidden"
  >
    <span class="absolute inset-y-0 left-0 rounded-[4px] bg-accent" style:width="{storage.percent}%"></span>
  </span>
  {#if breakdown}
    <span class="text-small text-text-dim">Win sounds {formatMB(usage.winSounds)} MB · Caller voices {formatMB(usage.voices)} MB</span>
  {/if}
</div>
