// Which artifact just triggered, for every ArtifactArt on screen (the hero plates, the loadout, the pop rows): the
// battle publishes a trigger as its beat plays, the art of that artifact plays its GIF once.
import { writable } from 'svelte/store'

export const artifactFired = writable<{ id: string; n: number }>({ id: '', n: 0 })

export const fireArtifact = (id: string): void => artifactFired.update(f => ({ id, n: f.n + 1 }))
