// Admin Cosmetics page (`#/admin/cosmetics`): every cosmetic in the shared catalogue
// ($shared/progression.js PERKS), grouped by kind, with where it comes from.
import { PERKS, PERK_KINDS, obtainable, unlockText, type Perk, type PerkKind } from '$shared/progression.js'
import { KIND_LABEL } from '$lib/progress/look'

export type Source = 'Starter' | 'Level track' | 'Streak' | 'Ranked' | 'Donation' | 'Not unlockable yet'

/** Where a cosmetic comes from: everyone's from the start (level 1), earned, or given for a donation; a challenge one can't be earned yet. */
export function sourceOf(p: Perk): Source {
  if ('grant' in p.unlock) return 'Donation'
  if (!obtainable(p)) return 'Not unlockable yet'
  if ('level' in p.unlock) return p.unlock.level === 1 ? 'Starter' : 'Level track'
  return 'streak' in p.unlock ? 'Streak' : 'Ranked'
}

/** How a cosmetic unlocks, a track reward with its track: 'season-1 · Level 14', '14-day streak'. */
export const unlockLine = (p: Perk): string => ('track' in p.unlock ? `${p.unlock.track} · ` : '') + unlockText(p.unlock)

export type CosmeticGroup = { kind: PerkKind; label: string; perks: Perk[] }

/** The cosmetics matching `query` (name, id, unlock or source; any case), one group per kind in catalogue order. */
export function cosmeticGroups(query: string): CosmeticGroup[] {
  const q = query.trim().toLowerCase()
  const hit = (p: Perk) => !q || [p.name, p.id, unlockLine(p), sourceOf(p)].some(s => s.toLowerCase().includes(q))
  return PERK_KINDS.map(kind => ({ kind, label: KIND_LABEL[kind].many, perks: PERKS.filter(p => p.kind === kind && hit(p)) }))
}
