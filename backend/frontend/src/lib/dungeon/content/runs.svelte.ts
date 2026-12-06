// Bot runs and a real run on the saved content, without a form: the Simulate tab. (An editor's own simulate sends its unsaved draft.)
import { api } from '$lib/api'
import { issueText } from '$shared/dungeon/content/overrides.js'
import type { PlayOptions, SimOptions } from './doc.svelte'

export class RunTester {
  busy = $state(false)
  message = $state('')

  // One request at a time, its error shown as the message
  #run = async <T>(
    label: string,
    fn: () => Promise<{ data?: T; error?: { error: string; details?: { path: string; message: string }[] } }>,
  ): Promise<T | null> => {
    this.busy = true
    this.message = ''
    try {
      const r = await fn()
      if (r.data !== undefined) return r.data
      const listed = r.error?.details?.length ? `: ${r.error.details.map(issueText).join('; ')}` : ''
      this.message = `${label} failed${r.error ? ` (${r.error.error}${listed})` : ''}`
      return null
    } catch {
      this.message = `${label} failed (no connection)`
      return null
    } finally {
      this.busy = false
    }
  }

  simulate = (o: SimOptions) => this.#run('Simulating', () => api.POST('/api/admin/dungeon/simulate', { body: { ...o, drafts: {} } }))

  play = async (o: PlayOptions) => (await this.#run('Starting', () => api.POST('/api/admin/dungeon/play', { body: o })))?.sessionId ?? null
}
