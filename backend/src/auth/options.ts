import type { BetterAuthOptions } from 'better-auth'
import { admin, openAPI } from 'better-auth/plugins'
import { vetto } from 'better-auth-vetto'
import type { Kysely } from 'kysely'
import type { Database } from '../db/schema.js'
import type { MailConfig } from '../mail/config.js'
import type { Mailer } from '../mail/transport.js'
import { deleteMail, resetMail, verifyMail } from '../mail/templates.js'
import { sessionHooks } from './sessionHooks.js'
import { nameHooks } from './nameHooks.js'
import { termsGate } from './termsGate.js'
import { previewGate } from './devAccounts.js'
import { createAuthMiddleware } from 'better-auth/api'
import { bannedSignIn } from './banGate.js'
import { runAccountCleanup } from './cleanup.js'
import { passkeyPlugins } from './passkeys.js'
import type { CountryResolver } from '../geo/country.js'
import { discordProvider, type DiscordConfig } from './discord.js'
import { log } from '../log.js'

export type AuthDeps = {
  db: Kysely<Database>
  mail: MailConfig
  mailer: Mailer | null
  trustedOrigins: string[]
  /** The deployment's public URL (BETTER_AUTH_URL): the passkeys' relying party id is its host, its origin the one they accept. */
  baseURL?: string
  /** Whether the passkeys flag is on for a user; off for everyone when not given. */
  passkeysEnabledFor?: (userId: string) => Promise<boolean>
  /** Unset or null: no Sign in with Discord */
  discord?: DiscordConfig
  /** Fills a new sign-up's country from the connection; none when not given. */
  countryOf?: CountryResolver
}

/** The admin plugin's routes the SPA calls: View as (`lib/admin/impersonate.ts`). */
const VIEW_AS_PATHS = ['/admin/impersonate-user', '/admin/stop-impersonating']

/** better-auth's options: email/password with optional verification, Sign in with Discord if configured, and terms acceptance at sign-up. */
// No return type annotation: it would widen to BetterAuthOptions and lose the plugins' literal
// types (e.g. admin()'s and openAPI()'s own auth.api methods); `satisfies` below checks the shape instead.
export function authOptions({
  db,
  mail,
  mailer,
  trustedOrigins,
  baseURL,
  passkeysEnabledFor = () => Promise.resolve(false),
  discord = null,
  countryOf,
}: AuthDeps) {
  const adminPlugin = admin()
  return {
    database: { db, type: 'pg' as const },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: mail.verification,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 3600,
      sendResetPassword: mailer
        ? // better-auth's sendResetPassword must return a Promise; mailer.send fires without awaiting
          // oxlint-disable-next-line typescript/require-await
          async ({ user, url }: { user: { email: string; name: string }; url: string }) => {
            mailer.send(resetMail(user.email, user.name, url))
          }
        : undefined,
    },
    emailVerification:
      mailer && mail.verification
        ? {
            sendOnSignUp: true,
            // Login sends no callbackURL (passing one makes the client do a full-page redirect
            // on success), so better-auth's own sendOnSignIn would mail a link back to "/".
            // Login.svelte sends its own verification email with the right callbackURL instead.
            sendOnSignIn: false,
            autoSignInAfterVerification: true,
            // better-auth's sendVerificationEmail must return a Promise; mailer.send fires without awaiting
            // oxlint-disable-next-line typescript/require-await
            sendVerificationEmail: async ({ user, url }: { user: { email: string; name: string }; url: string }) => {
              mailer.send(verifyMail(user.email, user.name, url))
            },
          }
        : undefined,
    user: {
      additionalFields: {
        termsAcceptedAt: { type: 'date', required: false, input: false, fieldName: 'terms_accepted_at' },
        country: { type: 'string', required: false, input: false },
      },
      deleteUser: {
        enabled: true,
        // Leaves lobbies and forfeits running games before the row goes; a throw here aborts
        // the deletion (better-auth doesn't call deleteUser), leaving the account intact.
        beforeDelete: async user => {
          await runAccountCleanup(user.id)
        },
        sendDeleteAccountVerification: mailer
          ? // better-auth's sendDeleteAccountVerification must return a Promise; mailer.send fires without awaiting
            // oxlint-disable-next-line typescript/require-await
            async ({ user, url }: { user: { email: string; name: string }; url: string }) => {
              mailer.send(deleteMail(user.email, user.name, url))
            }
          : undefined,
      },
    },
    // Sign in with Discord, when the deployment has its app's credentials. Linking a Discord sign-in
    // to an existing account with the same email stays better-auth's default, which is what we
    // want: only when Discord reports the email verified (Discord is not a trustedProvider, which
    // would skip that) and the account's own email is verified too; otherwise the sign-in fails
    // with account_not_linked, so an unverified Discord email never takes over a password account.
    socialProviders: discord ? { discord: discordProvider(discord, db) } : {},
    databaseHooks: { ...nameHooks(db, countryOf), ...sessionHooks(db) },
    hooks: {
      before: createAuthMiddleware(async ctx => {
        termsGate(ctx)
        await previewGate(db, ctx)
      }),
      after: bannedSignIn(db),
    },
    // Roles, bans, passwords and accounts change only through our /api/admin routes, which guard
    // and audit them (a ban also closes the player's sockets, lobby and game). Of the admin plugin's
    // routes only View as stays open, so one a newer better-auth adds is closed too.
    disabledPaths: Object.values(adminPlugin.endpoints)
      .map(e => e.path)
      .filter(path => !VIEW_AS_PATHS.includes(path)),
    trustedOrigins,
    // better-auth's own messages (an unknown sign-in, a config warning) are lines of the app's log, not coloured console text
    logger: {
      log: (level, message, ...args) => {
        const err: unknown = args.find(a => a instanceof Error)
        log[level]({ component: 'auth', ...(err ? { err } : {}) }, message)
      },
    },
    // No `enabled` override: better-auth's own default (NODE_ENV === 'production' only) is what
    // we want — on for real deployments, off for dev and the e2e stack (NODE_ENV=test), where
    // every test browser shares one IP and the limit below would trip for everyone at once.
    rateLimit: {
      customRules: {
        '/send-verification-email': { window: 60, max: 3 },
        '/request-password-reset': { window: 60, max: 3 },
        '/delete-user': { window: 60, max: 3 },
        '/delete-user/passkey': { window: 60, max: 3 },
      },
    },
    // Keyed by this header, set to the real client address below (never the socket address);
    // overwritten even if the client sent one, so it can't be spoofed into hitting someone else's limit.
    advanced: { ipAddress: { ipAddressHeaders: ['x-dartcade-client-ip'] }, database: { validateSchema: false } },
    // Generates better-auth's own OpenAPI document (served at /api/auth/open-api/generate-schema);
    // Swagger UI at /api/docs shows it next to ours, so its built-in reference page is off.
    plugins: [
      openAPI({ disableDefaultReference: true }),
      adminPlugin,
      ...passkeyPlugins({
        origin: baseURL ? [new URL(baseURL).origin, ...trustedOrigins] : null,
        enabledFor: passkeysEnabledFor,
        requireVerifiedEmail: mail.verification,
      }),
      // Refuses disposable email domains on sign-up and email change (offline list). `DISPOSABLE_EMAIL_ALLOW`: domains to let through anyway.
      vetto({
        message: 'Please use a permanent email address',
        allow: process.env.DISPOSABLE_EMAIL_ALLOW?.split(',')
          .map(d => d.trim().toLowerCase())
          .filter(Boolean),
      }),
    ],
  } satisfies BetterAuthOptions
}
