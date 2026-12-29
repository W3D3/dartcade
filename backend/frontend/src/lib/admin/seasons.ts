// The admin Seasons page (`#/admin/seasons`): its form, its checks (the server's, $shared/seasons) and the calls.
import { api } from '$lib/api'
import type { components } from '$lib/api/schema'
import { fromLocal, toLocal } from '$lib/fmt'
import { seasonProblem } from '$shared/seasons'

export type AdminSeason = components['schemas']['AdminSeason']
export type AdminSeasons = components['schemas']['AdminSeasons']

/** startsAt/endsAt are datetime-local values in the admin's own time zone. */
export type SeasonForm = { name: string; track: string; startsAt: string; endsAt: string }

/** A new season: after the last one, on the first track, for six months. */
export function newForm(seasons: readonly AdminSeason[], tracks: readonly string[], now: Date): SeasonForm {
  const last = seasons.reduce<AdminSeason | undefined>((a, b) => (a && a.endsAt > b.endsAt ? a : b), undefined)
  const start = new Date(Math.max(now.getTime() + 86_400_000, last ? new Date(last.endsAt).getTime() + 1000 : 0))
  const end = new Date(start)
  end.setMonth(end.getMonth() + 6)
  return { name: '', track: tracks[0] ?? '', startsAt: toLocal(start.toISOString()), endsAt: toLocal(end.toISOString()) }
}

export const formOf = (s: AdminSeason): SeasonForm => ({
  name: s.name,
  track: s.track,
  startsAt: toLocal(s.startsAt),
  endsAt: toLocal(s.endsAt),
})

export const inputOf = (f: SeasonForm): components['schemas']['SeasonInput'] => ({
  name: f.name,
  track: f.track,
  startsAt: f.startsAt ? fromLocal(f.startsAt) : '',
  endsAt: f.endsAt ? fromLocal(f.endsAt) : '',
})

/** Why the form can't be saved, as the server would say it. `editing`: the season it changes, null for a new one. */
export function formProblem(f: SeasonForm, editing: AdminSeason | null, seasons: readonly AdminSeason[], now: Date): string | null {
  if (!f.startsAt || !f.endsAt) return 'Set a start and an end.'
  const times = (s: AdminSeason) => ({ id: s.id, startsAt: new Date(s.startsAt), track: s.track })
  const draft = { name: f.name, track: f.track, startsAt: new Date(fromLocal(f.startsAt)), endsAt: new Date(fromLocal(f.endsAt)) }
  return seasonProblem(draft, editing && times(editing), seasons.map(times), now)
}

const reason = (error: unknown, fallback: string): string =>
  typeof error === 'object' && error !== null && 'error' in error && typeof error.error === 'string' ? error.error : fallback

export async function loadSeasons(): Promise<AdminSeasons | null> {
  return (await api.GET('/api/admin/seasons')).data ?? null
}

/** Saves a new season (`id` null) or changes one; the server's reason when it refuses. */
export async function saveSeason(id: number | null, f: SeasonForm): Promise<string | null> {
  const body = inputOf(f)
  const res =
    id === null
      ? await api.POST('/api/admin/seasons', { body })
      : await api.PATCH('/api/admin/seasons/{id}', { params: { path: { id } }, body })
  return res.error === undefined ? null : reason(res.error, 'Could not save the season.')
}

export async function startSeasonNow(id: number): Promise<string | null> {
  const res = await api.POST('/api/admin/seasons/{id}/start', { params: { path: { id } } })
  return res.error === undefined ? null : reason(res.error, 'Could not start the season.')
}

export async function deleteSeason(id: number): Promise<string | null> {
  const res = await api.DELETE('/api/admin/seasons/{id}', { params: { path: { id } } })
  return res.response.ok ? null : reason(res.error, 'Could not delete the season.')
}
