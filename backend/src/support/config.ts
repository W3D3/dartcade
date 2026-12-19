import { z } from 'zod'
import { SUPPORT_PROVIDERS } from './providers.js'

export interface SupportProvider {
  id: string
  label: string
  description: string
  url: string
}

export interface SupportInfo {
  providers: SupportProvider[]
}

const httpsUrl = z
  .string()
  .trim()
  .pipe(z.url({ protocol: /^https$/ }))

/**
 * The Support page's providers: each `SUPPORT_PROVIDERS` entry whose env variable is an https URL,
 * in the list's order (anything else is left out). Null when none is set, which hides the feature.
 */
export function supportInfo(env: Record<string, string | undefined>): SupportInfo | null {
  const providers = SUPPORT_PROVIDERS.flatMap(({ id, label, description, env: key }) => {
    const url = httpsUrl.safeParse(env[key])
    return url.success ? [{ id, label, description, url: url.data }] : []
  })
  return providers.length > 0 ? { providers } : null
}
