<!-- A course's difficulty as its author set it: one to three dots and the word. -->
<script lang="ts">
  import { DIFFICULTY_LABEL, type Difficulty } from '$lib/minigolf/catalog'

  let { difficulty, class: className = '' }: { difficulty: Difficulty; class?: string } = $props()
</script>

<span class="inline-flex items-center gap-[6px] rounded-sm bg-surface-1/85 px-2 py-[3px] text-micro text-ink-2 {className}">
  {#each [1, 2, 3] as d (d)}
    <span aria-hidden="true" class="size-[5px] rounded-full {d <= difficulty ? 'bg-accent' : 'border-[1.5px] border-text-dim box-border'}"
    ></span>
  {/each}
  {DIFFICULTY_LABEL[difficulty]}
</span>
