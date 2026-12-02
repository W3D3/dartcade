// Consent for the real-user-monitoring script (RUM_SCRIPT_URL with RUM_CONSENT_REQUIRED): the server then
// only names the URL in <meta name="dartcade-rum">, and the script is loaded here after the visitor accepts.
import { writable } from 'svelte/store'
import { z } from 'zod'
import { deviceStore } from './storage'

export const CONSENT_KEY = 'dartcade.consent'
// Bump when the privacy policy changes what is collected: everyone is asked again
export const CONSENT_VERSION = 1

export type ConsentChoice = 'accepted' | 'declined'

/** Whether the consent banner shows. */
export const consentOpen = writable(false)

/** The script the visitor is asked about; null when this deployment asks nothing (no meta tag). */
export function rumUrl(): string | null {
  return document.querySelector<HTMLMetaElement>('meta[name="dartcade-rum"]')?.content || null
}

/** This browser's choice for the current version; null when it never chose (or chose for an older version). */
const Stored = z.object({ version: z.literal(CONSENT_VERSION), choice: z.enum(['accepted', 'declined']) })

export function storedChoice(): ConsentChoice | null {
  try {
    return Stored.safeParse(JSON.parse(deviceStore()?.getItem(CONSENT_KEY) ?? 'null')).data?.choice ?? null
  } catch {
    return null
  }
}

let loaded = false

function apply(choice: ConsentChoice | null): void {
  const url = rumUrl()
  if (!url) return
  if (choice === 'accepted' && !loaded) {
    loaded = true
    const script = document.createElement('script')
    script.src = url
    script.crossOrigin = 'anonymous'
    document.head.prepend(script)
  } else if (choice !== 'accepted' && loaded) {
    stopRum()
  }
}

declare global {
  // Dynatrace's JS API, set by its script
  interface Window {
    dtrum?: { disable?: () => void }
  }
}

// Dynatrace's cookies (dtCookie, dtPC, dtSa, rxVisitor, rxvt, …) and storage entries all start with dt or rx
const RUM_NAME = /^(dt|rx)/

/** Turns the loaded script off and removes what it stored, then reloads the page without it. */
function stopRum(): void {
  try {
    window.dtrum?.disable?.()
  } catch {
    // The reload below stops it anyway
  }
  // A cookie is removed only with the domain it was set for: try the host and each parent domain
  const host = location.hostname.split('.')
  const domains = ['', ...host.slice(0, -1).map((_, i) => `; domain=.${host.slice(i).join('.')}`)]
  for (const name of document.cookie.split(';').map(c => c.split('=')[0].trim())) {
    if (!RUM_NAME.test(name)) continue
    // A date long past: Max-Age=0 expires at exactly now, which a cookie jar may keep for that millisecond (happy-dom does)
    for (const domain of domains) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`
  }
  for (const storage of [deviceStore(), sessionStorage]) {
    for (const key of Object.keys(storage ?? {})) if (RUM_NAME.test(key)) storage?.removeItem(key)
  }
  loaded = false
  location.reload()
}

/**
 * At startup: loads the script after an earlier Accept, else shows the banner when nothing is stored and `ask`.
 * The big screen (its kiosk and the same-origin frame) never asks and follows the choice made in the app,
 * also when another tab or the frame's parent changes it.
 */
export function startConsent({ ask }: { ask: boolean }): () => void {
  if (!rumUrl()) return () => {}
  const choice = storedChoice()
  apply(choice)
  if (!choice && ask) consentOpen.set(true)
  const onStorage = (e: StorageEvent) => {
    if (e.key === CONSENT_KEY) apply(storedChoice())
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

/** Accept or Decline from the banner; stored for this browser. Declining after accepting stops the script. */
export function decide(choice: ConsentChoice): void {
  try {
    deviceStore()?.setItem(CONSENT_KEY, JSON.stringify({ version: CONSENT_VERSION, choice }))
  } catch {
    // Not remembered (storage blocked): the choice applies until the page is left, and the banner asks again
  }
  consentOpen.set(false)
  apply(choice)
}
