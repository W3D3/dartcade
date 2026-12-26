<script lang="ts">
  // A mode's art in a rounded tile, with all of the art in the middle of it (the art is rarely in the middle of its illustration).
  // `named`: it stands alone, so it is an image with the mode's name; else it sits next to the name and is decoration.
  import { gameTitle } from '$shared/gameNames'
  import { ART_BACKGROUND, headerArt, type GameMode } from '$lib/gameModes'

  let { mode, named = false, class: cls = '' }: { mode: GameMode; named?: boolean; class?: string } = $props()
  const art = $derived(headerArt(mode))
  const title = $derived(gameTitle(mode.id))
</script>

<span
  data-game-art={mode.id}
  role={named ? 'img' : undefined}
  aria-label={named ? title : undefined}
  aria-hidden={named ? undefined : 'true'}
  title={named ? title : undefined}
  class="relative overflow-hidden w-14 h-[50px] md:w-20 md:h-[72px] shrink-0 rounded-key md:rounded-md border border-line {cls}"
  style:background-color={ART_BACKGROUND}
>
  <img src={mode.img} alt="" class="absolute max-w-none" style:width={art.width} style:left={art.left} style:top={art.top} />
</span>
