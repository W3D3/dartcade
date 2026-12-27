/** Settings' sections, in the section nav's order (Settings board); each is `#/settings/<id>`. */
export const SETTINGS_SECTIONS = [
  { id: 'profile', label: 'Profile' },
  { id: 'game', label: 'Game preferences' },
  { id: 'boards', label: 'Boards' },
  { id: 'lights', label: 'Lights', flag: 'lights.enabled' },
  { id: 'caller', label: 'Caller & sounds' },
  { id: 'webhooks', label: 'Webhooks', flag: 'webhooks.enabled' },
] as const

/** Old section ids and where they live now: the address still opens, and Settings replaces it. */
export const MOVED_SECTIONS: Record<string, SettingsSection> = { sounds: 'caller' }

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['id']

/** Where an old section id lives now; null for a current or unknown one. */
export const movedSection = (param: string | undefined): SettingsSection | null =>
  param && Object.hasOwn(MOVED_SECTIONS, param) ? (MOVED_SECTIONS[param] ?? null) : null

/** The section a `#/settings/:section` route shows; null for the bare `#/settings` or an unknown one. */
export function sectionOf(param: string | undefined): SettingsSection | null {
  const id = movedSection(param) ?? param
  return SETTINGS_SECTIONS.find(s => s.id === id)?.id ?? null
}

/** Where the old `#/boards` route goes: the Boards section, keeping its query (`?pair` opens pairing). */
export function boardsRedirect(querystring: string | undefined): string {
  return `/settings/boards${querystring ? `?${querystring}` : ''}`
}
