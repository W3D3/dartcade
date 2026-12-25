// The admin Maintenance notice page (`#/admin/maintenance`): its form, the notice it would post, and the calls.
import { api } from '$lib/api'
import type { components } from '$lib/api/schema'
import { fromLocal, toLocal } from '$lib/fmt'
import type { Notice } from '$lib/maintenance'
import { noticeProblem } from '$shared/maintenance'

export type AdminMaintenance = components['schemas']['AdminMaintenance']

/** startsAt/endsAt are datetime-local values in the admin's own time zone, '' for none. */
export type NoticeForm = { message: string; tone: Notice['tone']; startsAt: string; endsAt: string }

export const emptyForm = (): NoticeForm => ({ message: '', tone: 'warning', startsAt: '', endsAt: '' })

export const formOf = (n: Notice | undefined): NoticeForm =>
  n
    ? { message: n.message, tone: n.tone, startsAt: n.startsAt ? toLocal(n.startsAt) : '', endsAt: n.endsAt ? toLocal(n.endsAt) : '' }
    : emptyForm()

export const inputOf = (f: NoticeForm): components['schemas']['MaintenanceInput'] => ({
  message: f.message,
  tone: f.tone,
  ...(f.startsAt && { startsAt: fromLocal(f.startsAt) }),
  ...(f.endsAt && { endsAt: fromLocal(f.endsAt) }),
})

export const formProblem = (f: NoticeForm, now: Date): string | null => noticeProblem(inputOf(f), now)

/** The notice the form would post, for the preview (saved now). */
export const previewOf = (f: NoticeForm): Notice => ({ ...inputOf(f), message: f.message.trim() || 'Your message', updatedAt: '' })

export async function loadMaintenance(): Promise<AdminMaintenance | null> {
  return (await api.GET('/api/admin/maintenance')).data ?? null
}

/** The saved notice, or the server's reason it refused. */
export async function saveMaintenance(f: NoticeForm): Promise<AdminMaintenance | string> {
  const res = await api.PUT('/api/admin/maintenance', { body: inputOf(f) })
  if (!res.error) return res.data
  // A non-JSON error (a proxy's 502 while the server restarts) comes back as its raw text
  const body: unknown = res.error
  return typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
    ? body.error
    : 'Could not save the notice.'
}

export async function clearMaintenance(): Promise<boolean> {
  return (await api.DELETE('/api/admin/maintenance')).response.ok
}
