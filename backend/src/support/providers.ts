/** Where people can chip in for hosting. The one list: each provider is on the Support page when its env variable holds an https URL. Add a provider here and nowhere else. */
export const SUPPORT_PROVIDERS = [
  { id: 'kofi', label: 'Ko-fi', description: 'One-off tip, card or PayPal', env: 'SUPPORT_KOFI_URL' },
  { id: 'paypal', label: 'PayPal', description: 'One-off, with a PayPal account or a card', env: 'SUPPORT_PAYPAL_URL' },
  { id: 'patreon', label: 'Patreon', description: 'Monthly, no perks', env: 'SUPPORT_PATREON_URL' },
  { id: 'github', label: 'GitHub Sponsors', description: 'Monthly or one-off, through GitHub', env: 'SUPPORT_GITHUB_SPONSORS_URL' },
  { id: 'liberapay', label: 'Liberapay', description: 'Monthly, no perks, no fees', env: 'SUPPORT_LIBERAPAY_URL' },
] as const

export type SupportProviderId = (typeof SUPPORT_PROVIDERS)[number]['id']
