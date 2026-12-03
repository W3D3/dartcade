// The Dungeon content new runs play with: the code's, with the admin's saved overrides over it
// (#/admin/dungeon/segments). index.ts sets it at startup, the admin API again on every save.
import { DEFAULT_CONTENT, type DungeonContent } from '../shared/dungeon/content/overrides.js'

let current: DungeonContent = DEFAULT_CONTENT

export const dungeonContent = (): DungeonContent => current

export function setDungeonContent(c: DungeonContent): void {
  current = c
}
