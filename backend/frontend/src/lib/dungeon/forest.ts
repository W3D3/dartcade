import bg from '$lib/assets/dungeon/forest/bg.png'
import far from '$lib/assets/dungeon/forest/far-trees.png'
import mid from '$lib/assets/dungeon/forest/mid-trees.png'
import close from '$lib/assets/dungeon/forest/close-trees.png'

// The Forest stage's four layers, back to front (Parallax Demon Woods by David Marah, see
// lib/assets/dungeon/forest/CREDITS.md). `ratio` is the picture's width over its height (all 272 px
// tall); `seconds` is one drift across a picture's width: the nearer, the faster.
export const FOREST_LAYERS = [
  { id: 'bg', src: bg, ratio: 480 / 272, seconds: 240 },
  { id: 'far', src: far, ratio: 592 / 272, seconds: 160 },
  { id: 'mid', src: mid, ratio: 592 / 272, seconds: 100 },
  { id: 'close', src: close, ratio: 592 / 272, seconds: 60 },
] as const
