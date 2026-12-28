<!-- A wire colour's mark: its colour in its own shape (tierPath), so the tier reads without the colour. -->
<script lang="ts">
  import { WIRE_INK, tierPath } from '$lib/defuse/view'
  import type { WireColour } from '$shared/defuse'

  let { colour }: { colour: WireColour } = $props()
</script>

<svg viewBox="0 0 12 12" class="size-[10px] shrink-0" aria-hidden="true"
  ><path d={tierPath(colour, 6, 6, 5)} fill={WIRE_INK[colour].main} /></svg
>
