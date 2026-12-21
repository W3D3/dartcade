<script lang="ts">
  // A player's name in the style and card colour they equipped, as the profile card shows it.
  import { accentOf, cardColors, nameClass } from '$lib/progress/look'
  import type { Equipped } from '$shared/progression.js'

  let { name, look, class: className = '' }: { name: string; look: Pick<Equipped, 'name' | 'colors'>; class?: string } = $props()
</script>

<span class="min-w-0 truncate font-semibold {nameClass(look.name)} {className}" style="color: {accentOf(cardColors(look.colors))}"
  >{name}</span
>
