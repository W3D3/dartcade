<!-- Admin Dungeons & Darts art library (`#/admin/dungeon/art`): the images artifacts show. List, upload (a PNG, a GIF
     or both; drop files anywhere on the card), rename, delete (refused while an artifact uses it). -->
<script lang="ts">
  import { onMount } from 'svelte'
  import { push } from 'svelte-spa-router'
  import { Trash, Upload } from '@lucide/svelte'
  import Layout from '$lib/components/Layout.svelte'
  import PageMain from '$lib/components/PageMain.svelte'
  import PageTitle from '$lib/components/PageTitle.svelte'
  import ErrorText from '$lib/components/ErrorText.svelte'
  import { Button } from '$lib/components/ui/button/index.js'
  import { currentUser } from '$lib/auth'
  import { dungeonArtTrail } from '$lib/admin/breadcrumbs'
  import { formatBytes } from '$lib/admin/system'
  import { artLibrary, artUrl, deleteArt, loadArtLibrary, renameArt, uploadArt } from '$lib/dungeon/art/library'

  // Not an admin: nothing to see here (signed-out users are sent to the login page by App)
  $effect(() => {
    if ($currentUser && !$currentUser.isAdmin) void push('/')
  })

  let error = $state('')
  let busy = $state(false)
  let input = $state<HTMLInputElement | null>(null)

  onMount(() => void loadArtLibrary())

  async function upload(files: File[]): Promise<void> {
    if (!files.length) return
    busy = true
    error = ''
    try {
      await uploadArt(files)
    } catch (err) {
      error = err instanceof Error ? err.message : "Couldn't upload the image"
    } finally {
      busy = false
    }
  }

  async function rename(slug: string, name: string, previous: string): Promise<void> {
    if (!name.trim() || name === previous) return
    error = (await renameArt(slug, name)) ?? ''
  }

  async function remove(slug: string, name: string): Promise<void> {
    if (!confirm(`Delete ${name}?`)) return
    error = (await deleteArt(slug)) ?? ''
  }
</script>

<Layout title="Dungeon art">
  {#if $currentUser?.isAdmin}
    <PageMain>
      <header class="flex flex-wrap items-end justify-between gap-3">
        <PageTitle
          as="div"
          trail={dungeonArtTrail()}
          title="Dungeon art"
          sub="Images for artifacts: a still, and a GIF that plays when the artifact triggers"
        />
        <Button variant="outline" size="md" disabled={busy} onclick={() => input?.click()}>
          <Upload size={16} />
          {busy ? 'Uploading…' : 'Upload'}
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
      </header>
      {#if error}<ErrorText>{error}</ErrorText>{/if}
      <p class="text-small text-text-muted">{$artLibrary.items.length} of {$artLibrary.max} images</p>
      <ul class="flex flex-col divide-y divide-line rounded-md border border-line">
        {#each $artLibrary.items as art (art.slug)}
          <li class="flex flex-wrap items-center gap-3 p-3">
            <img src={artUrl(art, 'png')} alt="" width={art.width} height={art.height} class="size-12 [image-rendering:pixelated]" />
            <div class="flex min-w-0 grow flex-col gap-1">
              <input
                aria-label="Name of {art.slug}"
                value={art.name}
                maxlength="60"
                class="min-w-0 rounded-sm border border-transparent bg-transparent px-1 text-label text-text hover:border-line focus:border-line-3"
                onchange={e => void rename(art.slug, e.currentTarget.value, art.name)}
              />
              <span class="px-1 text-caption text-text-muted">
                {art.slug} · {art.width}×{art.height} · {art.kind === 'gif'
                  ? `animated, ${((art.durationMs ?? 0) / 1000).toFixed(1)} s`
                  : 'still'} ·
                {formatBytes(art.bytes)} · {art.uses.length ? `used by ${art.uses.join(', ')}` : 'unused'}
              </span>
            </div>
            <Button
              variant="outline"
              size="md"
              aria-label="Delete {art.name}"
              title={art.uses.length ? 'In use by an artifact' : 'Delete'}
              disabled={art.uses.length > 0}
              onclick={() => void remove(art.slug, art.name)}
            >
              <Trash size={16} />
            </Button>
          </li>
        {:else}
          <li class="p-4 text-small text-text-muted">
            The library is empty. Upload images, or run scripts/import-dungeon-art.mjs (DEVELOPMENT.md, Dungeon art).
          </li>
        {/each}
      </ul>
    </PageMain>
  {/if}
</Layout>
