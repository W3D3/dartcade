import nodemailer from 'nodemailer'
import { log, type Warn } from '../log.js'
import { withSpan } from '../telemetry/trace.js'
import type { MailConfig } from './config.js'

export type Mail = {
  to: string
  subject: string
  text: string
  html: string
  attachments?: { filename: string; content: Buffer; contentType: string }[]
}
export type Mailer = { send(mail: Mail): void }

/** An address under RFC 2606's .invalid, like a Discord account's stand-in (auth/discord.ts): nothing can receive it. */
export const undeliverable = (to: string) => /\.invalid$/i.test(to.trim())

/** One SMTP transport for the process; null when the deployment has no mail. Sends without awaiting, so timing never shows whether an address has an account. */
export function createMailer(config: MailConfig, warn: Warn): Mailer | null {
  if (!config.smtpUrl) return null
  const transport = nodemailer.createTransport(config.smtpUrl)
  const from = config.from
  return {
    send: mail => {
      if (undeliverable(mail.to)) {
        warn('mail skipped: undeliverable address', { subject: mail.subject })
        return
      }
      // The subject says which mail it was; the address is never logged
      const started = Date.now()
      withSpan('mail.send', {}, () => transport.sendMail({ from, ...mail })).then(
        () => log.info({ subject: mail.subject, ms: Date.now() - started }, 'mail sent'),
        (err: unknown) => warn('mail send failed', { subject: mail.subject, err }),
      )
    },
  }
}
