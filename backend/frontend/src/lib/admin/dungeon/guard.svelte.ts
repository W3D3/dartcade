// The unsaved-changes guard of the Dungeons & Darts admin page: an editor tab registers what tells it has a draft that differs from what
// is saved, and the page asks before it leaves the tab, or the page, with one.
let dirty: (() => boolean) | null = null

/** Registers the open tab's check; returns what unregisters it (call it when the tab goes). */
export function guardUnsaved(isDirty: () => boolean): () => void {
  dirty = isDirty
  return () => {
    if (dirty === isDirty) dirty = null
  }
}

export const hasUnsaved = (): boolean => dirty?.() ?? false

/** True when leaving loses nothing, or the admin agreed to lose it. */
export const confirmLeave = (): boolean => !hasUnsaved() || confirm('This tab has unsaved changes. Leave and lose them?')
