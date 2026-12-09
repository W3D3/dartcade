// The artifacts as the run on screen has them: names, rarity, text and art an admin may have changed
// (the Artifacts tab). Starts as the code's; every Dungeon snapshot teaches it the artifacts it names
// (`DungeonGame.artifacts`, `learnArtifacts` in DungeonScene), and every screen, tooltip and glossary
// entry reads it, so an edit shows wherever the artifact does.
import type { DungeonGame } from '$lib/api/game-ws'
import { ARTIFACTS } from '$shared/dungeon/content/artifacts'
import { describeArtifact, type ArtifactDef } from '$shared/dungeon/content/artifactRules'

export type ArtifactInfo = DungeonGame['artifacts'][string]

const CODE: Record<string, ArtifactInfo> = Object.fromEntries(
  Object.entries<ArtifactDef>(ARTIFACTS).map(([id, a]) => [
    id,
    { name: a.name, rarity: a.rarity, trigger: a.trigger, description: a.text ?? describeArtifact(a), sprite: a.sprite, art: a.art },
  ]),
)

const live = $state<Record<string, ArtifactInfo>>({})

/** What a snapshot says about its artifacts; later snapshots win. */
export function learnArtifacts(infos: DungeonGame['artifacts']): void {
  for (const [id, info] of Object.entries(infos))
    if (!Object.hasOwn(live, id) || JSON.stringify(live[id]) !== JSON.stringify(info)) live[id] = info
}

/** An artifact as the run has it, else the code's; null for an id neither knows. */
export const artifactInfo = (id: string): ArtifactInfo | null =>
  Object.hasOwn(live, id) ? live[id] : Object.hasOwn(CODE, id) ? CODE[id] : null

/** Whether an id names an artifact the screen can show. */
export const knownArtifact = (id: string): boolean => artifactInfo(id) !== null
