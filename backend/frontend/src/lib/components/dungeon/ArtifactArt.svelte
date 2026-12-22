<!-- An artifact's picture: its art library image (the still, in whole-number pixel scaling) when the library has it,
     else its pixel sprite. It plays the image's GIF once when the artifact triggers (lib/dungeon/art/trigger.ts),
     then rests on the still; with reduced motion, or for a still image, a ring flashes instead. -->
<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import { artifactInfo } from '$lib/dungeon/artifactInfo.svelte'
  import { artLibrary, artUrl, ensureArtLibrary } from '$lib/dungeon/art/library'
  import { OnePlay, FALLBACK_MS, freshGifUrl } from '$lib/dungeon/art/playback'
  import { artifactFired } from '$lib/dungeon/art/trigger'
  import { reducedMotion } from '$lib/dungeon/fx/effects'
  import { ALL_SPRITES, isSpriteId } from '$lib/dungeon/sprites'
  import PixelSprite from './PixelSprite.svelte'

  let { id, scale = 3, outline = null }: { id: string; scale?: number; outline?: string | null } = $props()

  const info = $derived(artifactInfo(id))
  // An admin's new artifact borrows a built-in one's pixel sprite
  const sprite = $derived(info && isSpriteId(info.sprite) ? info.sprite : 'pinCushion')
  const slug = $derived<string | undefined>(info?.art)
  const art = $derived(slug ? $artLibrary.items.find(a => a.slug === slug) : undefined)
  // About the size the artifact's pixel sprite has at this scale (14 px wide: scale 2 is 28 px, 3 is 42, 4 is 56), in
  // whole pixels of the art: half size for a small sprite, else 1x, 2x, ...
  const size = $derived.by(() => {
    if (!art) return 0
    const px = ALL_SPRITES[sprite].w * scale
    return px < art.width * 0.75 ? art.width / 2 : art.width * Math.max(1, Math.round(px / art.width))
  })

  // The rarity outline follows the picture's silhouette: its alpha moved one art pixel each way (never diagonally), filled with the colour
  const px = $derived(art ? Math.max(1, Math.round(size / art.width)) : 1)
  const uid = $props.id()
  const filterId = `art-outline-${uid}`

  let shown = $state<{ src: string; ring: boolean } | null>(null)
  let play: OnePlay | null = null
  let seen = 0

  onMount(() => void ensureArtLibrary())

  $effect(() => {
    const a = art
    play?.destroy()
    play = null
    shown = null
    if (!a) return
    const still = artUrl(a, 'png')
    shown = { src: still, ring: false }
    play = new OnePlay({
      still,
      gif: a.kind === 'gif' ? { ms: a.durationMs ?? FALLBACK_MS, url: () => freshGifUrl(a), revoke: u => URL.revokeObjectURL(u) } : null,
      reduced: reducedMotion,
      show: v => (shown = v),
    })
  })

  // A trigger of this artifact; one that fired before this one was drawn doesn't play
  seen = $artifactFired.n
  $effect(() => {
    const f = $artifactFired
    if (f.n === seen) return
    seen = f.n
    if (f.id === id) play?.trigger()
  })

  onDestroy(() => play?.destroy())
</script>

{#if art && shown}
  {#if outline && !shown.ring}
    <svg width="0" height="0" class="absolute" aria-hidden="true">
      <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">
        {#each [[px, 0], [-px, 0], [0, px], [0, -px]] as [dx, dy], i (i)}
          <feOffset in="SourceAlpha" {dx} {dy} result="o{i}" />
        {/each}
        <feMerge result="grown"><feMergeNode in="o0" /><feMergeNode in="o1" /><feMergeNode in="o2" /><feMergeNode in="o3" /></feMerge>
        <feFlood flood-color={outline} />
        <feComposite in2="grown" operator="in" result="line" />
        <feMerge><feMergeNode in="line" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
    </svg>
  {/if}
  <img
    src={shown.src}
    alt=""
    width={size}
    height={(size * art.height) / art.width}
    data-testid="artifact-art"
    data-ring={shown.ring || undefined}
    data-outline={(outline && !shown.ring) || undefined}
    class="block rounded-sm [image-rendering:pixelated]"
    style:box-shadow={shown.ring ? '0 0 0 3px var(--color-dg-gold, #f2c14e)' : null}
    style:filter={outline && !shown.ring ? `url(#${filterId})` : null}
  />
{:else}
  <PixelSprite id={sprite} {scale} {outline} />
{/if}
