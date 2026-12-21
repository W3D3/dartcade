<script lang="ts">
  // A player's picture with the frame they equipped round it (and whatever else sits on the picture's
  // edge, such as a status ring, as children): the profile card's and the admin users list's.
  import type { Snippet } from 'svelte'
  import Avatar from '../Avatar.svelte'
  import CardFrame from './CardFrame.svelte'
  import type { Face } from '$lib/face'

  let {
    name,
    face,
    size,
    frame,
    style,
    children,
  }: { name: string; face: Face; size: number; frame: string; style?: string; children?: Snippet } = $props()
</script>

<span class="relative flex shrink-0 rounded-full" style="width: {size}px; height: {size}px;{style ? ` ${style}` : ''}">
  <Avatar {name} {face} {size} />
  <CardFrame {frame} />
  {@render children?.()}
</span>
