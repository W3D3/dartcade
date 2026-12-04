<!-- Picks an image of the Dungeons & Darts art library by name (the art slug of an artifact): a searchable grid,
     each image still until hovered or focused (then its GIF plays, for a preview only), and Upload new, by
     button or by dropping files. The library comes from lib/dungeon/art/library.ts. -->
<script lang="ts">
  import { onMount } from 'svelte'
  import { Upload } from '@lucide/svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { SearchInput } from '$lib/components/ui/input/index.js'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { artLibrary, artUrl, loadArtLibrary, uploadArt, type DungeonArt } from '$lib/dungeon/art/library'

  let { value = $bindable(null), onpick }: { value?: string | null; onpick?: (art: DungeonArt) => void } = $props()

  let query = $state('')
  let hovered = $state<string | null>(null)
  let error = $state('')
  let busy = $state(false)
  let dragging = $state(false)
  let input = $state<HTMLInputElement | null>(null)

  onMount(() => void loadArtLibrary())

  const shown = $derived($artLibrary.items.filter(a => `${a.name} ${a.slug}`.toLowerCase().includes(query.trim().toLowerCase())))

  function pick(art: DungeonArt): void {
    value = art.slug
    onpick?.(art)
  }

  async function upload(files: File[]): Promise<void> {
    if (!files.length) return
    busy = true
    error = ''
    try {
      const added = await uploadArt(files)
      const last = added.at(-1)
      if (last) pick(last)
    } catch (err) {
      error = err instanceof Error ? err.message : "Couldn't upload the image"
    } finally {
      busy = false
    }
  }
</script>

<div
  role="group"
  aria-label="Art library"
  class="flex flex-col gap-3 rounded-md border border-dashed p-3 {dragging ? 'border-accent bg-accent/10' : 'border-line'}"
  ondragover={e => {
    e.preventDefault()
    dragging = true
  }}
  ondragleave={() => (dragging = false)}
  ondrop={e => {
    e.preventDefault()
    dragging = false
    void upload([...(e.dataTransfer?.files ?? [])])
  }}
>
  <div class="flex flex-wrap items-center gap-2">
    <SearchInput bind:value={query} label="Search images" class="min-w-[180px] grow" />
    <Button variant="outline" size="md" disabled={busy} onclick={() => input?.click()}>
      <Upload size={16} />
      {busy ? 'Uploading…' : 'Upload new'}
    </Button>
    <input
      bind:this={input}
      type="file"
      multiple
      accept="image/png,image/gif"
      class="hidden"
      aria-label="Choose image files"
      onchange={e => {
        void upload([...(e.currentTarget.files ?? [])])
        e.currentTarget.value = ''
      }}
    />
  </div>
  {#if error}<ErrorText>{error}</ErrorText>{/if}
  {#if $artLibrary.loaded && !$artLibrary.items.length}
    <p class="text-small text-text-muted">The library is empty. Drop a PNG or a GIF here, or use Upload new.</p>
  {:else}
    <ul class="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2" aria-label="Images">
      {#each shown as art (art.slug)}
        <li>
          <button
            type="button"
            aria-pressed={value === art.slug}
            title={art.name}
            class="flex w-full flex-col items-center gap-1 rounded-md border p-2 text-caption hover:bg-bg focus-visible:outline-2 {value ===
            art.slug
              ? 'border-accent bg-accent/10'
              : 'border-line'}"
            onclick={() => pick(art)}
            onpointerenter={() => (hovered = art.slug)}
            onpointerleave={() => (hovered = null)}
            onfocus={() => (hovered = art.slug)}
            onblur={() => (hovered = null)}
          >
            <img
              src={artUrl(art, hovered === art.slug && art.kind === 'gif' ? 'gif' : 'png')}
              alt=""
              width={art.width}
              height={art.height}
              class="size-12 [image-rendering:pixelated]"
            />
            <span class="w-full truncate">{art.name}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>
