<!--
  Start something new (Create, Create-Phone artboards): Mission, Minigolf hole, Minigolf course, each
  with what it is, a picture and its New button. A kind whose flag is off is left out. `compact` is the
  phone's row: picture, name, one line and a + button. The hole and course are made by the page, which
  then opens the editor.
-->
<script lang="ts">
  import { Flag, ListChecks, Plus, Route } from '@lucide/svelte'
  import type { Component } from 'svelte'
  import CreationPreview from './CreationPreview.svelte'
  import type { Creation } from '$lib/create/view'
  import { hrefs } from '$lib/routes'
  import { greenhornCourse } from '$shared/minigolf/courses/greenhorn'

  let {
    missions,
    golf,
    compact = false,
    busy = false,
    onhole,
    oncourse,
  }: { missions: boolean; golf: boolean; compact?: boolean; busy?: boolean; onhole: () => void; oncourse: () => void } = $props()

  type Start = {
    id: string
    title: string
    action: string
    blurb: string
    short: string
    icon: Component
    color: string
    preview: Creation['preview']
    start: { href: string } | { onclick: () => void }
  }

  const sample = greenhornCourse.holes
  const starts = $derived<Start[]>([
    ...(missions
      ? [
          {
            id: 'mission',
            title: 'Mission',
            action: 'New mission',
            blurb: 'A practice challenge made of steps: checkouts, streaks, marks, visits. Play it solo or race your friends’ times.',
            short: 'Steps like checkouts, streaks and marks.',
            icon: ListChecks,
            color: 'text-accent',
            preview: { kind: 'steps' as const, steps: ['Check out 170 in 8 darts', 'Hit S20 9 times in a row', 'D11 → Bull → D6'] },
            start: { href: hrefs.missionNew() },
          },
        ]
      : []),
    ...(golf
      ? [
          {
            id: 'hole',
            title: 'Minigolf hole',
            action: 'New hole',
            blurb: 'Draw the outline, then add walls, bumpers, slopes and the cup. Test-putt it with real darts.',
            short: 'Outline, walls, bumpers, slopes.',
            icon: Flag,
            color: 'text-ice',
            preview: { kind: 'holes' as const, holes: [sample[3]] },
            start: { onclick: onhole },
          },
          {
            id: 'course',
            title: 'Minigolf course',
            action: 'New course',
            blurb: 'Line up 3 to 18 holes. Use your own or copy one from the library; par adds up by itself.',
            short: 'Line up 3 to 18 holes.',
            icon: Route,
            color: 'text-clock',
            preview: { kind: 'holes' as const, holes: sample.slice(0, 4) },
            start: { onclick: oncourse },
          },
        ]
      : []),
  ])
</script>

{#snippet button(s: Start, cls: string, label: string)}
  {#if 'href' in s.start}
    <a href={s.start.href} class={cls} aria-label={label}><Plus size={compact ? 17 : 18} strokeWidth={2.6} />{compact ? '' : s.action}</a>
  {:else}
    <button type="button" class={cls} aria-label={label} disabled={busy} onclick={s.start.onclick}
      ><Plus size={compact ? 17 : 18} strokeWidth={2.6} />{compact ? '' : s.action}</button
    >
  {/if}
{/snippet}

{#if compact}
  <ul class="flex flex-col gap-3" aria-label="Start something new">
    {#each starts as s (s.id)}
      <li class="flex items-center gap-3 card p-3">
        <CreationPreview preview={s.preview} mini class="h-16 w-24 flex-none rounded-md! p-2!" />
        <span class="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span class="flex items-center gap-1.5 {s.color}">
            <s.icon size={16} aria-hidden="true" />
            <span class="font-display text-player-name leading-none font-bold text-text uppercase">{s.title}</span>
          </span>
          <span class="text-small text-text-muted">{s.short}</span>
        </span>
        {@render button(
          s,
          'flex size-9 flex-none items-center justify-center rounded-[10px] bg-accent text-accent-fg disabled:opacity-50',
          s.action,
        )}
      </li>
    {/each}
  </ul>
{:else}
  <ul class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" aria-label="Start something new">
    {#each starts as s (s.id)}
      <li class="flex min-w-0 flex-col gap-3.5 rounded-panel border border-line-2 bg-surface-panel p-5 md:max-lg:odd:last:col-span-2">
        <div class="flex items-center gap-3">
          <span class="flex size-11 items-center justify-center rounded-xl border border-line-2 bg-surface-active {s.color}">
            <s.icon size={22} aria-hidden="true" />
          </span>
          <h2 class="min-w-0 type-card-title">{s.title}</h2>
        </div>
        <p class="min-h-[63px] text-label text-ink-2">{s.blurb}</p>
        <CreationPreview preview={s.preview} class="h-32" />
        {@render button(
          s,
          'mt-auto flex h-[46px] items-center justify-center gap-2 rounded-xl bg-accent type-cta text-accent-fg no-underline uppercase disabled:opacity-50',
          s.action,
        )}
      </li>
    {/each}
  </ul>
{/if}
