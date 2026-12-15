import { test as base, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { execFileSync } from 'child_process'
import path from 'path'
import { fileURLToPath } from 'url'
import { quietCallouts } from './callouts.js'
import { E2E_ORIGIN } from './origin.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** Runs SQL in the e2e stack's database. */
export function psql(sql: string): void {
  execFileSync('docker', ['compose', '-f', 'docker-compose.e2e.yaml', 'exec', '-T', 'postgres', 'psql', '-U', 'dartgames', '-d', 'dartgames', '-c', sql], {
    cwd: root,
    stdio: 'pipe',
  })
}

/** Gives a user better-auth's admin role in the e2e stack's database, as a deployment would. */
export function makeAdmin(email: string): void {
  psql(`UPDATE "user" SET role = 'admin' WHERE email = '${email}'`)
}


export { expect }

export const test = base.extend<{ authedPage: Page; adminPage: Page }>({
  context: async ({ context }, use) => {
    await quietCallouts(context)
    await use(context)
  },
  authedPage: async ({ page }, use, testInfo) => {
    const ts = Date.now()
    const email = `e2e-${testInfo.workerIndex}-${ts}@test.local`
    const password = 'TestPass1!'
    const name = `e2e${testInfo.workerIndex}-${ts.toString(36)}`

    // Register via API (Origin header satisfies better-auth CSRF check)
    const signUp = await page.request.post(`${E2E_ORIGIN}/api/auth/sign-up/email`, {
      data: { name, email, password, acceptTerms: true },
      headers: { Origin: E2E_ORIGIN },
    })
    expect(signUp.ok(), `sign-up failed: ${signUp.status()} ${await signUp.text()}`).toBeTruthy()

    // Sign in — session cookie is set for localhost:5173 via Vite proxy
    const signIn = await page.request.post(`${E2E_ORIGIN}/api/auth/sign-in/email`, {
      data: { email, password },
      headers: { Origin: E2E_ORIGIN },
    })
    expect(signIn.ok(), `sign-in failed: ${signIn.status()} ${await signIn.text()}`).toBeTruthy()

    await use(page)
  },
  /** Signed in as an e2e admin (role 'admin', set in the DB): sees admin pages and flagged-on modes.
   *  One admin per parallel worker: tests that start a game as the admin mustn't meet each other's games. */
  adminPage: async ({ page }, use, testInfo) => {
    const email = `e2e-admin-${testInfo.parallelIndex}@test.local`
    const password = 'TestPass1!'
    const headers = { Origin: E2E_ORIGIN }
    // Signing up again in a later test fails (the user exists): only the sign-in must succeed
    await page.request.post(`${E2E_ORIGIN}/api/auth/sign-up/email`, { data: { name: `e2eadmin${testInfo.parallelIndex}`, email, password, acceptTerms: true }, headers })
    makeAdmin(email)
    const signIn = await page.request.post(`${E2E_ORIGIN}/api/auth/sign-in/email`, { data: { email, password }, headers })
    expect(signIn.ok(), `admin sign-in failed: ${signIn.status()}`).toBeTruthy()
    await use(page)
  },
})
