<!--
  The course reports page's Ratings section, for admins and moderators: every rated course (the most
  rated first) and, opened, who rated it and how. Remove takes one rating out, with an optional
  reason kept in the audit trail. Players and authors never see who rated; this is the only place.
-->
<script lang="ts">
  import { onMount } from 'svelte'
  import { ChevronDown } from '@lucide/svelte'
  import LoadingBlock from '$lib/components/LoadingBlock.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import ReasonModal from '$lib/components/admin/ReasonModal.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import Stars from '$lib/components/minigolf/ratings/Stars.svelte'
  import { dayMonth, plural } from '$lib/fmt'
  import { fmtAverage, loadRatedCourses, loadRaters, removeRating, type RatedCourse, type Rater } from '$lib/minigolf/ratings'

  let courses = $state<RatedCourse[] | null>(null)
  let error = $state('')
  let open = $state<string | null>(null)
  let raters = $state<Rater[] | null>(null)
  let asking = $state<{ course: RatedCourse; rater: Rater } | null>(null)

  async function refresh(): Promise<void> {
    const list = await loadRatedCourses()
    if (list === null) error = "Couldn't load the ratings."
    else {
      courses = list
      error = ''
    }
  }
  onMount(() => void refresh())

  async function toggle(id: string): Promise<void> {
    raters = null
    open = open === id ? null : id
    if (open) raters = await loadRaters(id)
  }

  async function remove(reason: string): Promise<void> {
    const target = asking
    asking = null
    if (!target) return
    if (!(await removeRating(target.course.id, target.rater.userId, reason))) error = "Couldn't remove the rating."
    raters = await loadRaters(target.course.id)
    await refresh()
  }
</script>

<section class="flex flex-col gap-3" aria-label="Course ratings">
  <h2 class="text-micro label-caps text-text-dim">Ratings</h2>
  {#if error}<ErrorText>{error}</ErrorText>{/if}
  {#if courses === null}
    <LoadingBlock rows={2} label="Loading the ratings" onretry={() => void refresh()} />
  {:else if courses.length === 0}
    <p class="text-label text-text-muted">No course has a rating yet.</p>
  {:else}
    <ul class="flex flex-col gap-2">
      {#each courses as c (c.id)}
        <li class="card flex flex-col">
          <button
            type="button"
            aria-expanded={open === c.id}
            onclick={() => void toggle(c.id)}
            class="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 p-4 text-left"
          >
            <span class="flex min-w-0 flex-1 basis-[200px] flex-col">
              <span class="truncate text-body-lg font-semibold">{c.name || 'Untitled'}</span>
              <span class="text-small text-text-muted">by {c.authorName ?? 'Dartcade'} · {plural(c.ratings, 'rating')}</span>
            </span>
            {#if c.stats}
              <span class="flex items-center gap-1.5 text-label font-semibold"
                ><Stars value={c.stats.average} />{fmtAverage(c.stats.average)}</span
              >
            {/if}
            <ChevronDown size={18} class="text-text-dim transition-transform {open === c.id ? 'rotate-180' : ''}" aria-hidden="true" />
          </button>
          {#if open === c.id}
            <div class="border-t border-line px-4 pb-4 pt-3">
              {#if raters === null}
                <LoadingBlock rows={2} label="Loading who rated" />
              {:else}
                <ul class="flex flex-col gap-2" aria-label="Who rated {c.name}">
                  {#each raters as r (r.userId)}
                    <li class="flex flex-wrap items-center gap-x-3 gap-y-1 text-label">
                      <span class="min-w-0 flex-1 basis-[140px] truncate font-semibold">{r.name}</span>
                      <Stars value={r.stars} />
                      <span class="text-caption text-text-dim"
                        >{dayMonth(new Date(r.updatedAt))}{r.counts ? '' : ' · not counted: no valid game'}</span
                      >
                      <Button variant="outline" size="sm" onclick={() => (asking = { course: c, rater: r })}>Remove</Button>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

{#if asking}
  <ReasonModal
    title="Remove {asking.rater.name}'s rating?"
    subtitle="Their {plural(asking.rater.stars, 'star')} on “{asking.course.name}” leave the average. They can rate the course again."
    confirmLabel="Remove"
    onconfirm={(reason: string) => void remove(reason)}
    oncancel={() => (asking = null)}
  />
{/if}
