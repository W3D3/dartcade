import type { ChatMessage } from '$lib/api'
import { chat } from './store.svelte'

/**
 * Which lines of an open thread arrived while you looked: those newer than the newest one there
 * when it finished loading. Opening a thread, or loading older lines, animates nothing.
 */
export class Arrivals {
  private since = $state<string | null>(null)

  /** Call when a thread has loaded (and again for another chat): its lines so far are not arrivals. */
  settle(messages: readonly ChatMessage[]): void {
    this.since = messages.reduce((newest, m) => (m.createdAt > newest ? m.createdAt : newest), '')
  }

  /** Opens a chat's thread: what it loads with is not an arrival, and it is read. `open` says the chat is still the one shown. */
  async follow(id: string, open: () => boolean = () => true): Promise<void> {
    this.reset()
    await chat.ensureThread(id)
    if (open()) this.settle(chat.threads[id]?.messages ?? [])
    await chat.read(id)
  }

  reset(): void {
    this.since = null
  }

  fresh(m: ChatMessage): boolean {
    return this.since !== null && m.createdAt > this.since
  }
}
