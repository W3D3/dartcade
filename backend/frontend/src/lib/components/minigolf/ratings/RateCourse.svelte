<!--
  Rating a course you finished a game on. `prompt` is the win screen's card: asked once per game,
  skippable (Not now), never shown when you rated the course already; `inline` is the details page's
  line, always there to set or change your rating. Nothing shows while ratings are off for you, for
  your own course, or for one you can't rate (the Mixed course is no course: the server finds none).
-->
<script lang="ts">
  import { onMount } from 'svelte'
  import { X } from '@lucide/svelte'
  import StarPicker from './StarPicker.svelte'
  import { answerPrompt, loadRateState, promptAnswered, rateCourse, type RateState } from '$lib/minigolf/ratings'

  let {
    courseId,
    sessionId,
    variant,
    class: cls = '',
  }: { courseId: string; sessionId: string; variant: 'prompt' | 'inline'; class?: string } = $props()

  let rate = $state<RateState | null>(null)
  let skipped = $state(false)
  let thanked = $state(false)
  let busy = $state(false)
  let failed = $state(false)

  onMount(() => {
    if (variant === 'prompt' && promptAnswered(sessionId)) return
    void loadRateState(courseId).then(s => (rate = s))
  })

  const shown = $derived(!!rate?.canRate && !skipped && (variant === 'inline' || rate.myRating === null || thanked))

  async function pick(stars: number): Promise<void> {
    if (!rate) return
    busy = true
    const stored = await rateCourse(courseId, stars)
    busy = false
    failed = stored === null
    if (stored === null) return
    rate = { ...rate, myRating: stored }
    thanked = true
    if (variant === 'prompt') answerPrompt(sessionId)
  }

  function skip(): void {
    skipped = true
    answerPrompt(sessionId)
  }
</script>

{#if shown && rate}
  {#if variant === 'prompt'}
    <section
      aria-label="Rate this course"
      class="relative flex flex-col items-center gap-1 rounded-xl border border-line bg-surface-1 px-4 py-3 text-center {cls}"
    >
      <h2 class="text-body font-semibold">{thanked ? 'Thanks for rating!' : 'How was this course?'}</h2>
      <StarPicker value={rate.myRating} onpick={(stars: number) => void pick(stars)} disabled={busy} />
      <p class="text-caption text-text-dim" role="status">
        {failed ? "Couldn't save your rating." : thanked ? 'You can change it on the game details.' : 'Your rating is anonymous.'}
      </p>
      {#if !thanked}
        <button
          type="button"
          onclick={skip}
          aria-label="Not now"
          class="absolute right-2 top-2 flex size-8 cursor-pointer items-center justify-center rounded-md text-text-dim hover:bg-surface-paused hover:text-text"
        >
          <X size={16} />
        </button>
      {/if}
    </section>
  {:else}
    <section aria-label="Rate this course" class="card flex flex-wrap items-center gap-x-4 gap-y-1 p-4 {cls}">
      <span class="flex flex-col">
        <span class="text-body font-semibold">{rate.myRating ? 'Your rating' : 'Rate this course'}</span>
        <span class="text-caption text-text-dim" role="status"
          >{failed ? "Couldn't save your rating." : thanked ? 'Saved. Thanks!' : 'Anonymous: nobody sees who gave which stars.'}</span
        >
      </span>
      <StarPicker value={rate.myRating} onpick={(stars: number) => void pick(stars)} disabled={busy} size={24} />
    </section>
  {/if}
{/if}
