<!-- A course's rating on a card: stars and "4.3 (28)", "No ratings yet" below the minimum, and the viewer's own stars. -->
<script lang="ts">
  import { Star } from '@lucide/svelte'
  import Stars from './Stars.svelte'
  import { ratingLabel, ratingSentence, type CourseRating } from '$lib/minigolf/ratings'

  let { rating, myRating = null }: { rating: CourseRating | null; myRating?: number | null } = $props()
</script>

<span class="flex flex-wrap items-center gap-x-2 gap-y-1 text-small">
  {#if rating}
    <span class="flex items-center gap-1.5" title={ratingSentence(rating)}>
      <Stars value={rating.average} />
      <span class="font-semibold text-text">{ratingLabel(rating)}</span>
    </span>
  {:else}
    <span class="text-text-dim">Not enough ratings yet</span>
  {/if}
  {#if myRating}
    <span class="flex items-center gap-[3px] text-text-muted"
      >You: <Star size={12} fill="currentColor" strokeWidth={0} class="text-gold" aria-hidden="true" />{myRating}</span
    >
  {/if}
</span>
