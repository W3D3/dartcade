<!-- A creation's kind (MISSION, HOLE, COURSE, each in its colour) and, unless left out, who sees it (Draft, Only me, Friends, Public, Official). -->
<script lang="ts">
  import MissionPill from '$lib/components/missions/MissionPill.svelte'
  import type { Tone } from '$lib/missions/view'
  import { KIND_LABEL, STATUS_LABEL, type CreationKind, type CreationStatus } from '$lib/create/view'

  let { kind, status }: { kind: CreationKind; status?: CreationStatus } = $props()

  const KIND_TONE: Record<CreationKind, Tone> = { mission: 'accent', hole: 'ice', course: 'clock' }
  const STATUS_TONE: Record<CreationStatus, string> = {
    draft: 'border-line-chip text-text',
    private: 'border-line-chip text-text',
    friends: 'border-accent/40 text-accent',
    public: 'border-ice/40 text-ice',
    official: 'border-accent/40 text-accent',
  }
</script>

<MissionPill label={KIND_LABEL[kind]} tone={KIND_TONE[kind]} />
{#if status}
  <span class="inline-flex h-[22px] shrink-0 items-center rounded-full border px-2 text-micro font-semibold {STATUS_TONE[status]}"
    >{STATUS_LABEL[status]}</span
  >
{/if}
