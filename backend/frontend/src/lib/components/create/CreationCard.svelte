<!--
  One of the user's creations (Create artboard's Your creations): its picture, kind and visibility,
  when it was edited, its name and facts, then Edit, Play and More (Duplicate, Delete). `compact` is
  the phone's row (Create-Phone): a small picture, the name, the tags and the facts on the right; the
  whole row opens the editor.
-->
<script lang="ts">
  import { Ellipsis, Pencil, Play } from '@lucide/svelte'
  import { DropdownMenu } from 'bits-ui'
  import CreationPreview from './CreationPreview.svelte'
  import CreationTags from './CreationTags.svelte'
  import RatingBreakdown from '$lib/components/minigolf/ratings/RatingBreakdown.svelte'
  import { fmtAverage } from '$lib/minigolf/ratings'
  import { editedWhen, type Creation } from '$lib/create/view'

  let {
    item,
    now,
    compact = false,
    onplay,
    onduplicate,
    ondelete,
  }: {
    item: Creation
    now: Date
    compact?: boolean
    onplay: () => void
    onduplicate: () => void
    ondelete: () => void
  } = $props()

  const ITEM = 'flex h-10 cursor-pointer items-center rounded-sm px-[10px] text-label outline-none data-highlighted:bg-surface-paused'
  const BUTTON = 'flex h-10 flex-1 items-center justify-center gap-[7px] rounded-[10px] text-label font-semibold no-underline'
</script>

{#if compact}
  <a href={item.editHref} class="flex items-center gap-3 rounded-xl border border-line p-2.5 text-text no-underline">
    <CreationPreview preview={item.preview} mini class="h-11 w-16 flex-none rounded-lg! p-1.5!" />
    <span class="flex min-w-0 flex-1 flex-col gap-1">
      <span class="truncate text-label font-semibold" title={item.name}>{item.name}</span>
      <span class="flex items-center gap-1.5"><CreationTags kind={item.kind} status={item.status} /></span>
    </span>
    <span class="flex w-[76px] flex-col items-end gap-0.5 text-right text-micro text-text-dim">
      {item.stat ?? `edited ${editedWhen(item.updatedAt, now)}`}
      {#if item.rating}<span class="font-semibold text-text-muted"
          ><span class="text-gold" aria-hidden="true">★</span> {fmtAverage(item.rating.average)}</span
        >{/if}
    </span>
  </a>
{:else}
  <article class="flex flex-col gap-3 rounded-2xl border border-line bg-surface-panel p-3">
    <CreationPreview preview={item.preview} />
    <div class="flex flex-col gap-1.5 px-1">
      <div class="flex items-center gap-1.5">
        <CreationTags kind={item.kind} status={item.status} />
        <span class="ml-auto text-caption text-text-dim">{editedWhen(item.updatedAt, now)}</span>
      </div>
      <h3 class="truncate type-section-title leading-none" title={item.name}>{item.name}</h3>
      <p class="text-small text-text-muted">{item.facts}</p>
      {#if item.rating !== undefined}<RatingBreakdown stats={item.rating} compact />{/if}
    </div>
    <div class="flex gap-2 px-1 pb-1">
      <a href={item.editHref} class="{BUTTON} border border-line-strong text-text"><Pencil size={15} />Edit</a>
      <button type="button" class="{BUTTON} bg-surface-chip text-text disabled:opacity-50" disabled={!item.play} onclick={onplay}
        ><Play size={15} />Play</button
      >
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          aria-label="More for {item.name}"
          class="flex size-10 flex-none items-center justify-center rounded-md border border-line-chip text-ink-2"
        >
          <Ellipsis size={17} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            class="z-60 flex min-w-[180px] flex-col gap-[2px] rounded-xl border border-line-popover bg-surface-hover p-[6px] [box-shadow:0_18px_44px_rgba(0,0,0,0.55)] outline-none"
          >
            <DropdownMenu.Item class={ITEM} onSelect={onduplicate}>Duplicate</DropdownMenu.Item>
            <DropdownMenu.Item class="{ITEM} text-live" onSelect={ondelete}>Delete</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  </article>
{/if}
