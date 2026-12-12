// Installing a bridge with a one-time install token: get the token for the install command, then watch the
// board list until the board the bridge creates shows up, to be named. Shared by the pairing dialog and the
// Install the bridge page.
import { api } from '$lib/api'

export class InstallWatch {
  token = $state<string | null>(null)
  failed = $state(false)
  /** The board the installed bridge created */
  found = $state<{ id: string } | null>(null)
  #poll: ReturnType<typeof setInterval> | undefined
  #started = false

  async start(): Promise<void> {
    if (this.#started) return
    this.#started = true
    try {
      const known = ((await api.GET('/api/boards')).data?.boards ?? []).map(b => b.id)
      const { data } = await api.POST('/api/bridge-install-tokens')
      if (!data) throw new Error('no token')
      this.token = data.token
      this.#poll = setInterval(() => void this.#check(known), 2500)
    } catch {
      this.failed = true
    }
  }

  stop(): void {
    clearInterval(this.#poll)
  }

  async #check(known: string[]) {
    const boards = (await api.GET('/api/boards').catch(() => null))?.data?.boards ?? []
    const board = boards.find(b => !known.includes(b.id))
    if (board) {
      this.found = board
      this.stop()
    }
  }
}
