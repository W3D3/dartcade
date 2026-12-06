import { hrefs } from './routes.js'

// Pages a signed-out visitor may open: sign-in, sign-up and their mails' landing pages, the legal texts.

const PUBLIC = /^#\/(login|register|verify|forgot|reset|terms|privacy|imprint)(?:[/?]|$)/

export const isPublicRoute = (hash: string): boolean => PUBLIC.test(hash)

/** The big screen and its frame: a kiosk opens them with no session, so they never send it to the login page. */
export const isBigScreenRoute = (hash: string): boolean => hash.startsWith(hrefs.bigScreen('')) || hash.startsWith(hrefs.bigScreenFrame())
