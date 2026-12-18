<script lang="ts">
  // One game of the Coach page's list (Coach-Review, grouped by game): its title, ranked or lobby,
  // rules and when, the legs you won of it and the result, then its legs, each with its result,
  // darts, average, skill letters and what the coach found. Open at first; the header folds it.
  // `first`: the newest game, whose newest leg gets the accent Review button.
  import { ChevronDown, Sparkles } from '@lucide/svelte'
  import { Collapsible } from 'bits-ui'
  import { dec1 } from '$lib/fmt'
  import { hrefs } from '$lib/routes'
  import type { CoachLegRow } from '$lib/api'
  import { Button } from '$lib/components/ui/button'
  import { coachFound, gameLine, legsLine, vsLine, LEG_COLUMNS as COLUMNS, type CoachGame } from '$lib/coach/list'
  import Pill from './Pill.svelte'
  import GradeLetters from './GradeLetters.svelte'

  let { game, now, first = false }: { game: CoachGame; now: Date; first?: boolean } = $props()
</script>

{#snippet resultPill(won: boolean | null)}
  {#if won !== null}<Pill label={won ? 'Won' : 'Lost'} tone={won ? 'lime' : 'bad'} />{/if}
{/snippet}

{#snippet found(row: CoachLegRow)}
  <span class="flex flex-wrap gap-1.5">
    {#each coachFound(row) as p (p.label)}<Pill {...p} />{/each}
  </span>
{/snippet}

{#snippet review(row: CoachLegRow, accent: boolean)}
  <Button
    href={hrefs.coachLeg(row.gameId, row.leg)}
    variant={accent ? 'accent' : 'outline'}
    class="h-[38px] gap-1.5 text-body font-semibold"
    aria-label="Review leg {row.leg + 1} {vsLine(row.opponents)}"
  >
    <Sparkles size={16} />Review
  </Button>
{/snippet}

<Collapsible.Root open class="rounded-lg border border-surface-inset">
  <Collapsible.Trigger
    class="group flex w-full items-center gap-3 rounded-lg px-3.5 py-3 text-left hover:bg-surface-drop"
    aria-label="{vsLine(game.opponents)}, {gameLine(game, now)}"
  >
    <ChevronDown size={18} class="flex-none text-text-dim transition-transform group-data-[state=closed]:-rotate-90" />
    <span class="flex min-w-0 grow flex-col gap-0.5">
      <span class="truncate text-[16px] font-semibold">{vsLine(game.opponents)}</span>
      <span class="text-[12.5px] text-text-dim">{gameLine(game, now)}</span>
    </span>
    <span class="flex flex-none items-center gap-3">
      <span class="hidden text-small text-text-muted sm:inline">{legsLine(game)}</span>
      {@render resultPill(game.gameWon)}
    </span>
  </Collapsible.Trigger>
  <Collapsible.Content>
    <p class="px-3.5 pb-1 text-small text-text-muted sm:hidden">{legsLine(game)}</p>
    <ul class="flex flex-col">
      {#each game.legs as row, i (row.leg)}
        {@const lead = first && i === 0}
        {@const avg = dec1(row.average)}
        <li class="border-t border-surface-inset">
          <!-- Desktop: one grid row per leg -->
          <div class="hidden items-center gap-3.5 px-3.5 py-2.5 lg:grid {COLUMNS}">
            <span class="text-body font-semibold">Leg {row.leg + 1}</span>
            <span class="justify-self-end">{@render resultPill(row.won)}</span>
            <span class="text-right font-display text-[22px] font-bold"><span class="sr-only">Darts </span>{row.darts}</span>
            <span class="text-right font-display text-[22px] font-bold"><span class="sr-only">Average </span>{avg}</span>
            <GradeLetters {row} />
            {@render found(row)}
            <span class="justify-self-end">{@render review(row, lead)}</span>
          </div>
          <!-- Phones and tablets: the same fields, stacked -->
          <div class="flex flex-col gap-2 p-3 lg:hidden">
            <div class="flex items-center justify-between gap-3">
              <span class="text-body font-semibold">Leg {row.leg + 1}</span>
              {@render resultPill(row.won)}
            </div>
            <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div class="flex items-baseline gap-4 text-small text-text-muted">
                <span><span class="font-display text-[20px] font-bold text-text">{row.darts}</span> darts</span>
                <span><span class="font-display text-[20px] font-bold text-text">{avg}</span> avg</span>
              </div>
              <GradeLetters {row} />
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              {@render found(row)}
              {@render review(row, lead)}
            </div>
          </div>
        </li>
      {/each}
    </ul>
  </Collapsible.Content>
</Collapsible.Root>
