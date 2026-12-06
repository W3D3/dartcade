// Consent for the real-user-monitoring script (RUM_SCRIPT_URL with RUM_CONSENT_REQUIRED): the server then
// only names the URL in <meta name="dartcade-rum">, and the script is loaded here after the visitor accepts.
import { writable } from 'svelte/store'
import { z } from 'zod'
import { api as defaultApi } from './api/client.js'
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

/** A choice with when it was made and for which wording of the policy; kept on the device and on the account. */
export type Decision = { choice: ConsentChoice; at: string; version: number }

// A choice stored before timestamps existed counts as the oldest one
const Stored = z.object({
  version: z.literal(CONSENT_VERSION),
  choice: z.enum(['accepted', 'declined']),
  at: z.string().default(new Date(0).toISOString()),
  // Who chose, when signed in: consent is per person, so another account never inherits it
  userId: z.string().nullable().default(null),
})

/** This browser's decision for the current version; null when it never chose (or chose for an older version). */
export function storedDecision(): (Decision & { userId: string | null }) | null {
  try {
    return Stored.safeParse(JSON.parse(deviceStore()?.getItem(CONSENT_KEY) ?? 'null')).data ?? null
  } catch {
    return null
  }
}

export const storedChoice = (): ConsentChoice | null => storedDecision()?.choice ?? null

function writeDevice(d: Decision, userId: string | null): void {
  try {
    deviceStore()?.setItem(CONSENT_KEY, JSON.stringify({ ...d, userId }))
  } catch {
    // Not remembered (storage blocked): the choice applies until the page is left, and the banner asks again
  }
}

/**
 * Which decision applies when the device and the account may each hold one: the newest wins, and the
 * older side is overwritten. A decision for another version of the policy is no decision.
 */
export function reconcile(device: Decision | null, account: Decision | null): { use: Decision | null; upload: Decision | null } {
  const valid = (d: Decision | null) => (d?.version === CONSENT_VERSION ? d : null)
  const dev = valid(device)
  const acc = valid(account)
  if (acc && (!dev || Date.parse(acc.at) > Date.parse(dev.at))) return { use: acc, upload: null }
  if (dev && (!acc || Date.parse(dev.at) > Date.parse(acc.at))) return { use: dev, upload: dev }
  return { use: dev, upload: null }
}

type Api = Pick<typeof defaultApi, 'GET' | 'PUT'>

let accountId: string | null = null
let settle!: () => void
const settled = new Promise<void>(resolve => (settle = resolve))
/** Nobody is signed in (or it is known the account holds nothing to wait for): the banner may show. */
export const settleConsent = (): void => settle()

async function putAccount({ choice, at, version }: Decision, api: Api): Promise<void> {
  await api.PUT('/api/me/preferences', { body: { rumConsent: { choice, at, version } } })
}

/**
 * For a signed-in user, makes the choice follow the account: applies the account's decision to a device
 * that has none (and keeps the banner away), uploads a device decision the account lacks, and lets the
 * newest win when both exist. A device that already loaded the script keeps it until the page reloads.
 */
export async function syncAccountConsent(userId: string | null, api: Api = defaultApi): Promise<void> {
  accountId = userId
  if (!userId || !rumUrl()) return
  try {
    const { data } = await api.GET('/api/me/preferences')
    if (accountId !== userId) return
    const account = data?.rumConsent ?? null
    const stored = storedDecision()
    // Another account's choice on this browser is nobody's here: forget it and ask this person
    const foreign = stored?.userId != null && stored.userId !== userId
    const device = foreign ? null : stored
    const { use, upload } = reconcile(device, account)
    if (use && use !== device) writeDevice(use, userId)
    else if (upload) writeDevice(upload, userId)
    else if (foreign) {
      try {
        deviceStore()?.removeItem(CONSENT_KEY)
      } catch {
        // Not removable (storage blocked): the banner below still asks
      }
    }
    if (use) {
      consentOpen.set(false)
      apply(use.choice)
    } else if (foreign) {
      apply(null)
      consentOpen.set(true)
    }
    if (upload) await putAccount(upload, api)
  } finally {
    settle()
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
export function startConsent({ ask, wait = false }: { ask: boolean; wait?: boolean }): () => void {
  if (!rumUrl()) return () => {}
  const choice = storedChoice()
  // `wait`: hold the script and the banner until the account's choice is known (at most 2 s), so a
  // withdrawal made on another device is seen before anything loads and the banner doesn't flash
  const ready = wait ? Promise.race([settled, new Promise(r => setTimeout(r, 2000))]) : null
  if (ready && choice) void ready.then(() => apply(storedChoice()))
  else apply(choice)
  if (!choice && ask) {
    if (ready) void ready.then(() => storedChoice() || consentOpen.set(true))
    else consentOpen.set(true)
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === CONSENT_KEY) apply(storedChoice())
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

/** Accept or Decline from the banner; stored for this browser and, when signed in, the account. Declining after accepting stops the script. */
export function decide(choice: ConsentChoice, api: Api = defaultApi): void {
  const d: Decision = { choice, at: new Date().toISOString(), version: CONSENT_VERSION }
  writeDevice(d, accountId)
  consentOpen.set(false)
  if (!accountId) {
    apply(choice)
    return
  }
  // Saved before applying: withdrawing reloads the page, which would cut the request off
  void putAccount(d, api).finally(() => apply(choice))
}
